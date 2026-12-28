/**
 * carry.js — carries a visitor's change from the public copy of a site's code over to the code the site runs on.
 *
 * The change is a git diff made in the public copy, by whatever harness the visitor's wish went to. The two copies keep the same
 * paths, but some lines differ: addresses, names, settings. So the diff is applied to the site's own files, where its lines are
 * found by what stands around them, and the site's own lines stay.
 *
 * A diff is untrusted: it may come from the visitor's own browser. It reaches only the files that make up what a browser runs
 * (`page`). Server code, build settings and packages are left out, and so is a file whose lines aren't found. What is left out is
 * said to the visitor in one sentence. Nothing here writes to a disk or runs anything.
 *
 *   carry(diff, { page: ["src/*"], keep: ["src/firebase/*"], read: (path) => text or null })
 *   -> { files: [{ path, text }], left: [{ path, why }], said }       a deleted file has text null
 *
 * On a site that keeps a visitor's changes as replacements in the finished page (cv), `replaces` gives the same change in that form:
 *
 *   replaces(diff, path, page) -> [{ find, replace }], each found once in the page, or null when a part of the file isn't in it
 *   whole(path, before, after) -> a diff of one file: what a harness is to start from, or what became of it
 *
 * It runs in a page as in Node: carrying.carry there, require("./carry").carry here.
 */
