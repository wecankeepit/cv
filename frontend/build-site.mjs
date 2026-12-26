/**
 * build-site.mjs — composes public/site.html, the published page.
 *
 *   site/page.html   the page around the CV (styles, theme toggle)
 * + public/cv.html   the CV exported from the Google Doc by functions/update_cv.js
 * = public/site.html the one file that is the site's open surface
 *
 * The shell (public/chat.html) and the wikiware function both read site.html
 * byte for byte, so a visitor's patches mean the same thing on both sides.
 *
 * The rest of the site (the core, the box, the library's index, the published source) is made by
 * functions/wikiware/build.mjs.
 *
 * Usage: node build-site.mjs   (also runs as part of `npm run build`)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { markSections } from './mark-sections.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const MARK = '<!--CV-->';

const page = readFileSync(join(here, 'site', 'page.html'), 'utf8');
const cvDoc = readFileSync(join(here, 'public', 'cv.html'), 'utf8');

if (page.split(MARK).length !== 2) {
  throw new Error(`site/page.html must contain ${MARK} exactly once`);
}

// cv.html is a whole document. Keep its styles and content, drop the document
// wrapper and the head elements that mean nothing inside a page (this is what
// the browser kept when the old page set it as innerHTML).
const bare = cvDoc
  .replace(/<!DOCTYPE[^>]*>/gi, '')
  .replace(/<\/?(html|head|body)(\s[^>]*)?>/gi, '')
  .replace(/<title[^>]*>[\s\S]*?<\/title>/gi, '')
  .replace(/<(meta|link)(\s[^>]*)?>/gi, '')
  .replace(/<script[\s\S]*?<\/script>/gi, '')
  .trim();

// Names for the sections and entries, as attributes only: a visitor's filter then finds whole entries.
const marked = markSections(bare);
const cv = marked.html;

if (cv.includes(MARK)) throw new Error('cv.html contains the CV marker');

const site = page.replace(MARK, () => cv);
writeFileSync(join(here, 'public', 'site.html'), site);

const hash = createHash('sha256').update(site, 'utf8').digest('hex').slice(0, 16);
console.log(`site.html: ${site.length} chars, base ${hash}`);
console.log(`marked: ${marked.sections} sections, ${marked.subsections} subsections, ${marked.entries} entries${marked.unclear.length ? `; entries left unmarked in: ${marked.unclear.join(', ')}` : ''}`);
