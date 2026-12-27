/** A gateway marked `here`: the server asks it, and nothing the site publishes says where it is. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), os = require("os"), path = require("path");
const { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..", "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "free-here-"));
const file = path.join(dir, "settings.js");
fs.writeFileSync(file, `const s = require(${JSON.stringify(path.join(__dirname, "sample/settings.js"))});
module.exports = { ...s, code: { ...s.code, root: ${JSON.stringify(dir)}, out: "out", engine: "engine", files: [], page: undefined },
  gateway: { here: true, web: { projectId: "hidden-gateway", apiKey: "k" }, catalog: "https://hidden-gateway.example/catalog" } };`);
const run = (args) => spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8", env: { ...process.env, WIKIWARE_SETTINGS: file, OPENROUTER_SEAL: "local-only" } });

test("the pages say that free AI exists, and not where", () => {
    const made = run([path.join(__dirname, "build.mjs")]);
    assert.equal(made.status, 0, made.stderr);
    const chat = fs.readFileSync(path.join(dir, "out", "chat.html"), "utf8");
    assert.match(chat, /"free":true/);
    assert.match(chat, /"gateway":null/);
    assert.match(chat, /"ownPlans":""/, "own subscriptions are offered only where the gateway's window is named");
    for (const f of fs.readdirSync(path.join(dir, "out"), { recursive: true })) {
        const at = path.join(dir, "out", f);
        if (fs.statSync(at).isFile()) assert.doesNotMatch(fs.readFileSync(at, "utf8"), /hidden-gateway/, f);
    }
});

test("where the gateway's window is named, the pages offer a visitor's own subscriptions through it", () => {
    const named = path.join(dir, "named.js");
    fs.writeFileSync(named, `const s = require(${JSON.stringify(file)}); module.exports = { ...s, code: { ...s.code, out: "named" }, gateway: { ...s.gateway, window: "https://gate.example/ask-for.html" } };`);
    const made = spawnSync(process.execPath, [path.join(__dirname, "build.mjs")], { cwd: ROOT, encoding: "utf8", env: { ...process.env, WIKIWARE_SETTINGS: named } });
    assert.equal(made.status, 0, made.stderr);
    assert.match(fs.readFileSync(path.join(dir, "named", "chat.html"), "utf8"), /"ownPlans":"https:\/\/gate\.example\/ask-for\.html"/);
});

test("the server loads with such a gateway and takes no ticket route", () => {
    const got = run(["-e", `const { handleTurn } = require(${JSON.stringify(path.join(__dirname, "server.js"))})._test;
        const base = { source: "<p>One</p>", hash: "h", box: null };
        handleTurn(null, { messages: [{ role: "user", content: "hi" }], branch: { patches: [] }, visitor: "v", loadBase: async () => base, loadLibrary: async () => null, loadLinks: async () => null,
          switches: async () => ({ build: "free", chat: "free" }),
          own: Object.assign(async () => ({ text: '{"reply":"Hello.","ops":[]}', by: "some/model:free", cost: null }), { provider: "free", on: "free AI" }) })
          .then((r) => console.log(JSON.stringify([r.type, r.response, r.by, r.backend])));`]);
    assert.equal(got.stdout.trim(), JSON.stringify(["chat", "Hello.", "some/model:free, a free model", "free"]), got.stderr);
});

test("the free AI gets the date and the words of attached files", () => {
    const got = run(["-e", `const { handleTurn } = require(${JSON.stringify(path.join(__dirname, "server.js"))})._test;
        handleTurn(null, { messages: [{ role: "user", content: "hi" }], branch: { patches: [] }, visitor: "v", loadBase: async () => ({ source: "<p>One</p>", hash: "h", box: null }), loadLibrary: async () => ({ index: { docs: [] } }), loadLinks: async () => null,
          switches: async () => ({ build: "free", chat: "free" }), textFiles: [{ name: "a.txt", text: "wind: 5" }],
          own: Object.assign(async (prompt) => { console.log(prompt); return { text: '{"reply":"Hello.","ops":[]}', by: "m", cost: null }; }, { provider: "free", on: "free AI" }) });`]);
    assert.match(got.stdout, /Today is \w+, \w+ \d+, 20\d\d\.\n\n=== THE VISITOR'S REQUEST/, got.stderr);
    assert.doesNotMatch(got.stdout, /If the [\w ]+ does not say, tell the visitor so plainly/);
    assert.match(got.stdout, /or about anything else\. Answer it/);
    assert.doesNotMatch(got.stdout, /only as a question about/);
    assert.match(got.stdout, /look it up as described under OUTSIDE THE/);
    assert.match(got.stdout, /--- a\.txt ---\nwind: 5/);
    assert.match(got.stdout, /The visitor attached files/);
});

test("a file of anything but text stays, and the page says why", async () => {
    const page = fs.readFileSync(path.join(__dirname, "pages", "chat.html"), "utf8");
    const code = page.match(/async function wordsOf[\s\S]*?return none \? null : read;\n    \}\n/)[0];
    const words = (...files) => new Function("attachments", `let note = ""; const TEXT_FILE_CHARS = 60000, setAttachNote = (t) => { note = t; }; ${code} return attachedWords().then((w) => [w, note]);`)(files.map((file) => ({ file })));
    assert.deepEqual(await words(new File(["wind: 5"], "a.txt")), [[{ name: "a.txt", text: "wind: 5" }], ""]);
    const [none, note] = await words(new File(["wind: 5"], "a.txt"), new File([new Uint8Array([0, 1, 2])], "b.png"));
    assert.equal(none, null);
    assert.match(note, /b\.png is not one/);
});

test("a question and a file of text go without a sign-in where the server asks the free AI", async () => {
    const page = fs.readFileSync(path.join(__dirname, "pages", "chat.html"), "utf8");
    const code = page.match(/async function maySend\(val\) \{[\s\S]*?\n    \}\n/)[0];
    const sends = (free, gateway, signedIn, files) => new Function("SITE", "GATEWAY", "own", "attachments",
        `let isLoading = false, base = {}, suspended = false; const plans = {}, setAttachNote = () => {}, boxHasCode = () => false; ${code} return maySend("hi");`)(
        { free }, gateway, { on: signedIn }, files);
    assert.equal(await sends(true, null, false, []), true, "free AI asked by the server");
    assert.equal(await sends(true, null, false, [{}]), true, "with a file: its words go along");
    assert.equal(await sends(false, null, false, []), false, "no AI of its own");
    assert.equal(await sends(false, null, true, [{}]), true, "signed in");
    assert.equal(await sends(true, {}, false, [{}]), true, "a gateway takes files");
});
