// node --test frontend/mark-sections.test.mjs
// The person, places and works here are invented. The markup has the shape of a Google Docs export.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { markSections } from './mark-sections.mjs';

const P = (cls, text) => `<p class="c1"><span class="${cls}">${text}</span></p>`;
const blank = '<p class="c1 c9"><span class="c0"></span></p>';
const row = (...cells) => `<tr class="c3">${cells.map((c) => `<td class="c4" colspan="1" rowspan="1">${c}</td>`).join('')}</tr>`;
const table = (...rows) => `<table class="c5"><tbody>${rows.join('')}</tbody></table>`;
const item = (n, text) => `<ul class="c6 lst-kix_x-0"><li style="display: block"><span style="left: 0">${n}.</span><span class="c0">${text}</span></li></ul>`;
const link = (text) => `<a class="c2" href="https://example.com/x?a=1&amp;b=2">${text}</a>`;
const STYLE = '<style type="text/css">.c0{font-weight:400;text-decoration:none}.c7{font-weight:700;text-decoration:none}.c8{text-decoration:underline}.c2{color:inherit;text-decoration:inherit}</style>';
const doc = (...parts) => `${STYLE}<div id="contents"><div class="c10 doc-content">${parts.join('')}</div></div>`;

const jobs = [
  row(P('c0', '03/21-now'), P('c8', link('Kite engineer, Saltmere Works'))),
  row(P('c0', ''), P('c0', 'Two sails a week')),
  row(P('c0', '01/17-02/21'), P('c8', link('Rigger &amp; sailmaker, Port Orrin'))),
];
const works = [row(item(1, 'Box kites in light wind. example.com/a-very-long-address/with-no-spaces/at-all')), row(item(2, 'On bamboo'))];
const page = (work = works, job = jobs) => doc(
  table(row(P('c7', 'MAREN QUILLFEATHER') + P('c8', link('pdf')))), '<hr>', blank,
  table(row(P('c0', 'EMAIL') + P('c0', 'maren.quillfeather@saltmere.example'))), blank,
  P('c0', '&nbsp; &nbsp;TRAINING'), '<hr>', blank,
  table(row(P('c0', 'SCHOOL'), P('c0', 'DATES')), row(P('c0', 'Saltmere') + P('c0', 'Orrin'), P('c0', '2009') + P('c0', '2012'))), blank,
  P('c7', 'WORK HISTORY'), blank,
  P('c8', 'Workshops &amp; yards'), table(...job), blank,
  P('c8', 'Licences'), table(row(P('c0', '05/15'), P('c0', 'Harbour licence'))), blank,
  P('c7', 'WORKS'), blank,
  P('c8', 'Articles'), table(...work), blank,
  P('c0', 'Made with care, 2026'),
);

const bare = (html) => html.replace(/ data-(?:long|(?:heading|section|subsection|entry)="[^"]*")/g, '');
const tags = (html, pattern) => [...html.matchAll(/<\w+[^>]*>/g)].map((m) => m[0]).filter((t) => pattern.test(t));
const idOf = (tag) => /data-entry="([^"]+)"/.exec(tag)[1];

test('only attributes are added', () => {
  const source = page();
  const { html } = markSections(source);
  assert.notEqual(html, source);
  assert.equal(bare(html), source);
});

test('headings carry the names of the sections and their parts', () => {
  const { html, sections, subsections } = markSections(page());
  assert.deepEqual([sections, subsections], [3, 3]);
  assert.deepEqual(tags(html, /data-heading/).map((t) => t.slice('<p class="c1" '.length, -1)), [
    'data-heading="section" data-section="training"',
    'data-heading="section" data-section="work-history"',
    'data-heading="subsection" data-section="work-history" data-subsection="workshops-and-yards"',
    'data-heading="subsection" data-section="work-history" data-subsection="licences"',
    'data-heading="section" data-section="works"',
    'data-heading="subsection" data-section="works" data-subsection="articles"',
  ]);
});

test('an entry is whole: a row that continues it has the same ID', () => {
  const { html, entries } = markSections(page());
  assert.equal(entries, 5);
  const rows = tags(html, /data-entry.*data-section="work-history"/);
  assert.equal(rows.length, 4);
  assert.equal(idOf(rows[0]), idOf(rows[1]));
  assert.equal(new Set(rows.map(idOf)).size, 3);
});

test('what is not clear stays unmarked', () => {
  const { html, unclear } = markSections(page());
  assert.deepEqual(unclear, ['training']);            // two schools side by side in one row
  assert.equal(tags(html, /data-entry.*data-section="training"/).length, 0);
  assert.doesNotMatch(html, /<p[^>]*data-[^>]*><span class="c0">Made with care/);
  assert.doesNotMatch(html.slice(0, html.indexOf('TRAINING')), /data-(entry|heading="sub)/);
  const broken = doc('<p><span>WORK</p></span>');
  assert.equal(markSections(broken).html, broken);
});

test('adding an entry leaves the marks of the others as they were', () => {
  const ids = (html) => tags(html, /data-entry/).map(idOf);
  const before = ids(markSections(page()).html);
  const after = ids(markSections(page([row(item(1, 'New')), row(item(2, 'Box kites in light wind. example.com/a-very-long-address/with-no-spaces/at-all')), row(item(3, 'On bamboo'))],
    [row(P('c0', '01/26-now'), P('c0', 'New post')), ...jobs])).html);
  assert.equal(after.length, before.length + 2);
  assert.ok(before.every((id) => after.includes(id)));
});

test('only what holds a long web address may break anywhere, not a line of words or an e-mail address', () => {
  const { html } = markSections(page());
  assert.equal(tags(html, /data-long/).length, 1);
  assert.match(html, /<span class="c0" data-long>Box kites/);
  const cut = markSections(doc(P('c0', 'See example.com/half</span><span class="c7">-of-a-long-address')));
  assert.equal(tags(cut.html, /data-long/).length, 2);
});

test('heading tags, lists and lines under a bold line work too', () => {
  const { html, sections, subsections, entries } = markSections(doc('<h1>Maren</h1>',
    '<h2>Work</h2>', P('c7', 'Kite engineer'), P('c0', 'Saltmere'), P('c0', 'Sails'), blank, P('c7', 'Rigger'), P('c0', 'Orrin'),
    '<h2>Talks</h2>', '<h3>Abroad</h3>', '<ul><li>Wind</li><li>Rope</li></ul>', '<h2>Notes</h2>', P('c0', 'Plain words.')));
  assert.deepEqual([sections, subsections, entries], [3, 1, 4]);
  const lines = tags(html, /data-entry.*data-section="work"/).map(idOf);
  assert.deepEqual(lines.map((x) => lines.indexOf(x)), [0, 0, 0, 3, 3]);
});

test('the outline in a prompt gives the names and how many entries each has', () => {
  process.env.OPENROUTER_SEAL = 'a secret';
  const { outlineOf } = createRequire(import.meta.url)('../functions/wikiware/server.js')._test;
  const outline = outlineOf(markSections(page()).html);
  assert.match(outline, /WORK HISTORY \(.*section data-section="work-history"\)/);
  assert.match(outline, /Workshops & yards \(.*data-subsection="workshops-and-yards", entries with data-entry: 2\)/);
  assert.doesNotMatch(outlineOf(page()), /data-/);
});
