/**
 * check.js: how a changed page turned out, measured in a frame nobody sees, before a visitor is offered it.
 *
 * An AI that changes a page doesn't see it. This looks for what it would see at once: a script that stops, words that can't be read on
 * their ground, a sign lying over a letter, a page wider than the screen, a button that no longer works, a search that leaves the wrong
 * entries standing. It compares the page before and after, so that what was so already isn't held against the change. It says what is, in
 * words an AI can work with; whether that is what the visitor wished for isn't judged here.
 *
 *   const views = pageCheck.views;                       wide, dark and narrow: { name, width, height, dark }
 *   `(${pageCheck.measure})(${JSON.stringify(view)})`    first script of the page in its frame; once loaded it posts
 *                                                        { wikiware: 1, type: "measured", found } to the page around it
 *   pageCheck.compare(before, after, wish) -> { faults, facts, same }     lists of words: what is wrong, what changed, what is as it was;
 *                                                        each side: what was found, by the name of the view
 *
 * The frame has to be a sandboxed one without the site's address, since a changed page runs in it.
 */
const pageCheck = (() => {
const views = [
    { name: "wide", width: 1200, height: 900, dark: false, tries: true },
    { name: "dark", width: 1200, height: 900, dark: true },
    { name: "narrow", width: 390, height: 800, dark: false },
];

/** Runs in the frame, alone: nothing from outside this function is there. */
function measure(view) {
    const errors = [], pressed = new Set();
    const wrong = (e) => { if (errors.length < 5) errors.push(String(e.message || (e.reason && e.reason.message) || e.reason || "Script error").slice(0, 300)); };
    addEventListener("error", wrong);
    addEventListener("unhandledrejection", wrong);
    // Nobody asked this frame for anything: it doesn't take the cursor from the visitor.
    HTMLElement.prototype.focus = () => {};
    // Light or dark as the view says, whatever this computer is set to.
    const media = window.matchMedia.bind(window);
    window.matchMedia = (q) => (/prefers-color-scheme/.test(q)
        ? Object.assign(new EventTarget(), { matches: /dark/.test(q) === view.dark, media: q, onchange: null, addListener() {}, removeListener() {} }) : media(q));
    const listen = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (name, ...rest) {
        if (name === "click" && this instanceof Element && this !== document.body && this !== document.documentElement) pressed.add(this);
        return listen.call(this, name, ...rest);
    };

    const pause = (ms) => new Promise((done) => setTimeout(done, ms));
    const plain = (text) => text.replace(/\s+/g, " ").trim();
    const ownWords = (el) => plain([...el.childNodes].filter((c) => c.nodeType === 3).map((c) => c.data).join(" "));
    const nameOf = (el) => plain(el.getAttribute("aria-label") || el.innerText || el.value || el.placeholder || el.title || "").slice(0, 60) || `<${el.tagName.toLowerCase()}>`;
    const cut = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
    const room = (b) => b.right - b.left > 1 && b.bottom - b.top > 1;

    /** The part of a box that shows: what its parents cut off is taken away, in the page's own coordinates. */
    function showing(el, box) {
        const s = getComputedStyle(el);
        if (s.visibility !== "visible") return null;
        let left = box, fixed = s.position === "fixed";
        for (let up = el; up && up !== document.body && up !== document.documentElement; up = up.parentElement) {
            const t = getComputedStyle(up);
            if (t.display === "none" || +t.opacity < 0.05) return null;
            if (!fixed && up !== el && t.overflow !== "visible") left = cut(left, up.getBoundingClientRect());
            if (t.position === "fixed") fixed = true;
        }
        return room(left) && left.right + scrollX > 0 && left.bottom + scrollY > 0 ? left : null;
    }
    const colorOf = (() => {
        const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), known = new Map();
        return (css) => {
            if (!known.has(css)) {
                pen.clearRect(0, 0, 1, 1); pen.fillStyle = css; pen.fillRect(0, 0, 1, 1);
                const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
                known.set(css, [r, g, b, a / 255]);
            }
            return known.get(css);
        };
    })();
    const over = (top, under) => under.slice(0, 3).map((c, i) => top[i] * top[3] + c * (1 - top[3])).concat(1);
    const light = (c) => c.slice(0, 3).map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [0.2126, 0.7152, 0.0722][i], 0);
    const hex = (c) => `#${c.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;
    /** The color behind an element, or null when a picture is there. */
    function ground(el) {
        const layers = [];
        for (let up = el; up; up = up.parentElement) {
            const s = getComputedStyle(up);
            if (s.backgroundImage !== "none") return null;
            const c = colorOf(s.backgroundColor);
            if (c[3] > 0) layers.push(c);
            if (c[3] === 1) break;
        }
        return layers.reverse().reduce((under, c) => over(c, under), [255, 255, 255, 1]);
    }
    function kindOf(el) {
        // A heading stays one when it can be clicked.
        const head = el.closest("h1, h2, h3, h4, h5, h6, [data-heading]");
        if (head) return `${head.dataset.heading || head.tagName.toLowerCase()} headings`;
        if (el.closest("button, input, select, textarea, summary, [role=button]")) return "buttons and fields";
        return el.closest("a[href]") ? "links" : "ordinary text";
    }

    /** All words that show: { el, words, kind, rects }. */
    function texts() {
        const all = [];
        for (const el of [...document.body.querySelectorAll("*")].slice(0, 20000)) {
            if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName)) continue;
            const words = ownWords(el);
            if (!words) continue;
            const rects = [];
            for (const c of el.childNodes) {
                if (c.nodeType !== 3 || !c.data.trim()) continue;
                const range = document.createRange();
                range.selectNodeContents(c);
                for (const r of range.getClientRects()) { const s = showing(el, r); if (s) rects.push(s); }
            }
            if (rects.length) all.push({ el, words, kind: kindOf(el), rects });
        }
        return all;
    }

    function looks(all) {
        const kinds = {}, faint = [];
        let largest = { size: 0 };
        for (const t of all) {
            const s = getComputedStyle(t.el), under = ground(t.el), size = parseFloat(s.fontSize);
            const ink = under ? over(colorOf(s.color), under) : colorOf(s.color);
            const k = kinds[t.kind] || (kinds[t.kind] = { chars: 0, colors: {}, sizes: {} });
            k.chars += t.words.length;
            k.colors[hex(ink)] = (k.colors[hex(ink)] || 0) + t.words.length;
            const of = k.sizes[+size.toFixed(1)] || (k.sizes[+size.toFixed(1)] = { chars: 0, words: t.words.slice(0, 60) });
            of.chars += t.words.length;
            if (size > largest.size) largest = { size: +size.toFixed(1), words: t.words.slice(0, 60) };
            if (!under) continue;
            const [a, b] = [light(ink), light(under)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
            if (ratio < (size >= 24 || (size >= 18.6 && +s.fontWeight >= 700) ? 3 : 4.5) && faint.length < 1000) {
                faint.push({ words: t.words.slice(0, 60), ratio: +ratio.toFixed(1), ink: hex(ink), ground: hex(under), kind: t.kind });
            }
        }
        const most = (of) => Object.entries(of).sort((a, b) => b[1] - a[1])[0][0];
        for (const k of Object.values(kinds)) {
            const [first, second] = Object.entries(k.sizes).map(([px, of]) => ({ px: +px, ...of })).sort((a, b) => b.chars - a.chars);
            Object.assign(k, { color: most(k.colors), size: first.px, second: second && second.chars > k.chars * 0.1 ? second : null, colors: undefined, sizes: undefined });
        }
        // How large the words are now that were the largest, is asked by their name.
        const named = Object.fromEntries(all.slice(0, 2000).map((t) => [t.words.slice(0, 60), +parseFloat(getComputedStyle(t.el).fontSize).toFixed(1)]).reverse());
        return { kinds, faint, largest, named };
    }

    /** What stands out of the flow and lies on other words: also a sign put there by ::before or ::after. */
    function overlaps(all) {
        const boxes = [];
        for (const el of [...document.body.querySelectorAll("*")].slice(0, 20000)) {
            const s = getComputedStyle(el), b = el.getBoundingClientRect();
            if (/^(absolute|fixed)$/.test(s.position) && room(b) && (plain(el.innerText || "") || el.querySelector("svg, img"))) boxes.push({ el, box: showing(el, b), name: nameOf(el) });
            for (const part of ["::before", "::after"]) {
                const p = getComputedStyle(el, part);
                if (p.position !== "absolute" || /^(none|normal|"")$/.test(p.content) || p.visibility !== "visible" || +p.opacity < 0.05) continue;
                let home = el;
                while (home !== document.documentElement && getComputedStyle(home).position === "static") home = home.parentElement;
                const h = home.getBoundingClientRect(), left = h.left + home.clientLeft + parseFloat(p.left) + (parseFloat(p.marginLeft) || 0), top = h.top + home.clientTop + parseFloat(p.top) + (parseFloat(p.marginTop) || 0);
                const wide = parseFloat(p.width) + (parseFloat(p.paddingLeft) || 0), high = parseFloat(p.height) + (parseFloat(p.paddingTop) || 0);
                if ([left, top, wide, high].every(Number.isFinite)) boxes.push({ el: null, box: showing(el, { left, top, right: left + wide, bottom: top + high }), name: `the ${p.content.slice(0, 20)} that ${part} puts at "${nameOf(el)}"`, sign: `${part} ${p.content}` });
            }
        }
        const out = [], seen = new Set();
        for (const { el, box, name, sign } of boxes) {
            if (!box || out.length >= 40 || seen.has(sign || name)) continue;
            const on = all.find((t) => !(el && (el.contains(t.el) || t.el.contains(el))) && t.rects.some((r) => { const c = cut(box, r); return c.right - c.left > 2 && c.bottom - c.top > 4; }));
            if (on) { seen.add(sign || name); out.push({ name, sign: sign || name, on: on.words.slice(0, 60) }); }
        }
        return out;
    }

    /** Fields to type in that stay bright on a dark page: their words can be read, but they glare. */
    const glares = (page) => [...document.querySelectorAll("input:not([type=checkbox], [type=radio], [type=range]), textarea, select")].filter((el) => showing(el, el.getBoundingClientRect()))
        .map((el) => ({ name: nameOf(el), ground: ground(el) })).filter((f) => f.ground && light(page) < 0.1 && light(f.ground) > 0.6).map((f) => ({ name: f.name, ground: hex(f.ground) }));

    /** Whether something besides the pointer says that this can be clicked. */
    const says = (el) => el.matches("button, summary, input") || Boolean(el.querySelector("button, summary, svg, img")) || /[^\p{L}\p{N}\p{P}\s]|[+\u2013\u2212\u203a\u00bb]\s*$|^\s*[+\u2013\u2212\u203a\u00bb]/u.test(el.innerText)
        || [el, ...el.querySelectorAll("*")].some((e) => ["::before", "::after"].some((part) => !/^(none|normal|"")$/.test(getComputedStyle(e, part).content)));

    /** What stands where, from top to bottom: each heading by its words, and between them how many entries, of which section where the page says so. */
    function outline(all) {
        const seen = new Set(), out = [];
        const put = (part) => { const last = out.at(-1); if (last && !part.heading && !last.heading && last.of === part.of) last.count++; else out.push(part); };
        for (const { el, rects } of all.map((t) => ({ el: t.el, rects: t.rects })).sort((a, b) => a.rects[0].top - b.rects[0].top || a.rects[0].left - b.rects[0].left)) {
            const head = el.closest("h1, h2, h3, h4, h5, h6, [data-heading]"), entry = head ? null : el.closest("[data-entry]");
            const key = head || (entry && entry.dataset.entry);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            const of = (head || entry).dataset.section || "";
            put(head ? { heading: plain(head.innerText).slice(0, 60), of } : { count: 1, of });
        }
        return out.slice(0, 60);
    }

    // What one can see change when something is pressed: how many letters show, and the ground of the page.
    const state = () => { const all = texts(); return { chars: all.reduce((n, t) => n + t.words.length, 0), ground: hex(ground(document.body) || [0, 0, 0]), sign: all.map((t) => `${t.words}${getComputedStyle(t.el).color}`).join("|") }; };
    const short = ({ chars, ground: g }) => ({ chars, ground: g });

    async function press() {
        const all = [...document.body.querySelectorAll("*")].filter((el) => !el.closest("a[href]") && (pressed.has(el) || el.matches("button, summary, [role=button]")
            || (getComputedStyle(el).cursor === "pointer" && getComputedStyle(el.parentElement).cursor !== "pointer" && !el.closest("label, input, select"))));
        const kinds = new Map();
        for (const el of all) {
            if (!showing(el, el.getBoundingClientRect())) continue;
            const kind = el.matches("button, summary") && !el.closest("[data-heading], h1, h2, h3, h4") ? nameOf(el) : `${el.tagName}.${el.dataset.heading || el.className}`;
            if (!kinds.has(kind)) kinds.set(kind, el);
        }
        const out = [];
        for (const el of [...kinds.values()].slice(0, 8)) {
            const name = nameOf(el), native = el.matches("button, summary, input"), steps = [state()];
            for (let i = 0; i < 3; i++) { el.click(); await pause(350); steps.push(state()); }
            const works = steps.some((s) => s.sign !== steps[0].sign);
            let keys = native || Boolean(el.querySelector("button, summary"));
            if (!keys && works) {
                const at = el.tabIndex >= 0 ? el : el.querySelector("[tabindex]:not([tabindex='-1'])") || el.closest("[tabindex]:not([tabindex='-1'])");
                if (at) {
                    const was = state();
                    at.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
                    await pause(350);
                    keys = state().sign !== was.sign;
                }
            }
            out.push({ name, works, keys, says: says(el), steps: steps.map(short) });
        }
        return out;
    }

    /** Types a word into a new field, and looks which parts of the page are left. */
    async function type() {
        const field = [...document.querySelectorAll("input:not([type]), input[type=text], input[type=search]")].find((el) => showing(el, el.getBoundingClientRect()));
        if (!field) return null;
        const marked = document.querySelector("[data-entry]"), parts = new Map();
        for (const el of document.querySelectorAll(marked ? "[data-entry]" : "li, tr, article, p")) {
            const id = marked ? el.dataset.entry : parts.size;
            parts.set(id, [...(parts.get(id) || []), el]);
        }
        const list = [...parts.values()].map((els) => ({ els, words: plain(els.map((el) => el.textContent).join(" ")).toLowerCase() })).filter((p) => p.words);
        const shows = (p) => p.els.some((el) => el.textContent.trim() && showing(el, el.getBoundingClientRect()));
        const start = list.filter(shows), count = new Map();
        for (const p of start) for (const w of new Set(p.words.match(/[a-z]{5,}/g) || [])) count.set(w, (count.get(w) || 0) + 1);
        const word = [...count].filter(([, n]) => n >= 2 && n <= start.length / 3).sort((a, b) => b[1] - a[1])[0];
        if (!word) return null;
        const put = async (text) => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, text);
            for (const name of ["input", "keyup", "change"]) field.dispatchEvent(new Event(name, { bubbles: true }));
            await pause(700);
            return list.filter(shows);
        };
        const left = await put(word[0]);
        // A heading that is left with nothing under it, where the page says which part belongs to which.
        const bare = [...document.querySelectorAll("[data-heading][data-section]")].filter((h) => showing(h, h.getBoundingClientRect()) && list.some((p) => p.els[0].dataset.section === h.dataset.section)
            && !left.some((p) => p.els[0].dataset.section === h.dataset.section)).map(nameOf);
        const again = await put("");
        const some = (ps) => ({ count: ps.length, first: ps.length ? ps[0].words.slice(0, 80) : "" });
        return { name: nameOf(field), word: word[0], all: start.length, left: left.length, wrong: some(left.filter((p) => !p.words.includes(word[0]))),
            lost: some(start.filter((p) => p.words.includes(word[0]) && !left.includes(p))), back: again.length, bare };
    }

    async function all() {
        // What moves is measured where it ends.
        const still = document.createElement("style");
        still.textContent = "*, *::before, *::after { transition-duration: 0s !important; transition-delay: 0s !important; animation-duration: 0s !important; animation-delay: 0s !important; }";
        document.head.append(still);
        await pause(300);
        const words = texts();
        const page = ground(document.body) || [0, 0, 0];
        const found = { ...looks(words), outline: outline(words), glares: glares(page), overlaps: overlaps(words), wider: Math.round(document.documentElement.scrollWidth - innerWidth), chars: words.reduce((n, t) => n + t.words.length, 0), ground: hex(page) };
        if (view.tries) { found.typed = await type(); found.presses = await press(); }
        return { ...found, errors };
    }
    addEventListener("load", () => all().catch((err) => ({ failed: String(err && err.message) })).then((found) => parent.postMessage({ wikiware: 1, type: "measured", found }, "*")));
}

const PLACES = { wide: "On a wide light page", dark: "On the dark page", narrow: "On a phone (390 px wide)" };

const PLAIN = "ordinary text";

/** What the change did, and what is wrong with it, each in one sentence. */
function compare(before, after, wish = "") {
    const faults = [], facts = [], same = [];
    for (const { name, width } of views) {
        const was = before[name], now = after[name], at = PLACES[name];
        if (!was || !now || was.failed || now.failed) continue;
        for (const e of now.errors) if (!was.errors.includes(e) && !faults.some((f) => f.includes(e))) faults.push(`A script stops with an error: ${e}`);
        const known = new Set(was.faint.map((f) => f.words)), faint = now.faint.filter((f) => !known.has(f.words));
        if (faint.length) {
            const worst = [...faint].sort((a, b) => a.ratio - b.ratio)[0];
            faults.push(`${at}, ${faint.length === 1 ? "one text is" : `${faint.length} texts are`} hard to read, for example "${worst.words}" (${worst.kind}): ${worst.ink} on ${worst.ground}, contrast ${worst.ratio}, and it should be at least 4.5.`);
        }
        if (now.wider > 2 && now.wider > was.wider + 2) faults.push(`${at}, the page is ${now.wider} px wider than the ${width} px of the screen, so it scrolls sideways.`);
        const lay = new Set(was.overlaps.map((o) => o.sign));
        for (const o of now.overlaps) if (!lay.has(o.sign) && !faults.some((f) => f.includes(`${o.name} lies`))) faults.push(`${at}, ${o.name} lies over the words "${o.on}".`);
        if (name !== "narrow") for (const kind of new Set([...Object.keys(was.kinds), ...Object.keys(now.kinds)])) {
            const a = was.kinds[kind], b = now.kinds[kind];
            if (!a || !b) { facts.push(`${at}: ${kind} are ${a ? "gone" : `new, ${b.color}, ${b.size} px`}.`); continue; }
            const color = a.color !== b.color, size = a.size !== b.size;
            if (color || size) facts.push(`${at}: ${kind}: ${[color && `color ${a.color} before, ${b.color} now`, size && `size ${a.size} px before, ${b.size} px now`].filter(Boolean).join(", ")}.`);
            if ((!color || !size) && kind !== "buttons and fields") same.push(`${at}: ${kind}: ${[!color && `color ${a.color}`, !size && `size ${a.size} px`].filter(Boolean).join(", ")}.`);
        }
        for (const f of now.glares) if (!was.glares.some((g) => g.name === f.name)) faults.push(`${at}, the field "${f.name}" stays bright: ${f.ground} on a page of ${now.ground}.`);
        // Making all words one size is the usual slip: what stood out no longer does.
        if (name === "wide" && was.kinds[PLAIN] && now.kinds[PLAIN]) {
            const text = now.kinds[PLAIN].size, title = now.named[was.largest.words];
            if (title && was.largest.size > was.kinds[PLAIN].size * 1.2 && title < was.largest.size && title <= text * 1.1) faults.push(`"${was.largest.words}" was the largest text, ${was.largest.size} px, and is ${title} px now, as small as ordinary text.`);
            for (const kind of Object.keys(was.kinds)) {
                const a = was.kinds[kind], b = now.kinds[kind];
                if (b && / headings$/.test(kind) && a.size > was.kinds[PLAIN].size && b.size <= text) faults.push(`The ${kind} were larger than ordinary text (${a.size} px and ${was.kinds[PLAIN].size} px) and aren't any more (${b.size} px and ${text} px).`);
            }
            const two = now.kinds[PLAIN].second;
            if (two && !was.kinds[PLAIN].second) faults.push(`Ordinary text was of one size and has two now: ${text} px, and ${two.px} px for example in "${two.words}".`);
        }
        if (name === "wide") {
            const line = (parts) => parts.map((p) => (p.heading ? `"${p.heading}"` : `${p.count} ${p.count === 1 ? "entry" : "entries"}${p.of ? ` of ${p.of}` : ""}`)).join(", ");
            const [a, b] = [line(was.outline), line(now.outline)];
            if (a !== b) facts.push(`From top to bottom it was: ${a}. It is now: ${b}.`.slice(0, 2000));
            // An entry above the heading of its own section, where that wasn't so.
            const early = (parts) => parts.filter((p, i) => p.count && p.of && parts.findIndex((q) => q.heading && q.of === p.of) > i).map((p) => p.of);
            for (const of of new Set(early(now.outline))) if (!early(was.outline).includes(of)) faults.push(`Entries of the section ${of} stand above their own heading, "${now.outline.find((p) => p.heading && p.of === of).heading}".`);
            const asks = /\b(text|font|letters?|type|words|everything)\b[^.;,]{0,30}\b(larger|bigger|smaller)\b|\b(larger|bigger|smaller)\b[^.;,]{0,12}\b(text|font|letters?|type|words)\b/i.exec(wish);
            const x = was.kinds[PLAIN], y = now.kinds[PLAIN], way = asks && (/smaller/i.test(asks[0]) ? "smaller" : "larger");
            if (asks && x && y && (way === "smaller" ? y.size >= x.size : y.size <= x.size)) faults.push(`The wish asks for ${way} text, and ordinary text was ${x.size} px and is ${y.size} px.`);
        }
        if (was.ground !== now.ground) facts.push(`${at}: the ground was ${was.ground} and is ${now.ground}.`);
        if (Math.abs(now.chars - was.chars) > was.chars * 0.02) facts.push(`${at}, ${Math.round((now.chars / was.chars) * 100)}% as many letters show at the start as before.`);
    }
    const was = before.wide, now = after.wide;
    if (was && now && !was.failed && !now.failed) {
        const themes = (p) => new Set(p.steps.map((s) => s.ground)).size > 1;
        for (const p of was.presses || []) {
            const still = (now.presses || []).find((q) => q.name === p.name);
            if (!still) facts.push(`The button "${p.name}" isn't there any more, or has another name.`);
            else if (themes(p) && !themes(still)) faults.push(`The button "${p.name}" no longer switches the page between light and dark.`);
            else if (p.works && !still.works) faults.push(`The button "${p.name}" no longer does anything.`);
        }
        for (const p of now.presses || []) {
            if ((was.presses || []).some((q) => q.name === p.name)) continue;
            const [a, b, c] = p.steps.map((s) => s.chars), share = (n) => `${Math.round((n / a) * 100)}%`;
            facts.push(`Clicking "${p.name}" ${!p.works ? "changes nothing that shows" : `leaves ${share(b)} of the page's letters showing, clicking again ${share(c)}`}.`);
            if (p.works && !p.keys) faults.push(`"${p.name}" can be clicked but not used with the keyboard (Tab, then Enter or Space).`);
            if (p.works && !p.says) faults.push(`Nothing on the page shows that "${p.name}" can be clicked, such as an arrow that turns.`);
        }
        const t = now.typed;
        if (t && !was.typed) {
            facts.push(`Typing "${t.word}" into "${t.name}" leaves ${t.left} of ${t.all} entries showing.`);
            if (t.left < t.all) {
                if (t.wrong.count) faults.push(`After typing "${t.word}" into "${t.name}", ${t.wrong.count} entries without that word still show, for example "${t.wrong.first}".`);
                if (t.lost.count) faults.push(`After typing "${t.word}" into "${t.name}", ${t.lost.count} entries with that word are hidden, for example "${t.lost.first}".`);
                if (t.bare.length) faults.push(`After typing "${t.word}" into "${t.name}", ${t.bare.length === 1 ? "a heading stays" : `${t.bare.length} headings stay`} with nothing left below, for example "${t.bare[0]}".`);
                if (t.back < t.all) faults.push(`After emptying "${t.name}", only ${t.back} of ${t.all} entries show again.`);
            }
        }
    }
    return { faults: faults.slice(0, 10), facts: facts.slice(0, 24), same: same.slice(0, 16) };
}

return { views, measure, compare };
})();

if (typeof module === "object" && module.exports) module.exports = pageCheck;
