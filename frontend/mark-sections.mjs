/**
 * mark-sections.mjs — gives the parts of an exported document stable names.
 *
 * Google's export has no heading tags and generated class names, so a script that filters or reorders the page
 * had to guess what is a heading and what is an entry. This adds attributes to the opening tags, and nothing else:
 * no text, tag, class or space changes, so the page looks and reads as before.
 *
 *   data-heading="section" data-section="NAME"                            the heading of a section
 *   data-heading="subsection" data-section="NAME" data-subsection="NAME"  the heading of a part of it
 *   data-entry="ID" data-section="NAME" [data-subsection="NAME"]          a whole entry; where one entry takes
 *                                                                         several rows or lines, all carry the same ID
 *   data-long                                                             holds a run too long for a phone's line
 *
 * Names are made from the headings' words and an ID from the entry's words, so that adding or moving an entry
 * leaves the others' marks as they were. What is what is decided by structure alone. Where the structure is not
 * clear, the part stays unmarked: a script that finds no mark can still look for itself, one that finds a wrong
 * mark cannot know it.
 */
import { createHash } from 'node:crypto';

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const LONG = 25;   // characters without a space: more than a phone's column holds, and longer than ordinary words

/** The elements as a tree with their places in the text, or null when the tags do not pair up. */
function parse(html) {
  const root = { tag: '', attrs: '', kids: [], parent: null, from: 0 };
  let at = root;
  let last = 0;
  const text = (end) => { if (end > last) at.kids.push({ tag: '#text', text: html.slice(last, end), parent: at }); };
  const token = /<!--[\s\S]*?-->|<style\b[^>]*>[\s\S]*?<\/style>|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  for (const m of html.matchAll(token)) {
    text(m.index);
    last = m.index + m[0].length;
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      if (at.tag !== tag) return null;
      at = at.parent;
      continue;
    }
    // At the end of the opening tag, so that text which begins with <tr class="..." still finds its place.
    const el = { tag, attrs: m[3], kids: [], parent: at, insert: last - 1 };
    at.kids.push(el);
    if (!VOID.has(tag) && !m[3].endsWith('/')) at = el;
  }
  text(html.length);
  return at === root ? root : null;
}

const decode = (x) => x.replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
const textNodes = (el) => (el.tag === '#text' ? [el] : el.kids.flatMap(textNodes));
const wordsOf = (el) => textNodes(el).map((t) => decode(t.text)).join('').replace(/\s+/g, ' ').trim();
const kidsOf = (el, ...tags) => el.kids.filter((k) => tags.includes(k.tag));
const classesOf = (el) => (/\bclass="([^"]*)"/.exec(el.attrs)?.[1] || '').split(/\s+/).filter(Boolean);
const spanOf = (el, name) => Number(new RegExp(`\\b${name}="(\\d+)"`).exec(el.attrs)?.[1] || 1);
const all = (el, test) => el.kids.flatMap((k) => (k.tag === '#text' ? [] : [...(test(k) ? [k] : []), ...all(k, test)]));

/** A name from a heading's words. */
function slug(words) {
  const whole = words.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return whole.length <= 40 ? whole : whole.slice(0, 41).replace(/-[^-]*$/, '');
}

/** The same name twice would join two parts that are not one. */
function unique(taken, name) {
  let n = 1;
  let out = name;
  while (taken.has(out)) out = `${name}-${++n}`;
  taken.add(out);
  return out;
}

