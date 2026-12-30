/**
 * build.mjs — makes the site's pages from the engine and the settings.
 *
 *   pages/*.html              filled in from the settings: the core, the box, the frames, the shared version
 *   story.json                how the site came to be, from the passages in the settings' story.file (story.js), if there are any
 *   library/index.json        the list of documents behind the page, from the front matter of library/docs/NNN.md
 *   source/<path>.txt         the code the site runs on, as text, and source/index.json, the list of it
 *
 * All of it goes to the folder the settings call code.out. Wikiware's idea is that using a page and writing it are
 * one act: to load the site is to hold a copy of its source. So every model asked through the box is shown the list
 * of code and can open any file on it. Only the files the settings name are published, and the build stops on
 * anything that looks like a key.
 *
 *   node build.mjs            for the settings that settings.js finds (WIKIWARE_SETTINGS names others)
 *
 * In a page, {{a.b}} is a setting as text, {{json a.b}} the same as code, {{#if a.b}}...{{/if}} a part that is left out when
 * the setting is empty, and {{#each a.b}}...{{.}}...{{/each}} a part for each item of a list.
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const settings = createRequire(import.meta.url)('./settings.js');
const { readStory } = createRequire(import.meta.url)('./story.js');
const { EEA_ZONE } = createRequire(import.meta.url)('./free.js');
const { site, words, marks, copilot, code } = settings;
// A gateway marked `here` is asked by the server only: the pages learn that free AI exists and nothing about where.
const byServer = Boolean(settings.gateway && settings.gateway.here);
const gateway = byServer ? null : settings.gateway;
const out = join(code.root, code.out);
const sha = (x) => createHash('sha256').update(x).digest('hex');
mkdirSync(out, { recursive: true });

/* ── How the site came to be ── */
// The parts of the box and the core that every site has. A site adds the parts of its own page, in story.parts.
const PARTS = {
  // The one question mark at first: it shows and hides the others.
  'prompt-box': { in: 'box', at: '#spot', side: 'after', name: 'the prompt box', control: true },
  'example-chips': { in: 'box', at: '#chips', side: 'after', name: 'the suggestions' },
  'account-window': { in: 'box', at: '#account', side: 'after', name: 'the choice of AI' },
  cost: { in: 'box', at: '#account', side: 'after', name: 'the choice of AI' },
  changes: { in: 'box', at: '.fineprint', side: 'after', name: 'visitors\u2019 changes' },
  privacy: { in: 'box', at: '.fineprint', side: 'after', name: 'visitors\u2019 changes' },
  'conversation-panel': { in: 'box', at: '#talkTitle', side: 'after', name: 'the conversation' },
  // Nothing on the page to sit beside.
  library: { name: 'the documents behind the page' },
  'link-checker': { name: 'the link checker' },
  'page-build': { name: 'the making of the page' },
  pdf: { name: 'the printable version' },
};
const told = settings.story && existsSync(join(code.root, settings.story.file)) ? readFileSync(join(code.root, settings.story.file), 'utf8') : null;
if (told) {
  const { story, warnings } = readStory(told, { ...PARTS, ...settings.story.parts }, code.files.map(([path]) => path), settings.story.note);
  writeFileSync(join(out, 'story.json'), JSON.stringify(story) + '\n');
  warnings.forEach((w) => console.warn(`story: ${w}`));
  console.log(`story.json: ${story.passages.length} passages, ${story.places.length} places`);
} else rmSync(join(out, 'story.json'), { force: true });
// The passages are read like the comments in the code, so a model can open them too.
const published = told ? [...code.files, [`${code.out}/story.json`, 'how this site came to be, in plain prose and in order: what the question marks on the page open']] : code.files;

