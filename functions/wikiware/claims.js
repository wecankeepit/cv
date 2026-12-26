/* What a redesigned page says about its owner that nothing behind it says.
   Free models asked to sell someone for a job have written "petabyte-scale", "over 15 years leading teams" and
   "cloud-native", whatever the prompt told them. This reads the words a change adds to the page and
   lists the claims of the kinds that get made up (scale, seniority, tools, amounts) that appear nowhere in the
   sources: the page, the library's summaries and the visitor's own request. It is a pointer for a person to check,
   not a proof: a false claim made of words the sources do use passes. */

const { words: W } = require("./settings");

const CLAIM_WORDS = [
    "petabyte", "terabyte", "exabyte", "cloud", "microservice", "distributed systems", "high-throughput", "real-time",
    "scalable", "scalability", "enterprise", "production", "architect", "architected", "spearheaded", "pioneered", "pioneer", "founder", "founded",
    "led", "leading", "managed", "managing", "supervised", "team", "teams", "engineered", "deployed", "launched", "shipped",
    "expert", "expertise", "proven", "extensive", "veteran", "world-class", "award-winning", "landmark", "deep learning", "deep-learning", "machine learning",
    "computer scientists", "software engineer", "software engineers", "executive", "director", "startup",
    "python", "java", "javascript", "c++", "golang", "kubernetes", "docker", "aws", "gcp", "azure", "bigquery", "spark", "tensorflow", "pytorch",
];
const AMOUNT = /(\d[\d,]*(?:\.\d+)?)\s*(\+|%|(?:percent|years?|decades?|million|billion|patients|subjects|participants|people|engineers|teams|projects|products|devices|papers|publications|users|hospitals|TB|PB)\b)/gi;

const plain = (s) => s.replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/[\u2010-\u2015]/g, "-").replace(/\s+/g, " ").trim();
const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const numberOf = (s) => Number(s.replace(/,/g, ""));

/** The words a change puts on the page: the sentences and labels in its scripts' strings, and its replacement text. */
function addedText(ops) {
    const found = [];
    for (const op of ops) {
        if (op.type === "replace") found.push(op.replace.replace(/<[^>]*>/g, " "));
        if (op.type !== "js") continue;
        for (const m of op.code.matchAll(/`((?:\\[\s\S]|[^`\\])*)`|"((?:\\.|[^"\\\n])*)"|'((?:\\.|[^'\\\n])*)'/g)) {
            const raw = (m[1] || m[2] || m[3] || "").replace(/\\n/g, " ").replace(/\\(.)/g, "$1");
            const text = plain(raw.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " \u00b7 "));
            // Words for a reader, not a selector, a colour or a block of CSS.
            if (/[{};]\s*$|:\s*[^;]+;/.test(text) && !/<[a-z]/i.test(raw)) continue;
            if ((text.match(/[A-Za-z]{2,}/g) || []).length >= 2) found.push(text);
        }
    }
    return found.join(" \u00b7 ");
}

/** The claims in the added text that the sources never make, as short phrases, at most `most`. */
function unbacked(ops, sources, most = 6) {
    const text = addedText(ops);
    const known = plain(sources).toLowerCase();
    const has = (w) => new RegExp(`(?<![a-z0-9])${escaped(w)}(?![a-z0-9])`, "i").test(known);
    const out = [];
    const add = (x) => { if (!out.some((y) => y.toLowerCase().includes(x.toLowerCase()))) out.push(x); };
    for (const m of text.matchAll(AMOUNT)) {
        const n = numberOf(m[1]);
        const unit = m[2].toLowerCase();
        const big = unit === "million" ? 1e6 : unit === "billion" ? 1e9 : 0;
        const backed = big
            ? (known.match(/\d[\d,]*(?:\.\d+)?/g) || []).some((k) => Math.abs(numberOf(k) - n * big) <= n * big * 0.08) || has(`${m[1]} ${unit}`)
            : unit === "+" || unit === "%" || unit === "percent" ? has(m[1]) : new RegExp(`(?<![\\d.,])${escaped(m[1])}[ -]${escaped(unit.replace(/s$/, ""))}`, "i").test(known);
        if (!backed) add(m[0].replace(/\s+/g, " "));
    }
    for (const w of CLAIM_WORDS) {
        const m = new RegExp(`(?<![A-Za-z0-9])(?:co-)?${escaped(w)}(?:-(?:scale|native|based|ready|grade))?(?![A-Za-z0-9])`, "i").exec(text);
        if (m && !has(w)) add(m[0]);
    }
    return out.slice(0, most);
}

/** The line added to the reply, or "". */
function note(claims) {
    if (!claims.length) return "";
    const quoted = claims.map((c) => `\u201c${c}\u201d`);
    const list = quoted.length === 1 ? quoted[0] : quoted.slice(0, -1).join(", ") + " and " + quoted[quoted.length - 1];
    return ` Check before you use it: the new text says ${list}, which the ${W.page} and its documents\u2019 summaries don\u2019t. You can ask for a rewrite without ${claims.length === 1 ? "it" : "them"}.`;
}

module.exports = { unbacked, note, addedText };
