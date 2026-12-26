/**
 * gateway.js — the server's own client for the gateway's general text ask.
 *
 * The gateway stands between this site and the AI plans its owner subscribes to. An ask
 * made with this site's key runs as the owner's account on those subscriptions; it never
 * spends per-token money (no `spend` object is sent, so `allowPaid` is false).
 *
 * The contract is the gateway's own docs/run-contract.md: §15.1 to §15.3
 * (keys, endpoints), §15.19 (requestId, outputSchema) and §15.22 (the general
 * ask, `need`). Theirs wins wherever this disagrees.
 *
 * The key is read from the environment (a bound Functions secret in the cloud).
 * It is never logged, never returned, and never sent to a browser.
 */

const { gateway: GATEWAY } = require("./settings");

const BASE_URL = (process.env.GATEWAY_URL || (GATEWAY && GATEWAY.api) || "").replace(/\/$/, "");

/** The longest `wait` the gateway's Hosting will hold a request open for. */
const MAX_WAIT_SECONDS = 45;

function key() {
    const value = (process.env.GATEWAY_KEY || "").trim();
    return value || null;
}

async function call(method, path, body) {
    const secret = key();
    if (!secret) throw new Error("no gateway key");
    const response = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: {
            Authorization: `Bearer ${secret}`,
            ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    let payload = {};
    try { payload = await response.json(); } catch (_) { /* an empty or non-JSON body */ }
    return { status: response.status, payload: payload && typeof payload === "object" ? payload : {} };
}

function nextUtcMidnight(now = new Date()) {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
}

function text(value) {
    return typeof value === "string" && value ? value : undefined;
}

/** Who answered, as a label for the visitor: "Codex (openai)". Never a promise of a model id. */
function writerOf(payload) {
    const by = payload.answeredBy && typeof payload.answeredBy === "object" ? payload.answeredBy : {};
    const surface = text(by.surface);
    const model = text(by.model);
    const plan = text(by.plan);
    const name = surface || plan;
    if (name && model && model !== "default") return `${name} (${model})`;
    return name || model;
}

/**
 * One reading of an ask, in this server's terms:
 *   { done: { text, by, schemaOk } }              the answer is in
 *   { pending: runId }                            still running; read it again
 *   { out: { kind, message, until } }             no answer is coming
 * kind is `ceiling` (the day's runs are used up), `unavailable` (no plan has a
 * seat free), `refused` (a content refusal: final) or `failed`.
 */
function reading(status, payload) {
    const error = payload.error && typeof payload.error === "object" ? payload.error : {};

    if (status === 429) {
        return { out: { kind: "ceiling", message: String(error.message || "over the daily run ceiling").slice(0, 300), until: nextUtcMidnight() } };
    }
    if (status === 503 || (status === 202 && payload.held === true)) {
        return { out: { kind: "unavailable", message: String(error.message || payload.reason || "no plan can take a seat now").slice(0, 300), until: text(error.until) || text(payload.until) } };
    }
    if (status >= 400) {
        return { out: { kind: "failed", message: String(error.message || `the gateway answered ${status}`).slice(0, 300) } };
    }

    if (payload.status === "refused") {
        return { out: { kind: "refused", message: String(payload.refusal || "the model declined").slice(0, 300) } };
    }
    if (payload.status === "failed") {
        return { out: { kind: "failed", message: String(payload.reason || "the ask failed").slice(0, 300), until: text(payload.until) } };
    }
    if (payload.finished === true || payload.status === "done") {
        if (typeof payload.answer !== "string") {
            return { out: { kind: "failed", message: "the ask finished with no answer text" } };
        }
        return { done: { text: payload.answer, by: writerOf(payload), schemaOk: payload.schemaOk } };
    }

    const runId = text(payload.run_id) || text(payload.id);
    if (!runId) return { out: { kind: "failed", message: "the gateway answered without a run to read" } };
    return { pending: runId };
}

/**
 * Starts a general text ask that wants JSON back.
 * `requestId` must be stable for one piece of work: the same key and id within
 * 24 hours rejoin the first run instead of starting (and counting) a second.
 */
async function askJson({ prompt, schema, requestId, level, waitSeconds }) {
    // No tools or permissions are named, so the seat runs with its program's
    // defaults (shell, files, network). That is acceptable only for the owner's
    // own words. wikiware.js calls this for a signed-in owner and nobody else.
    const need = { out: "json" };
    if (level) need.level = level;
    const { status, payload } = await call("POST", "/ask", {
        prompt,
        need,
        outputSchema: schema,
        requestId,
        wait: Math.max(1, Math.min(waitSeconds ?? MAX_WAIT_SECONDS, MAX_WAIT_SECONDS)),
    });
    return reading(status, payload);
}

/** Reads a run again, holding up to `waitSeconds` for it to finish. */
async function readAsk(runId, waitSeconds) {
    const wait = Math.max(1, Math.min(waitSeconds ?? MAX_WAIT_SECONDS, MAX_WAIT_SECONDS));
    // A text run's id is "cid/tid": the slash is part of the path.
    const path = `/ask/${runId.split("/").map(encodeURIComponent).join("/")}?wait=${wait}`;
    const { status, payload } = await call("GET", path);
    const result = reading(status, payload);
    // A read that names no run of its own is still the run we asked about.
    if (result.out && result.out.message === "the gateway answered without a run to read") return { pending: runId };
    return result;
}

/** Which key this is and how many of today's runs it has started. Spends nothing. */
async function keyStatus() {
    const { status, payload } = await call("GET", "/key");
    if (status !== 200) return { ok: false, status };
    return { ok: true, label: payload.label, dailyLimit: payload.dailyLimit, usedToday: payload.usedToday };
}

module.exports = { key, askJson, readAsk, keyStatus, MAX_WAIT_SECONDS, _reading: reading };