/* ── The pages ── */
const view = {
  ...settings,
  gateway,
  harness: settings.harness ? { origin: new URL(settings.harness.address).origin } : null,
  pictures: [site.address, ...site.images].join(' '),
  // What the core is told of the site: nothing here is private, since every visitor's browser gets it.
  client: {
    label: site.label, server: site.server || '', images: site.images, work: marks.work, page: words.page,
    gateway: gateway ? { name: gateway.name, title: gateway.title, icon: gateway.icon, lead: gateway.lead || '', web: gateway.web, app: marks.app, plansApp: marks.plansApp, eea: EEA_ZONE.source } : null,
    free: Boolean(gateway) || byServer,
    // The gateway's window for a visitor's own subscriptions. Only a site entered at that gateway can use it, so only a site that names it offers it.
    ownPlans: (byServer && settings.gateway.window) || '',
    story: Boolean(told),
    harness: settings.harness ? { ...settings.harness, tickets: Boolean(settings.harness.tickets) } : undefined,
    // Listed in the sign-in window; until its OAuth app is registered (clientId), as not ready yet.
    copilot: copilot ? { clientId: copilot.clientId || '' } : null,
  },
};
const at = (path, from) => path.split('.').reduce((v, k) => (v === null || v === undefined ? undefined : v[k]), from);
const html = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const json = (x) => JSON.stringify(x === undefined ? null : x).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');

