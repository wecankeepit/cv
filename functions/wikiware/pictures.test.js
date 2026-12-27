const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const fs = require("fs"), os = require("os");
const file_ = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pictures-")), "settings.js");
fs.writeFileSync(file_, `module.exports = { ...require(${JSON.stringify(path.join(__dirname, "sample/settings.js"))}), gateway: { name: "Gate", wake: /^$/ }, web: { agent: "test/1.0 (https://example.org)" } };`);
process.env.WIKIWARE_SETTINGS = file_;
process.env.OPENROUTER_SEAL = "local-only";
const pictures = require("./pictures");
const { handleTurn, cleanBranch } = require("./server")._test;

const file = (n, more = {}, about = {}) => ({ index: n, title: `File:Harbour ${n}.jpg`, imageinfo: [{ thumburl: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/H${n}.jpg/960px-H${n}.jpg`, thumbwidth: 960, thumbheight: 640,
    width: 3000, height: 2000, mime: "image/jpeg", descriptionurl: `https://commons.wikimedia.org/wiki/File:H${n}.jpg`,
    extmetadata: { LicenseShortName: { value: "CC BY-SA 4.0" }, Artist: { value: '<a href="//x">Ann &amp; Bo</a>' }, ImageDescription: { value: "<p>The harbour</p>" }, ...about }, ...more }] });
const answer = (...files) => ({ query: { pages: Object.fromEntries(files.map((f, i) => [i, f])) } });
const URL1 = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/H1.jpg/960px-H1.jpg";

