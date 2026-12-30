/**
 * front.mjs: makes the page at "/" for people and for whoever runs no code (search engines, AI agents, link previews).
 *
 * chat.html, the core, shows the CV in frames that only code can fill, so to them the site was an empty page. The page at "/" is that
 * same core with two things more: what the page is, in its head, and the CV itself as plain HTML, which a browser shows only while it runs no
 * code. chat.html stays as it is, since visitors' models read it as part of the source and sign-ins come back to it.
 *
 *   node frontend/front.mjs <folder that is served>       after the rest of the build
 *
 * It takes the name and the first line from the CV's own title, so there is nothing to fill in. Also writes robots.txt and sitemap.xml.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const safe = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

const ICON = `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="2" width="12" height="16" rx="2" fill="#1155cc"/><path d="M5 5h6M5 8h6M5 11h4" stroke="#fff" stroke-width="1.4"/></svg>')}" />`;

/** The CV without its looks: elements, words and links only. */
export function words(site) {
  return site.replace(/^[^]*?<body\b[^>]*>/i, '').replace(/<\/body>[^]*$/i, '')
    .replace(/<!--[^]*?-->/g, '').replace(/<(script|style|template|svg|button|nav)\b[^]*?<\/\1>/gi, '')
    .replace(/<([a-z][a-z0-9]*)\b([^>]*)>/gi, (_, tag, rest) => {
      const keep = (/^a$/i.test(tag) ? ['href'] : /^img$/i.test(tag) ? ['src', 'alt', 'width', 'height'] : ['id']).map((k) => rest.match(new RegExp(`\\s${k}="[^"]*"`, 'i'))?.[0] ?? '').join('');
      return `<${tag}${/\shref="\s*javascript:/i.test(keep) ? '' : keep}>`;
    })
    .replace(/<\/?span>/gi, '').replace(/<(p|div|li|ul|ol|h[1-6]|a)>\s*<\/\1>/gi, '').replace(/\n\s*\n+/g, '\n').trim();
}

export function front(core, site, { address, title, description }) {
  const facts = { '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: `${address}/`, description, inLanguage: 'en' };
  const head = [
    `<title>${safe(title)}</title>`, `<meta name="description" content="${safe(description)}" />`, `<link rel="canonical" href="${address}/" />`,
    ...(/rel="icon"/.test(core) ? [] : [ICON]),
    '<meta property="og:type" content="website" />', `<meta property="og:url" content="${address}/" />`,
    `<meta property="og:title" content="${safe(title)}" />`, `<meta property="og:description" content="${safe(description)}" />`, '<meta name="twitter:card" content="summary" />',
    `<script type="application/ld+json">${JSON.stringify(facts).replace(/</g, '\\u003c')}</script>`,
    '<style>.findable{display:none}@media (scripting:none){.findable{display:block;height:100vh;overflow:auto;max-width:50rem;margin:0 auto;padding:1.5rem;font:1rem/1.5 system-ui,sans-serif;color:#111;background:#fff}.findable~*{display:none!important}}</style>',
  ];
  const text = words(site), top = /<h1\b/i.test(text) ? '' : `<h1>${safe(title)}</h1>`;
  if (!/<title>[^<]*<\/title>/.test(core) || !/<body\b[^>]*>/i.test(core)) throw new Error('chat.html has no title or no body');
  return core.replace(/[ \t]*<title>[^<]*<\/title>/, () => head.map((l) => `  ${l}`).join('\n')).replace(/<body\b[^>]*>/i, (b) => `${b}\n<div class="findable">${top}${text}</div>`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (!out) throw new Error('node frontend/front.mjs <folder that is served>');
  const { site: { address, description }, title } = createRequire(import.meta.url)('../functions/wikiware/settings.js');
  const page = readFileSync(join(out, 'site.html'), 'utf8');
  const first = description || `${title}. Read the CV, open the documents behind it, ask an AI about it, or have the page changed for you.`;
  writeFileSync(join(out, 'index.html'), front(readFileSync(join(out, 'chat.html'), 'utf8'), page, { address: address.replace(/\/$/, ''), title, description: first }));
  writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /v/\n\nSitemap: ${address.replace(/\/$/, '')}/sitemap.xml\n`);
  writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${safe(address.replace(/\/$/, ''))}/</loc></url>\n</urlset>\n`);
  console.log(`index.html: the core with ${plain(words(page)).split(' ').length} words of the CV in it`);
}