function fill(text, name) {
  const done = text
    .replace(/^\{\{#if ([\w.]+)\}\}\n([\s\S]*?)^\{\{\/if\}\}\n/gm, (_, key, part) => (at(key, view) ? part : ''))
    .replace(/\{\{#if ([\w.]+)\}\}([^\n]*?)\{\{\/if\}\}/g, (_, key, part) => (at(key, view) ? part : ''))
    .replace(/^\{\{#each ([\w.]+)\}\}\n([\s\S]*?)^\{\{\/each\}\}\n/gm, (_, key, part) => (at(key, view) || []).map((x) => part.replaceAll('{{.}}', () => html(x))).join(''))
    .replace(/\{\{json ([\w.]+)\}\}/g, (_, key) => json(at(key, view)))
    .replace(/\{\{([\w.]+)\}\}/g, (_, key) => {
      const value = at(key, view);
      if (value === undefined || value === null) throw new Error(`${name} needs the setting ${key}`);
      return html(value);
    });
  if (/\{\{[#/\w]/.test(done)) throw new Error(`${name} still holds ${/\{\{[^\n]{0,40}/.exec(done)[0]}`);
  return done;
}

const pages = readdirSync(join(here, 'pages'));
for (const file of pages) {
  if (file === 'shared.html' && !settings.shares) { rmSync(join(out, file), { force: true }); continue; }
  if (file.endsWith('.html')) writeFileSync(join(out, file), fill(readFileSync(join(here, 'pages', file), 'utf8'), file));
  else copyFileSync(join(here, 'pages', file), join(out, file));
}
// A site whose page is one file has it copied; one that puts its page together does that itself, before this.
if (code.page) copyFileSync(join(code.root, code.page), join(out, 'site.html'));
console.log(`${code.out}: ${pages.length} files from the engine${gateway ? '' : byServer ? ', free AI asked by the server' : ', no gateway'}${settings.shares ? '' : ', no private links'}`);

/* ── The library: one document for each link of the page ── */
const library = join(out, 'library');
const docsDir = join(library, 'docs');
const docs = (existsSync(docsDir) ? readdirSync(docsDir) : []).filter((f) => /^\d{3}\.md$/.test(f)).sort().map((file) => {
  const raw = readFileSync(join(docsDir, file), 'utf8');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n\n?/);
  if (!m) throw new Error(`library/docs/${file} has no front matter`);
  const meta = {};
  for (const line of m[1].split('\n')) {
    const cut = line.indexOf(': ');
    meta[line.slice(0, cut)] = JSON.parse(line.slice(cut + 2));
  }
  for (const key of ['id', 'title', 'kind', 'digest', 'terms']) {
    if (typeof meta[key] !== 'string' || !meta[key]) throw new Error(`library/docs/${file} lacks ${key}`);
  }
  if (meta.id + '.md' !== file) throw new Error(`library/docs/${file} says it is ${meta.id}`);
  const row = code.row ? { [code.row]: meta[code.row] || '' } : {};
  return { id: meta.id, title: meta.title, kind: meta.kind, ...row, digest: meta.digest, terms: meta.terms,
    path: `docs/${file}`, chars: raw.length - m[0].length, sha256: sha(raw) };
});
mkdirSync(library, { recursive: true });
const libraryHash = sha(docs.map((d) => d.id + d.sha256).join('\n')).slice(0, 16);
writeFileSync(join(library, 'index.json'), JSON.stringify({ hash: libraryHash, docs }, null, 1) + '\n');
console.log(`library/index.json: ${docs.length} documents, ${docs.reduce((n, d) => n + d.chars, 0)} chars, hash ${libraryHash}`);

/* ── The source ── */
const source = join(out, 'source');
const PART = 23_000;
const SECRET = /AIza[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9_-]{20,}|bw_[A-Za-z0-9]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{30,}|ya29\.[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|xox[abpr]-[A-Za-z0-9-]{10,}|"private_key"\s*:/;
// The gateway's public web configuration: every visitor's browser already gets it with chat.html.
const open = gateway && gateway.web && gateway.web.apiKey;

/** Cuts a file into parts of whole lines, at a blank line or a heading comment where one is near. */
function partsOf(text) {
  const lines = text.split('\n');
  const parts = [];
  let from = 0, size = 0, calm = -1;
  for (let i = 0; i < lines.length; i++) {
    size += lines[i].length + 1;
    if (!lines[i].trim() && size > PART * 0.6) calm = i;
    if (size > PART && i > from) {
      const end = calm > from ? calm : i - 1;
      parts.push([from + 1, end + 1]);
      from = end + 1; calm = -1;
      size = lines.slice(from, i + 1).reduce((n, l) => n + l.length + 1, 0);
    }
  }
  if (from < lines.length) parts.push([from + 1, lines.length]);
  return parts.map(([a, b]) => {
    const own = lines.slice(a - 1, b);
    const names = [...own.join('\n').matchAll(/^ {0,6}(?:export |async |default )*(?:function\*? +([A-Za-z_$][\w$]*)|const +([A-Z][A-Z_]{4,}|[A-Za-z_$][\w$]*(?= *= *\(\(\)|(?= *= *(?:async *)?(?:\([^)]*\)|\w+) *=>))))/gm)].map((m) => m[1] || m[2]);
    return { lines: [a, b], names: [...new Set(names)] };
  });
}

rmSync(source, { recursive: true, force: true });
let n = 0;
const files = published.map(([path, what]) => {
  let text = readFileSync(join(code.root, path), 'utf8');
  // This file spells out the patterns it looks for, with no key in it.
  const self = path === (code.engine ? code.engine + '/' : '') + 'build.mjs';
  if (!self && SECRET.test(open ? text.replaceAll(open, '') : text)) throw new Error(`${path} holds something that looks like a key: not published`);
  for (const [find, put] of code.masks || []) if (!self) text = text.replace(find, put);
  if (!self && /\/Users\/(?!me\b)|\/home\/(?!me\b)[a-z]/.test(text)) throw new Error(`${path} still holds a folder on somebody's computer`);
  mkdirSync(dirname(join(source, path)), { recursive: true });
  writeFileSync(join(source, path + '.txt'), text);
  return { path, what, chars: text.length, parts: partsOf(text).map((p) => ({ id: 'src' + String(++n).padStart(2, '0'), ...p })) };
});
const hash = sha(files.map((f) => f.path + readFileSync(join(source, f.path + '.txt'), 'utf8')).join('\n')).slice(0, 16);
// The same files as an agent's folder is filled from: each with its checksum.
const listed = files.map((f) => ({ path: f.path + '.txt', sha256: sha(readFileSync(join(source, f.path + '.txt'))), chars: f.chars }));
mkdirSync(source, { recursive: true });
writeFileSync(join(source, 'index.json'), JSON.stringify({ hash, ...(code.name ? { name: code.name } : {}), files, docs: listed }, null, 1) + '\n');
console.log(`source/index.json: ${files.length} files, ${n} parts, ${files.reduce((k, f) => k + f.chars, 0)} chars, hash ${hash}`);