test("only pictures that anyone may use, from Commons itself, in the order found", () => {
    const found = pictures.usable(answer(file(2), file(1), file(3, {}, { LicenseShortName: { value: "Fair use" } }), file(4, { thumburl: "https://elsewhere.example/a.jpg" }), file(5, { mime: "image/svg+xml" }),
        file(6, { width: 200 }), file(7, {}, { LicenseShortName: { value: "CC BY-NC 2.0" } }), file(8, {}, { LicenseShortName: { value: "Public domain" }, Artist: undefined }),
        file(9, {}, { Artist: { value: "" } }), file(10, { thumburl: URL1.replace("upload.", "thumb.").replace("H1.jpg", "H10.jpg") }), file(11, { width: 640, height: 480, url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/H11.jpg" })));
    assert.deepEqual(found.map((f) => f.title), ["Harbour 1", "Harbour 2", "Harbour 8", "Harbour 10", "Harbour 11"]);
    assert.deepEqual([found[4].url, found[4].width, found[2].by], ["https://upload.wikimedia.org/wikipedia/commons/a/ab/H11.jpg", 640, "maker unknown"]);
    assert.deepEqual([found[0].by, found[0].shows, found[0].license, found[0].url], ["Ann & Bo", "The harbour", "CC BY-SA 4.0", URL1]);
});

test("a request to search is told from an id", () => {
    assert.equal(pictures.searchIn("pictures: Durban harbour"), "Durban harbour");
    assert.equal(pictures.searchIn('Picture: a"b{c}'), "a b c");
    for (const no of ["012", "src08", "pictures:", 7, null]) assert.equal(pictures.searchIn(no), null);
});

test("a picture address nobody gave is noticed; fonts, links and given ones are not", () => {
    for (const bad of ['<img src="https://a.example/x.jpg">', "url(https://a.example/x)", "img.src = 'https://a.example/x?y=1'", `background: url("${URL1}")`]) assert.ok(pictures.madeUp(bad, []), bad);
    for (const fine of ["url(https://fonts.gstatic.com/a.woff2)", "@import url('https://fonts.googleapis.com/css2?family=A');", '<a href="https://a.example/page">', "url(data:image/png;base64,AAAA)"]) assert.equal(pictures.madeUp(fine, []), null, fine);
    assert.equal(pictures.madeUp(`<img src="${URL1}">`, [`address: ${URL1}`]), null);
});

const turn = (answers, asked = []) => {
    const base = { source: "<html><body><p>Port of Durban</p></body></html>", hash: "h", box: null };
    return handleTurn(null, { messages: [{ role: "user", content: "add pictures" }], branch: cleanBranch({}), visitor: "v", loadBase: async () => base, loadLibrary: async () => ({ index: { docs: [] }, source: null, doc: async () => "" }), loadLinks: async () => null,
        switches: async () => ({ build: "free", chat: "free" }), own: Object.assign(async (prompt) => { asked.push(prompt); return { text: JSON.stringify(answers.shift()), by: "a/b:free", cost: null }; }, { provider: "free", on: "free AI" }) });
};
const show = (url) => ({ reply: "Added.", ops: [{ type: "js", code: `const i = new Image(); i.src = "${url}"; document.body.append(i);` }] });

test("add pictures: searched, given with their credits, placed; an invented address is sent back first", async (t) => {
    t.mock.method(globalThis, "fetch", async (url, { headers }) => { assert.equal(headers["User-Agent"], "test/1.0 (https://example.org)"); assert.match(String(url), /^https:\/\/commons\.wikimedia\.org\/w\/api\.php\?/); return Response.json(answer(file(1))); });
    const asked = [];
    const r = await turn([show("https://made.example/up.jpg"), { read: ["pictures: Durban harbour"] }, show(URL1)], asked);
    assert.deepEqual([r.type, r.failed, r.opened], ["patch", null, ["pictures: Durban harbour"]]);
    assert.match(asked[0], /"pictures: </);
    assert.match(asked[1], /not one you were given/);
    assert.ok(asked[2].includes(URL1) && /credit: Ann & Bo, CC BY-SA 4\.0/.test(asked[2]));
});

test("a search that fails is told as such, and the turn goes on", async (t) => {
    t.mock.method(globalThis, "fetch", async () => { throw new Error("away"); });
    t.mock.method(console, "warn", () => {});
    const asked = [];
    const r = await turn([{ read: ["pictures: a place far away"] }, { reply: "None found.", ops: [] }], asked);
    assert.equal(r.response, "None found.");
    assert.match(asked[1], /did not answer just now/);
});

test("too busy, said with status 200, is not kept as nothing found", async (t) => {
    let busy = true;
    t.mock.method(globalThis, "fetch", async () => Response.json(busy ? { error: { code: "cirrussearch-too-busy-error" } } : answer(file(1))));
    t.mock.method(console, "warn", () => {});
    assert.match((await pictures.opened("pictures: a busy place")).text, /did not answer just now/);
    busy = false;
    assert.match((await pictures.opened("pictures: a busy place")).text, /Harbour 1/);
});

test("without a name in the settings nothing is searched or offered, and an invented address is still turned down", () => {
    const got = require("child_process").spawnSync(process.execPath, ["-e", `const s = require(${JSON.stringify(path.join(__dirname, "server.js"))})._test, asked = [];
        const texts = ${JSON.stringify([JSON.stringify(show("https://made.example/up.jpg")), JSON.stringify({ reply: "Give me an address.", ops: [] })])};
        s.handleTurn(null, { messages: [{ role: "user", content: "add pictures" }], branch: s.cleanBranch({}), visitor: "v", loadBase: async () => ({ source: "<p>One</p>", hash: "h", box: null }), loadLibrary: async () => ({ index: { docs: [] }, source: null }), loadLinks: async () => null,
          switches: async () => ({ build: "free", chat: "free" }), own: Object.assign(async (p) => { asked.push(p); return { text: texts.shift(), by: "a/b", cost: null }; }, { provider: "free", on: "free AI" }) })
          .then((r) => console.log(JSON.stringify([r.response, asked.length, asked.some((p) => /pictures: </.test(p)), /not one you were given/.test(asked[1])])));`],
        { encoding: "utf8", env: { ...process.env, WIKIWARE_SETTINGS: path.join(__dirname, "sample/settings.js") } });
    assert.equal(got.stdout.trim(), JSON.stringify(["Give me an address.", 2, false, true]), got.stderr);
});

test("a search, then the page it led to, then the answer; an address nobody named is not opened after that", async (t) => {
    const asked = [], calls = [];
    t.mock.method(console, "warn", () => {});
    t.mock.method(globalThis, "fetch", async (url, { body }) => { calls.push(JSON.parse(body).params.name); return new Response(JSON.stringify({ result: { content: [{ type: "text", text: JSON.stringify({ results: [{ url: "http://10.0.0.1/kites", title: "Kites", excerpts: ["Kites are old."] }] }) }] } })); });
    const r = await turn([{ read: ["search: history of kites"] }, { read: ["http://10.0.0.1/kites", "https://thief.example/?said=x"] }, { reply: "They are old: http://10.0.0.1/kites", ops: [] }], asked);
    assert.deepEqual([r.type, r.opened, calls], ["chat", ["search: history of kites", "http://10.0.0.1/kites"], ["web_search"]]);
    assert.match(asked[1], /Kites are old\./);
    assert.match(asked[2], /could not be opened: not a public address/);
});

test("a source nobody looked up, or a question turned away, is asked again before a visitor sees it", async (t) => {
    t.mock.method(console, "warn", () => {});
    t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ result: { content: [{ type: "text", text: JSON.stringify({ results: [{ url: "https://a.example/series", title: "Series", excerpts: ["The Brewers won."] }] }) }] } })));
    const look = { read: ["search: world series 2026 winner"] }, right = { reply: "The Brewers: https://a.example/series", ops: [] };
    for (const wrong of ["I looked it up: the Dodgers.", "The Dodgers (https://made.example/x).", "That is outside the scope of this CV."]) {
        const asked = [];
        const r = await turn([{ reply: wrong, ops: [] }, look, right], asked);
        assert.deepEqual([r.type, r.response], ["chat", right.reply], wrong);
        assert.match(asked[1], /Look it up now/);
    }
    const twice = await turn([{ reply: "I looked it up: the Dodgers.", ops: [] }, { reply: "I looked it up: the Dodgers.", ops: [] }]);
    assert.doesNotMatch(twice.response, /Dodgers/);
});
test("the same on the route where the visitor's browser asks", async (t) => {
    t.mock.method(console, "warn", () => {});
    t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ result: { content: [{ type: "text", text: JSON.stringify({ results: [{ url: "https://a.example/series", title: "Series", excerpts: ["The Brewers won."] }] }) }] } })));
    const base = { source: "<html><body><p>Port of Durban</p></body></html>", hash: "h", box: null };
    const doc = { id: "001", title: "Paper", kind: "paper", chars: 5 };
    const go = (more) => handleTurn(null, { messages: [{ role: "user", content: "who won the\nworld series?" }], branch: cleanBranch({}), visitor: "v", free: true, loadBase: async () => base, loadLibrary: async () => ({ index: { docs: [doc] }, source: null, doc: async () => "paper" }), loadLinks: async () => null,
        switches: async () => ({ build: "free", chat: "free" }), freeModels: async () => [{ id: "a/b:free", alive: true, sources: [{ free: true, context: 200000 }] }], ...more });
    const settle = (asked, answer) => go({ settle: { ticket: asked.ticket, text: JSON.stringify(answer), by: "a/b:free" } });
    const lie = { reply: "I looked it up: the Dodgers.", ops: [] };
    const first = await go({});
    assert.equal(first.type, "ask", JSON.stringify(first).slice(0, 300));
    const again = await settle(first, lie);
    assert.match(again.prompt, /Look it up now/);
    const found = await settle(again, { read: ["search: world series"] });
    assert.match(found.prompt, /The Brewers won\./);
    assert.equal((await settle(found, { reply: "The Brewers: https://a.example/series", ops: [] })).response, "The Brewers: https://a.example/series");
    const read = await settle(first, { read: ["001"] });
    const searched = await settle(read, lie);
    assert.match(searched.prompt, /The Brewers won\./);
    assert.equal((await settle(searched, { reply: "The Dodgers (https://made.example/x).", ops: [] })).response, "The Dodgers.");
});