export function markSections(html) {
  const tree = parse(html);
  const none = { html, sections: 0, subsections: 0, entries: 0, unclear: [] };
  if (!tree) return { ...none, unclear: ['the tags do not pair up'] };

  const marks = new Map();
  const mark = (el, attrs) => marks.set(el, (marks.get(el) || '') + attrs);

  /* Long runs, which may be cut into several spans. */
  for (const block of all(tree, (e) => ['p', 'li', 'td', 'th'].includes(e.tag) || /^h[1-6]$/.test(e.tag))) {
    if (all(block, (e) => ['p', 'li', 'td', 'table'].includes(e.tag)).length) continue;
    const nodes = textNodes(block);
    const line = nodes.map((t) => decode(t.text));
    for (const run of line.join('').matchAll(/[^\s]+/g)) {
      // An e-mail address fits a phone's column on its own, and reads badly in two pieces.
      if (run[0].length < LONG || /^[^\s\/]+@[^\s\/]+$/.test(run[0])) continue;
      let from = 0;
      nodes.forEach((t, i) => {
        const to = from + line[i].length;
        if (to > run.index && from < run.index + run[0].length && !marks.has(t.parent)) mark(t.parent, ' data-long');
        from = to;
      });
    }
  }

  /* The element that holds the document's blocks: the one with the most of them. */
  const isBlock = (e) => ['p', 'table', 'ul', 'ol', 'hr'].includes(e.tag) || /^h[1-6]$/.test(e.tag);
  const holders = all(tree, (e) => ['div', 'main', 'article', 'section'].includes(e.tag)).concat(tree);
  const size = (e) => e.kids.filter(isBlock).length;
  const doc = holders.reduce((a, b) => (size(b) > size(a) ? b : a));
  const blocks = doc.kids.filter(isBlock).map((el) => ({ el, tag: el.tag, words: wordsOf(el) }));

  /* What is a heading. */
  const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
  const having = (rule) => new Set([...css.matchAll(/\.([\w-]+)\s*\{([^}]*)\}/g)].filter((m) => rule.test(m[2])).map((m) => m[1]));
  const underlined = having(/text-decoration:\s*underline/);
  const bold = having(/font-weight:\s*(?:[6-9]00|bold)/);
  /* Every word of it, or a line with one underlined link in it would pass for a heading. */
  const whole = (el, classes, tag) => textNodes(el).filter((t) => decode(t.text).trim()).every((t) => {
    for (let e = t.parent; e && e !== doc; e = e.parent) if (e.tag === tag || classesOf(e).some((c) => classes.has(c))) return true;
    return false;
  });
  const isLine = (b) => b && b.tag === 'p' && b.words;
  const alone = (i) => !isLine(blocks[i - 1]);
  const levels = blocks.filter((b) => /^h[1-6]$/.test(b.tag) && b.words).map((b) => b.tag);
  const top = [...new Set(levels)].sort().find((l) => levels.filter((x) => x === l).length > 1);
  const kindOf = (b, i) => {
    if (!b.words) return '';
    if (/^h[1-6]$/.test(b.tag)) return !top || b.tag < top ? '' : b.tag === top ? 'section' : 'subsection';
    if (top || b.tag !== 'p' || b.words.length > 100 || !alone(i) || all(b.el, (e) => e.tag === 'a').length) return '';
    if (whole(b.el, underlined, 'u')) return 'subsection';
    return b.words === b.words.toUpperCase() && (b.words.match(/\p{L}/gu) || []).length >= 4 && !isLine(blocks[i + 1]) ? 'section' : '';
  };

  const parts = [];
  for (const [i, b] of blocks.entries()) {
    const kind = kindOf(b, i);
    if (kind) parts.push({ kind, ...b, body: [] });
    else if (parts.length) parts[parts.length - 1].body.push(b);
  }

  /* What is an entry: a list of the elements each one is made of, or null when that is not clear. */
  const ofList = (list) => kidsOf(list, 'li').filter(wordsOf).map((li) => [li]);
  function ofTable(table) {
    const rows = kidsOf(table, 'tr').concat(kidsOf(table, 'tbody').flatMap((t) => kidsOf(t, 'tr')));
    const out = [];
    let joined = 0;   // rows still to come that a cell above reaches into
    for (const [i, row] of rows.entries()) {
      const cells = kidsOf(row, 'td', 'th');
      const words = cells.map(wordsOf);
      if (joined > 0 && out.length) out[out.length - 1].push(row);
      else if (!words.some(Boolean)) continue;
      else if (cells.length > 1) {
        const heads = cells.every((c) => c.tag === 'th') || words.every((w) => w === w.toUpperCase() && /\p{L}{4}/u.test(w));
        if (i === 0 && heads) continue;
        // Cells that each hold several lines side by side are several entries in one row.
        const lines = cells.map((c) => kidsOf(c, 'p').filter(wordsOf).length).filter((n) => n > 1);
        if (new Set(lines).size < lines.length) return null;
        if (words[0]) out.push([row]);
        else if (out.length) out[out.length - 1].push(row);
        else return null;
      } else {
        const lists = kidsOf(cells[0], 'ul', 'ol');
        const items = lists.flatMap(ofList);
        const alsoLines = kidsOf(cells[0], 'p').some(wordsOf);
        if (items.length > 1 && alsoLines) return null;
        if (items.length > 1) out.push(...items); else out.push([row]);
      }
      joined = Math.max(joined - 1, ...cells.map((c) => spanOf(c, 'rowspan') - 1), 0);
    }
    return out;
  }
  function ofLines(body) {
    const starts = (b) => b.tag === 'p' && (whole(b.el, bold, 'b') || /^(?:\d{1,2}\/)?\d{2,4}\s*(?:[-\u2013\u2014]|to\b)/.test(b.words));
    const full = body.filter((b) => b.words);
    if (!full.length || !starts(full[0])) return null;
    const out = [];
    for (const b of full) if (starts(b)) out.push([b.el]); else out[out.length - 1].push(b.el);
    return out;
  }
  function entriesOf(body) {
    const holds = (...tags) => body.some((b) => tags.includes(b.tag) && b.words);
    if (holds('table')) {
      // A line between or after the tables belongs to nobody for certain.
      const found = body.filter((b) => b.words && b.tag !== 'p').map((b) => (b.tag === 'table' ? ofTable(b.el) : ofList(b.el)));
      return found.includes(null) ? null : found.flat();
    }
    if (holds('p')) return ofLines(body);
    return holds('ul', 'ol') ? body.filter((b) => b.words).flatMap((b) => ofList(b.el)) : [];
  }

  const count = { sections: 0, subsections: 0, entries: 0, unclear: [] };
  const sections = new Set();
  const ids = new Set();
  let section = '';
  let subs = new Set();
  for (const part of parts) {
    const name = slug(part.words);
    if (part.kind === 'section') {
      section = name && unique(sections, name);
      subs = new Set();
    }
    if (!name || !section) continue;   // a part of no section
    const sub = part.kind === 'subsection' ? unique(subs, name) : '';
    const belongs = ` data-section="${section}"${sub ? ` data-subsection="${sub}"` : ''}`;
    mark(part.el, ` data-heading="${part.kind}"${belongs}`);
    count[part.kind + 's'] += 1;
    const entries = entriesOf(part.body);
    if (!entries) { count.unclear.push(sub ? `${section} / ${sub}` : section); continue; }
    for (const elements of entries) {
      // Without the list number that the export writes into the text: it changes when an entry is added above.
      const words = elements.map(wordsOf).join(' ').replace(/^\d+\.\s*/, '');
      const id = unique(ids, createHash('sha256').update(words).digest('hex').slice(0, 6));
      for (const el of elements) mark(el, ` data-entry="${id}"${belongs}`);
      count.entries += 1;
    }
  }

  const places = [...marks].map(([el, attrs]) => [el.insert, attrs]).filter(([at]) => at !== undefined).sort((a, b) => a[0] - b[0]);
  let out = '';
  let last = 0;
  for (const [at, attrs] of places) { out += html.slice(last, at) + attrs; last = at; }
  return { html: out + html.slice(last), ...count };
}
