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
    for (const f of fs.readdirSync(path.join(dir, "out"), { recursive: true })) {
        const at = path.join(dir, "out", f);
        if (fs.statSync(at).isFile()) assert.doesNotMatch(fs.readFileSync(at, "utf8"), /hidden-gateway/, f);
    }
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

test("a question goes without a sign-in where the server asks the free AI; a file does not", async () => {
    const page = fs.readFileSync(path.join(__dirname, "pages", "chat.html"), "utf8");
    const code = page.match(/async function maySend\(val\) \{[\s\S]*?\n    \}\n/)[0];
    const sends = (free, gateway, signedIn, files) => new Function("SITE", "GATEWAY", "own", "attachments",
        `let isLoading = false, base = {}, suspended = false; const plans = {}, setAttachNote = () => {}, boxHasCode = () => false; ${code} return maySend("hi");`)(
        { free }, gateway, { on: signedIn }, files);
    assert.equal(await sends(true, null, false, []), true, "free AI asked by the server");
    assert.equal(await sends(true, null, false, [{}]), false, "with a file");
    assert.equal(await sends(false, null, false, []), false, "no AI of its own");
    assert.equal(await sends(false, null, true, [{}]), true, "signed in");
    assert.equal(await sends(true, {}, false, [{}]), true, "a gateway takes files");
});
