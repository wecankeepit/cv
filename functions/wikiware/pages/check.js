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
 *   pageCheck.compare(before, after, wish) -> { faults, facts, same, bad }  lists of words: what is wrong, what changed, what is as it was; `bad`
 *                                                        is a number to compare versions by, where doing nothing is worst;
 *                                                        each side: what was found, by the name of the view
 *
 *   pageCheck.shows(found) -> lines                      what stands on that page, for an AI that knows only its code
 *
 *   pageCheck.alike(a, b) -> boolean                     whether nothing differs that can be seen or clicked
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

    /** What ::before and ::after draw out of the flow: signs, dots and lines. */
    function signs() {
        const out = [];
        for (const el of [...document.body.querySelectorAll("*")].slice(0, 20000)) for (const part of ["::before", "::after"]) {
            const p = getComputedStyle(el, part);
            if (p.position !== "absolute" || /^(none|normal)$/.test(p.content) || p.display === "none" || p.visibility !== "visible" || +p.opacity < 0.05) continue;
            let home = el;
            while (home !== document.documentElement && getComputedStyle(home).position === "static") home = home.parentElement;
            const px = (name) => parseFloat(p[name]) || 0, h = home.getBoundingClientRect(), words = p.content !== '""';
            const left = h.left + home.clientLeft + parseFloat(p.left) + px("marginLeft"), top = h.top + home.clientTop + parseFloat(p.top) + px("marginTop");
            const border = p.boxSizing !== "border-box", wide = parseFloat(p.width) + (border ? px("paddingLeft") + px("borderLeftWidth") + px("borderRightWidth") : 0), high = parseFloat(p.height) + (border ? px("paddingTop") + px("borderTopWidth") + px("borderBottomWidth") : 0);
            if (![left, top, wide, high].every(Number.isFinite)) continue;
            const inks = words ? [p.color] : [p.backgroundColor, ...["Left", "Right", "Top", "Bottom"].filter((side) => px(`border${side}Width`)).map((side) => p[`border${side}Color`])], under = ground(el);
            const ink = inks.map(colorOf).sort((a, b) => b[3] - a[3])[0], thin = !words && Math.min(wide, high) <= 24;
            if (!words && !ink[3] && p.backgroundImage === "none") continue;
            const [a, b] = under ? [light(over(ink, under)), light(under)].sort((x, y) => y - x) : [1, 0];
            out.push({ part, words, thin, ink: under ? hex(over(ink, under)) : hex(ink), ratio: p.backgroundImage === "none" ? (a + 0.05) / (b + 0.05) : 21, at: nameOf(el), of: (el.closest("[data-section]") || { dataset: {} }).dataset.section || "",
                what: words ? p.content.slice(0, 20) : `shape ${Math.round(wide)} px wide and ${Math.round(high)} px high`, box: showing(el, { left, top, right: left + wide, bottom: top + high }) });
        }
        return out;
    }
    /** The same signs counted: one line for all that differ only in how high they are and where they stand. */
    function drawings(drawn) {
        const out = new Map();
        for (const d of drawn) {
            if (!d.box) continue;
            const what = d.words ? d.what : d.what.replace(/ and \d+ px high$/, (high) => (parseInt(high.slice(5), 10) > 24 ? " and higher" : high)), key = `${d.part} ${what} ${d.of}`;
            const one = out.get(key) || { key, part: d.part, what, of: d.of, at: d.at, ink: d.ink, count: 0, ratio: 21 };
            one.count++; one.ratio = Math.min(one.ratio, +d.ratio.toFixed(1));
            out.set(key, one);
        }
        return [...out.values()].slice(0, 30);
    }

    /** Words that are cut off at the right and can't be scrolled to. */
    function beyond() {
        const out = [];
        for (const el of [...document.body.querySelectorAll("*")].slice(0, 20000)) {
            const words = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName) ? "" : ownWords(el);
            if (!words || getComputedStyle(el).visibility !== "visible") continue;
            const range = document.createRange();
            range.selectNodeContents(el);
            const box = range.getBoundingClientRect();
            if (!room(box)) continue;
            for (let up = el; up; up = up.parentElement) {
                const s = getComputedStyle(up), b = up.getBoundingClientRect();
                if (s.display === "none" || +s.opacity < 0.05 || /auto|scroll/.test(s.overflowX)) break;
                if (s.display === "inline" || !/hidden|clip/.test(s.overflowX)) continue;
                // What is folded or kept for screen readers only isn't cut off.
                if (b.width < 3 || b.height < 3) break;
                if (box.right > (up === document.body || up === document.documentElement ? innerWidth : b.right) + 4) { out.push(words.slice(0, 60)); break; }
            }
        }
        return out;
    }

    /** Words that a line breaks in the middle. What is longer than 24 characters from space to space, such as an address, has to break somewhere. */
    function broken(all) {
        const out = [];
        for (const { el } of all) {
            if (/auto/.test(getComputedStyle(el).hyphens)) continue;
            for (const c of el.childNodes) {
                if (c.nodeType !== 3 || !c.data.trim()) continue;
                const range = document.createRange();
                range.selectNodeContents(c);
                if (range.getClientRects().length < 2) continue;
                for (const run of c.data.matchAll(/\S+/g)) for (const m of run[0].length > 24 ? [] : run[0].matchAll(/[\p{L}\p{N}]{4,}/gu)) {
                    range.setStart(c, run.index + m.index); range.setEnd(c, run.index + m.index + m[0].length);
                    const lines = [...range.getClientRects()].filter((r) => r.width > 0);
                    if (lines.length > 1 && lines.at(-1).top > lines[0].top + 3) out.push(m[0]);
                }
            }
        }
        return out.slice(0, 500);
    }

    /** Pictures that lost their proportions, by more than a tenth. */
    const squeezed = () => [...document.querySelectorAll("img")].filter((el) => {
        const b = el.getBoundingClientRect();
        return el.naturalWidth > 1 && room(b) && showing(el, b) && getComputedStyle(el).objectFit === "fill" && Math.abs(Math.log((el.clientWidth / el.clientHeight) / (el.naturalWidth / el.naturalHeight))) > 0.1;
    }).map((el) => el.currentSrc.slice(0, 200));

    /** The innermost part that reaches furthest beyond the right edge, with its measure. */
    function widest() {
        const far = [...document.body.querySelectorAll("*")].slice(0, 20000).map((el) => ({ el, b: el.getBoundingClientRect() })).filter(({ el, b }) => b.right > innerWidth + 2 && room(b) && showing(el, b));
        if (!far.length) return "";
        const most = Math.max(...far.map(({ b }) => b.right)), { el, b } = far.filter((f) => f.b.right > most - 2).at(-1);
        const long = plain(el.innerText || "").split(" ").sort((x, y) => y.length - x.length)[0] || "";
        return `${plain(el.cloneNode(false).outerHTML.replace(/<\/[^>]*>$/, "")).slice(0, 160)} "${plain(el.innerText || "").slice(0, 60)}", ${Math.round(b.width)} px wide, from ${Math.round(b.left)} to ${Math.round(b.right)} px${long.length > 24 ? `, with the long word "${long.slice(0, 80)}"` : ""}`;
    }

    /** All that shows in one number: place, words, colors and type, also of what ::before and ::after draw. */
    function sum() {
        let n = 5381;
        const add = (text) => { for (let i = 0; i < text.length; i++) n = (Math.imul(n, 33) ^ text.charCodeAt(i)) >>> 0; };
        const dress = (s) => [s.color, s.textDecorationLine, s.fontFamily, s.fontSize, s.fontWeight, s.fontStyle, s.backgroundColor, s.backgroundImage, s.boxShadow, s.borderTop, s.borderBottom, s.borderLeft, s.borderRight, s.borderRadius, s.opacity, s.transform, s.filter, s.fill].join("|");
        for (const el of [...document.body.querySelectorAll("*")].slice(0, 20000)) {
            const b = el.getBoundingClientRect(), s = getComputedStyle(el);
            if (!b.width || !b.height || s.visibility !== "visible" || s.opacity === "0") continue;
            const words = ownWords(el);
            add([Math.round(b.left + scrollX), Math.round(b.top + scrollY), Math.round(b.width), Math.round(b.height), words, dress(s), el.currentSrc || ""].join("|"));
            for (const part of ["::before", "::after"]) {
                const p = getComputedStyle(el, part);
                if (!/^(none|normal)$/.test(p.content)) add([p.content, p.position, p.left, p.top, p.width, p.height, dress(p)].join("|"));
            }
        }
        add(dress(getComputedStyle(document.body)) + dress(getComputedStyle(document.documentElement)));
        return n;
    }

    /** What stands out of the flow and lies on other words: also a sign put there by ::before or ::after. */
    function overlaps(all, drawn) {
        const boxes = [];
        for (const el of [...document.body.querySelectorAll("*")].slice(0, 20000)) {
            const s = getComputedStyle(el), b = el.getBoundingClientRect();
            if (/^(absolute|fixed)$/.test(s.position) && room(b) && (plain(el.innerText || "") || el.querySelector("svg, img"))) boxes.push({ el, box: showing(el, b), name: nameOf(el) });
        }
        for (const d of drawn) if (d.box && (d.words || d.thin)) boxes.push({ el: null, box: d.box, thin: d.thin, name: `the ${d.what} that ${d.part} puts at "${d.at}"`, sign: `${d.part} ${d.what.replace(/\d+ px high/, "")}` });
        const out = [], seen = new Set();
        for (const { el, box, name, sign, thin } of boxes) {
            if (!box || out.length >= 40 || seen.has(sign || name)) continue;
            const on = all.find((t) => !(el && (el.contains(t.el) || t.el.contains(el))) && t.rects.some((r) => { const c = cut(box, r); return c.right - c.left > (thin ? 0.9 : 2) && c.bottom - c.top > 4; }));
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
            put(head ? { heading: plain(head.innerText).slice(0, 60), of, top: !head.dataset.heading || head.dataset.heading === "section" } : { count: 1, of });
        }
        return out.slice(0, 60);
    }

    /** How the page writes a heading of each kind and an entry: its own names of classes, which its source may not have. */
    function markup(all) {
        const out = new Map();
        for (const { el } of all) {
            const head = el.closest("[data-heading]"), entry = head ? null : el.closest("[data-entry]"), what = head ? `A ${head.dataset.heading} heading` : entry && `An entry, its ${entry.tagName.toLowerCase()}`;
            if (what && !out.has(what) && out.size < 5) out.set(what, plain((head || entry).outerHTML).slice(0, 500));
        }
        return [...out].map(([what, html]) => ({ what, html }));
    }

    /** What stands side by side in the part that holds the headings, in order: for whoever wants to move or wrap a section. */
    function beside() {
        const heads = [...document.querySelectorAll("[data-heading][data-section]")];
        if (heads.length < 2) return null;
        let home = heads[0].parentElement;
        while (!heads.every((h) => home.contains(h))) home = home.parentElement;
        const out = [];
        for (const el of [...home.children].filter((c) => !/^(SCRIPT|STYLE)$/.test(c.tagName))) {
            const marked = el.matches("[data-section]") ? el : el.querySelector("[data-section]"), head = el.matches("[data-heading]") ? el.dataset.heading : "";
            const key = `${el.tagName.toLowerCase()}${head ? `, the ${head} heading "${plain(el.innerText).slice(0, 40)}"` : ""}${marked ? ` of ${marked.dataset.section}` : ""}`, last = out.at(-1);
            if (last && last.key === key) last.count++; else out.push({ key, count: 1 });
        }
        return { home: plain(home.cloneNode(false).outerHTML.replace(/<\/[^>]*>$/, "")).slice(0, 200), parts: out.slice(0, 40).map(({ key, count }) => (count > 1 ? `${count} x ${key}` : key)) };
    }

    // What one can see change when something is pressed: how many letters show, and the ground of the page.
    const state = () => { const all = texts(); return { chars: all.reduce((n, t) => n + t.words.length, 0), ground: hex(ground(document.body) || [0, 0, 0]), sign: all.map((t) => `${t.words}${getComputedStyle(t.el).color}`).join("|") }; };
    const short = ({ chars, ground: g }) => ({ chars, ground: g });
    const parts = () => texts().map((t) => t.words.slice(0, 40));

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
            const name = nameOf(el), native = el.matches("button, summary, input"), steps = [state()], all = parts();
            let hides = [];
            for (let i = 0; i < 3; i++) { el.click(); await pause(350); steps.push(state()); if (!i) { const left = new Set(parts()); hides = all.filter((w) => !left.has(w)); } }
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
            out.push({ name, works, keys, says: says(el), steps: steps.map(short), hides: { count: hides.length, first: hides.slice(0, 24) } });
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
        await Promise.race([document.fonts.ready, pause(3000)]);
        await pause(300);
        const words = texts(), drawn = signs();
        const page = ground(document.body) || [0, 0, 0];
        const found = { ...looks(words), outline: outline(words), markup: markup(words), beside: beside(), glares: glares(page), overlaps: overlaps(words, drawn), signs: drawings(drawn), beyond: beyond(), broken: broken(words), squeezed: squeezed(), widest: widest(), sum: sum(), wider: Math.round(document.documentElement.scrollWidth - innerWidth), chars: words.reduce((n, t) => n + t.words.length, 0), ground: hex(page) };
        if (view.tries) { found.typed = await type(); found.presses = await press(); }
        return { ...found, errors };
    }
    addEventListener("load", () => all().catch((err) => ({ failed: String(err && err.message) })).then((found) => parent.postMessage({ wikiware: 1, type: "measured", found }, "*")));
}

