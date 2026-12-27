/** A question on the visitor's own subscriptions: the server writes each prompt, the browser brings the answers. */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.join(__dirname, "sample", "settings.js");
test("a turn goes on with each answer the browser brings, and opens a document once", () => {
    const out = execFileSync(process.execPath, ["-e", `
        const { viaBrowser } = require("./plans"), { handleTurn, hashOf } = require("./server")._test;
        const source = "<html><body><h2>One</h2></body></html>";
        let opened = 0;
        const go = (plans) => {
            const ask = Object.assign(viaBrowser(JSON.parse(JSON.stringify(plans))), { provider: "plans", on: "your own subscriptions" });
            return ask.carry(() => handleTurn(null, { own: ask, messages: [{ role: "user", content: "make the headings green" }], branch: { patches: [] }, visitor: "v",
                loadBase: async () => ({ source, hash: hashOf(source), box: null }), loadLinks: async () => null,
                loadLibrary: async () => ({ index: { docs: [{ id: "001", title: "A paper" }] }, source: null, doc: async () => { opened += 1; return "the paper"; } }) }));
        };
        (async () => {
            const read = JSON.stringify({ read: ["001"] }), done = JSON.stringify({ reply: "Green.", ops: [{ type: "css", code: "h2 { color: green; }" }] });
            const one = await go({ answers: [], by: "", kept: {} });
            const two = await go({ answers: [read], by: "Codex", kept: one.kept });
            const three = await go({ answers: [read, done], by: "Codex", kept: two.kept });
            console.log("OUT" + JSON.stringify([typeof one.ask, two.ask.includes("the paper"), three.type, three.backend, three.by, opened]));
        })();`], { cwd: __dirname, env: { ...process.env, WIKIWARE_SETTINGS: root }, encoding: "utf8" });
    assert.deepEqual(JSON.parse(out.split("OUT")[1]), ["string", true, "patch", "plans", "Codex, on your own subscriptions", 1]);
});