const carrying = (() => {
const MAX_DIFF = 1_000_000;
const MAX_FILES = 100;
const MAX_TEXT = 2_000_000;

/** Whether a path is one of the patterns, in which * stands for anything. */
const among = (path, patterns = []) => patterns.some((p) => new RegExp("^" + p.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$").test(path));
const plain = (path) => Boolean(path) && !/^\/|\\|[\0-\x1f]/.test(path) && path.split("/").every((x) => x && x !== "." && x !== "..");

/** A name as git writes it: quoted when it holds unusual letters, a/ or b/ in front. */
function nameOf(raw) {
    let name = raw.replace(/\t.*$/, "");
    if (name === "/dev/null") return null;
    if (/^".*"$/.test(name)) {
        const bytes = [];
        name.slice(1, -1).replace(/\\([0-7]{3})|\\(.)|([^\\])/gu, (_, octal, one, other) => {
            if (octal) bytes.push(parseInt(octal, 8));
            else bytes.push(...new TextEncoder().encode(one ? { n: "\n", t: "\t" }[one] || one : other));
        });
        name = new TextDecoder().decode(new Uint8Array(bytes));
    }
    return name.replace(/^[ab]\//, "");
}

/** The files of a diff: { from, to, hunks: [{ at, lines }], odd }. `odd` says why a part can't be used. */
function readDiff(diff) {
    const lines = diff.split("\n"), files = [];
    let file = null;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        let m;
        if ((m = /^diff --git (.*)$/.exec(line))) {
            // Used only when no ---/+++ or rename line follows: an empty file, a changed mode, a picture.
            const half = /^("?)a\/(.*)\1 \1b\/\2\1$/.exec(m[1]);
            const name = half ? nameOf(`${half[1]}a/${half[2]}${half[1]}`) : null;
            files.push(file = { from: name, to: name, hunks: [] });
        } else if (line.startsWith("--- ") && (lines[i + 1] || "").startsWith("+++ ")) {
            if (!file || file.hunks.length) files.push(file = { hunks: [] });
            file.from = nameOf(line.slice(4));
            file.to = nameOf(lines[++i].slice(4));
        } else if (!file) continue;
        else if ((m = /^rename from (.*)$/.exec(line))) file.from = nameOf(m[1]);
        else if ((m = /^rename to (.*)$/.exec(line))) file.to = nameOf(m[1]);
        else if (/^new file mode/.test(line)) { file.from = null; if (!/ 100(644|755)$/.test(line)) file.odd = "it is a link"; }
        else if (/^deleted file mode/.test(line)) file.to = null;
        else if (/^(Binary files |GIT binary patch)/.test(line)) file.odd = "it isn't text";
        else if ((m = /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line))) {
            let before = m[2] === undefined ? 1 : +m[2], after = m[3] === undefined ? 1 : +m[3];
            const hunk = { at: +m[1], lines: [] };
            while ((before > 0 || after > 0) && i + 1 < lines.length) {
                const next = lines[++i], sign = next[0] || " ";
                if (sign === "\\") { hunk.lines.at(-1).bare = true; continue; }
                if (!" +-".includes(sign)) { file.odd = "its diff is broken"; break; }
                hunk.lines.push({ sign, text: next.slice(1) });
                if (sign !== "+") before--;
                if (sign !== "-") after--;
            }
            if (before || after) file.odd = "its diff is broken";
            if ((lines[i + 1] || "").startsWith("\\") && hunk.lines.length) { hunk.lines.at(-1).bare = true; i++; }
            file.hunks.push(hunk);
        }
    }
    return files;
}

/** The text with the hunks in it, or null when a hunk's lines aren't there. */
function apply(text, hunks) {
    const crlf = /\r\n/.test(text);
    const lines = text === "" ? [] : text.replace(/\r\n/g, "\n").split("\n");
    let moved = 0, floor = 0;
    for (const { at, lines: hunk } of hunks) {
        const clean = (x) => (crlf ? x.replace(/\r$/, "") : x);
        const old = hunk.filter((l) => l.sign !== "+").map((l) => clean(l.text)), now = hunk.filter((l) => l.sign !== "-").map((l) => clean(l.text));
        const fits = (n) => n >= floor && n + old.length <= lines.length && old.every((l, k) => lines[n + k] === l);
        const want = Math.max(floor, (old.length ? at - 1 : at) + moved);
        let found = -1;
        for (let d = 0; found < 0 && d <= lines.length; d++) found = fits(want - d) ? want - d : fits(want + d) ? want + d : -1;
        if (found < 0) return null;
        lines.splice(found, old.length, ...now);
        // The end of the file: git marks a last line without a line break; the split above ends in "" when there is one.
        const oldEnd = hunk.filter((l) => l.sign !== "+").at(-1), newEnd = hunk.filter((l) => l.sign !== "-").at(-1);
        if ((text === "" || (oldEnd && oldEnd.bare)) && newEnd && !newEnd.bare && lines.at(-1) !== "") lines.push("");
        if (newEnd && newEnd.bare && !(oldEnd && oldEnd.bare) && lines.at(-1) === "") lines.pop();
        moved = found + now.length - (at - 1) - old.length;
        floor = found + now.length;
    }
    return lines.join(crlf ? "\r\n" : "\n");
}

const NOT_PAGE = "it isn't part of the page";

function carry(diff, { page, keep = [], read }) {
    const files = [], left = [];
    if (typeof diff !== "string" || diff.length > MAX_DIFF) return { files, left: [{ path: "", why: "it is too large" }], said: "That change is too large to show here." };
    const all = readDiff(diff);
    const now = new Map();
    const current = (path) => (now.has(path) ? now.get(path) : read(path));
    const size = () => [...now.values()].reduce((n, t) => n + (t ? t.length : 0), 0);
    for (const f of all) {
        const path = f.to || f.from;
        const why = (() => {
            if (![f.from, f.to].filter((x) => x !== null && x !== undefined).every(plain) || !path) return "its name can't be used";
            if (![f.from, f.to].filter(Boolean).every((p) => among(p, page) && !among(p, keep))) return NOT_PAGE;
            if (f.odd) return f.odd;
            if (now.size >= MAX_FILES) return "there are too many files";
            const old = f.from ? current(f.from) : null;
            if (f.from && typeof old !== "string") return "this site doesn't have it";
            if (f.to && f.to !== f.from && typeof current(f.to) === "string") return "this site has another file of that name";
            if (!f.to) { now.set(f.from, null); return null; }
            const text = f.from ? apply(old, f.hunks) : f.hunks.flatMap((h) => h.lines).filter((l) => l.sign === "+").map((l) => l.text + (l.bare ? "" : "\n")).join("");
            if (text === null) return "those lines are different here";
            if (size() + text.length > MAX_TEXT) return "it is too large";
            if (f.from && f.from !== f.to) now.set(f.from, null);
            now.set(f.to, text);
            return null;
        })();
        if (why) left.push({ path: path || "", why });
    }
    for (const [path, text] of now) files.push({ path, text });
    return { files, left, said: sayLeft(files, left) };
}

/** What a visitor is told of the parts that were left out, or "". */
function sayLeft(files, left) {
    if (!left.length) return "";
    const server = left.filter((x) => x.why === NOT_PAGE).length, other = left.length - server;
    const parts = [server && "parts that run on the server or build the site, which stay as they are", other && `${other === 1 ? "one file" : `${other} files`} that couldn't be fitted into this site`].filter(Boolean);
    return `${files.length ? "Left out" : "Nothing could be shown"}: ${parts.join(", and ")}.`;
}

// What a site that keeps replacements takes in one of them.
const MAX_FIND = 4_000;
const MAX_REPLACE = 20_000;

/** The changes of one file as replacements in a finished page that holds this file's text, in order. */
function replaces(diff, path, page) {
    const file = readDiff(String(diff)).find((f) => f.to === path && f.from === path);
    if (!file || file.odd || !file.hunks.length) return null;
    const out = [];
    let now = page;
    for (const { lines } of file.hunks) {
        /* The change from line `first` to line `last`: what stands before it is changed already, what follows isn't yet. With as many
           of the lines around it as stand in the page too: the build may have put something in the place of one of them. */
        const change = (first, last) => {
            const side = (from, to, without) => lines.slice(from, to).filter((l, k) => l.sign !== (from + k < first ? "-" : from + k > last ? "+" : without)).map((l) => l.text).join("\n");
            const spans = [];
            for (let from = 0; from <= first; from++) for (let to = lines.length; to > last; to--) spans.push([from, to]);
            for (const [from, to] of spans.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))) {
                const find = side(from, to, "+"), replace = side(from, to, "-");
                if (find.trim() && find.length <= MAX_FIND && replace.length <= MAX_REPLACE && now.split(find).length === 2) return { find, replace };
            }
            return null;
        };
        const make = (one) => { now = now.replace(one.find, () => one.replace); out.push(one); };
        // The hunk at once if it can be, else each of its changes alone.
        const changed = lines.flatMap((l, k) => (l.sign === " " ? [] : [k]));
        const atOnce = changed.length ? change(changed[0], changed.at(-1)) : null;
        if (atOnce) { make(atOnce); continue; }
        for (let k = 0; k < changed.length; k++) {
            const first = changed[k];
            while (changed[k + 1] === changed[k] + 1) k++;
            const one = change(first, changed[k]);
            if (!one) return null;
            make(one);
        }
    }
    return out;
}

const MAX_CELLS = 16_000_000;

/** A diff that takes `before` to `after`, or "" when they are the same: a part for every place that changed, as git makes it. */
function whole(path, before, after) {
    if (before === after) return "";
    const [a, b] = [before, after].map((text) => (text === "" ? [] : text.replace(/\n$/, "").split("\n").map((l, i, all) => (i === all.length - 1 && !text.endsWith("\n") ? `${l}\n\\ No newline at end of file` : l))));
    let top = 0, end = 0;
    while (top < Math.min(a.length, b.length) && a[top] === b[top]) top++;
    while (end < Math.min(a.length, b.length) - top && a.at(-1 - end) === b.at(-1 - end)) end++;
    // The longest run of lines both have between those two; two very long and very different texts are taken as changed throughout.
    const n = a.length - end - top, m = b.length - end - top, lines = [];
    const rest = n * m <= MAX_CELLS ? Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)) : null;
    if (rest) for (let i = n - 1; i >= 0; i--) for (let k = m - 1; k >= 0; k--) rest[i][k] = a[top + i] === b[top + k] ? rest[i + 1][k + 1] + 1 : Math.max(rest[i + 1][k], rest[i][k + 1]);
    const put = (sign, text) => lines.push({ sign, text });
    a.slice(0, top).forEach((l) => put(" ", l));
    for (let i = 0, k = 0; i < n || k < m;) {
        if (rest && i < n && k < m && a[top + i] === b[top + k]) { put(" ", a[top + i++]); k++; }
        else if (i < n && (!rest || k >= m || rest[i + 1][k] >= rest[i][k + 1])) put("-", a[top + i++]);
        else put("+", b[top + k++]);
    }
    a.slice(a.length - end).forEach((l) => put(" ", l));
    const out = [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`];
    let old = 0, now = 0, at = 0;
    while (at < lines.length) {
        const first = lines.findIndex((l, k) => k >= at && l.sign !== " ");
        if (first < 0) break;
        // Until seven lines in a row are the same: three after this change and three before the next.
        let last = first;
        for (let k = first; k < lines.length && k - last < 7; k++) if (lines[k].sign !== " ") last = k;
        const from = Math.max(at, first - 3), to = Math.min(lines.length, last + 4), part = lines.slice(from, to);
        old += from - at; now += from - at;
        const count = (sign) => part.filter((l) => l.sign !== sign).length, span = (start, many) => `${many ? start + 1 : start},${many}`;
        out.push(`@@ -${span(old, count("+"))} +${span(now, count("-"))} @@`, ...part.map((l) => l.sign + l.text));
        old += count("+"); now += count("-"); at = to;
    }
    return out.join("\n") + "\n";
}

return { carry, replaces, whole, sayLeft, readDiff, among };
})();

if (typeof module === "object" && module.exports) module.exports = carrying;