const PLACES = { wide: "On a wide light page", dark: "On the dark page", narrow: "On a phone (390 px wide)" };

const PLAIN = "ordinary text";

const inOrder = (parts) => parts.map((p) => (p.heading ? `"${p.heading}"` : `${p.count} ${p.count === 1 ? "entry" : "entries"}${p.of ? ` of ${p.of}` : ""}`)).join(", ");

/** What stands on a page, for somebody who knows only its code: its headings and entries in order, and how one of each is written. */
function shows({ wide }) {
    if (!wide || wide.failed) return [];
    return [wide.outline.length && `From top to bottom: ${inOrder(wide.outline)}.`.slice(0, 1500), ...wide.markup.map(({ what, html }) => `${what}: ${html}`),
        wide.beside && `Side by side in ${wide.beside.home}: ${wide.beside.parts.join("; ")}.`.slice(0, 1500)].filter(Boolean);
}

/** Whether two measured pages are the same to whoever looks at them and clicks on them. */
const alike = (a, b) => views.every(({ name }) => a[name] && b[name] && !a[name].failed && !b[name].failed && ["sum", "ground", "presses", "typed"].every((k) => JSON.stringify(a[name][k]) === JSON.stringify(b[name][k])));

/** What the change did, and what is wrong with it, each in one sentence. */
function compare(before, after, wish = "") {
    const faults = [], facts = [], same = [];
    let extent = 0;   // how far the faults go: between two versions with as many faults, the milder one is better
    for (const { name, width } of views) {
        const was = before[name], now = after[name], at = PLACES[name];
        if (!was || !now || was.failed || now.failed) continue;
        for (const e of now.errors) if (!was.errors.includes(e) && !faults.some((f) => f.includes(e))) faults.push(`A script stops with an error: ${e}`);
        const known = new Set(was.faint.map((f) => f.words)), faint = now.faint.filter((f) => !known.has(f.words));
        const past = now.beyond.filter((words) => !was.beyond.includes(words));
        const split = now.broken.filter((word) => !was.broken.includes(word));
        extent += (faint.length + split.length + past.length) / 1000 + Math.max(0, now.wider - Math.max(was.wider, 2)) / 2000;
        if (faint.length) {
            const worst = [...faint].sort((a, b) => a.ratio - b.ratio)[0];
            faults.push(`${at}, ${faint.length === 1 ? "one text is" : `${faint.length} texts are`} hard to read, for example "${worst.words}" (${worst.kind}): ${worst.ink} on ${worst.ground}, contrast ${worst.ratio}, and it should be at least 4.5.`);
        }
        if (now.wider > 2 && now.wider > was.wider + 2) faults.push(`${at}, the page is ${now.wider} px wider than the ${width} px of the screen, so it scrolls sideways.${now.widest ? ` What sticks out furthest: ${now.widest}.` : ""}`);
        if (past.length) faults.push(`${at}, ${past.length === 1 ? "one text is" : `${past.length} texts are`} cut off at the right and can't be scrolled to, for example "${past[0]}". Hiding what is too wide is no repair: it has to fit or wrap.`);
        if (split.length && name !== "dark") faults.push(`${at}, ${split.length === 1 ? "one word breaks" : `${split.length} words break`} in the middle, for example "${split[0]}": its column is too narrow, or the style breaks words anywhere.`);
        if (now.squeezed.some((src) => !was.squeezed.includes(src)) && name !== "dark") faults.push(`${at}, a picture is squeezed: it lost its proportions.`);
        for (const d of now.signs) {
            if (was.signs.some((e) => e.key === d.key)) continue;
            if (name !== "narrow") facts.push(`${at}: ${d.part} draws ${d.words ? d.what : `a ${d.what}`}, ${d.ink}, at ${d.count} ${d.count === 1 ? "place" : "places"}${d.of ? ` in ${d.of}` : ""}, the first at "${d.at}".`);
            if (d.ratio < 1.3) faults.push(`${at}, ${d.words ? d.what : `the ${d.what}`} that ${d.part} draws at "${d.at}" can't be told from the ground: ${d.ink} on ${now.ground}.`);
        }
        for (const d of was.signs) if (name === "wide" && !now.signs.some((e) => e.key === d.key)) facts.push(`${at}: ${d.words ? d.what : `the ${d.what}`} that ${d.part} drew at "${d.at}" is gone.`);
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
            const line = inOrder;
            const [a, b] = [line(was.outline), line(now.outline)];
            if (a !== b) facts.push(`From top to bottom it was: ${a}. It is now: ${b}.`.slice(0, 3000));
            else if (a) same.push(`From top to bottom: ${a}.`.slice(0, 1500));
            // Entries under the heading of another section, or above their own, where that wasn't so. Which heading is whose, the page says itself.
            const strays = (parts) => {
                const out = new Map();
                let over = null;
                for (const p of parts) {
                    if (p.heading) { if (p.of && p.top) over = p; }
                    else if (p.of && (over ? over.of !== p.of : parts.some((q) => q.top && q.of === p.of)) && !out.has(p.of)) out.set(p.of, over);
                }
                return out;
            };
            const before = strays(was.outline);
            for (const [of, over] of strays(now.outline)) {
                const own = now.outline.find((p) => p.top && p.of === of);
                if (!before.has(of) && own) faults.push(`Entries of the section ${of} stand ${over ? `under the heading "${over.heading}"` : "above their own heading"}, not under "${own.heading}": a section moves with all its parts, the heading and what follows it.`);
            }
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
            facts.push(`Clicking "${p.name}" ${!p.works ? "changes nothing that shows" : `leaves ${share(b)} of the page's letters showing, clicking again ${share(c)}`}.${p.hides.count ? ` It hides ${p.hides.count} ${p.hides.count === 1 ? "text" : "texts"}: ${p.hides.first.map((w) => `"${w}"`).join(", ")}${p.hides.count > p.hides.first.length ? " and more" : ""}.` : ""}`);
            if (!p.works && !/print|copy|download|share|mail/i.test(p.name)) faults.push(`"${p.name}" can be clicked, but clicking it three times changes nothing that shows.`);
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
    const idle = alike(before, after);
    if (idle && !faults.length) faults.push("Nothing changed that can be seen or clicked: this version doesn't do what the wish asks for.");
    return { faults: faults.slice(0, 10), facts: facts.slice(0, 24), same: same.slice(0, 16), bad: idle ? 100 : faults.length + Math.min(0.9, extent) };
}

return { views, measure, compare, shows, alike };
})();

if (typeof module === "object" && module.exports) module.exports = pageCheck;
