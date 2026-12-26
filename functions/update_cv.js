/**
 * update_cv.js: reads the CV from its Google Doc and makes the web version.
 *
 *   node functions/update_cv.js          frontend/public/cv.html
 *   node functions/update_cv.js --pdf    frontend/public/cv.pdf too (needs `npm install && npx playwright install chromium`)
 *
 * The Google Doc is the only place the CV is edited. Publish it once (File > Share > Publish to web) and put its address
 * in functions/.env as CV_DOC_URL. After that, edit the Doc and run this again. Without an address, the example CV in
 * sample/google-doc.html is used, which has the same markup as a published Doc.
 */
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });

const PUBLIC = path.join(__dirname, '..', 'frontend', 'public');
const SAMPLE = path.join(__dirname, '..', 'sample', 'google-doc.html');

/** The real address behind Google's redirect (google.com/url?q=...), or the address as it is. */
function realAddress(href) {
    try {
        const url = new URL(href);
        if (/(^|\.)google\.com$/.test(url.hostname) && url.pathname === '/url') return url.searchParams.get('q') || href;
    } catch (_) { /* a relative or malformed address stays as it is */ }
    return href;
}

/** A published Google Doc as a clean page. */
function clean(html) {
    const $ = cheerio.load(html);

    // Google's banner, footer and scripts.
    $('#banners, #footer, script').remove();

    // The narrow column Google puts the text in; the page around the CV sets its own width.
    $('#contents').css({ padding: '0', margin: '0' });
    $('.doc-content').css({ padding: '0', margin: '0', 'max-width': 'none' });

    // Google exports every list item on its own and draws the numbers with CSS counters. Written-out numbers
    // run on through the whole CV, so that "item 12" means the same to a reader and to a model.
    let number = 1;
    $('li').each((_, el) => {
        const item = $(el);
        item.prepend(`<span style="position: absolute; left: 0; top: 0; white-space: nowrap;">${number++}.</span>`);
        item.removeAttr('class');
        item.css({ 'list-style-type': 'none', position: 'relative', 'padding-left': '25px', display: 'block', 'margin-bottom': '8px' });
    });
    $('style').each((_, el) => {
        const style = $(el);
        style.html((style.html() || '')
            .replace(/\.lst-[^}]*::?before\s*{[^}]*}/g, '')
            .replace(/counter-(?:reset|increment):[^;}]+;?/g, ''));
    });

    $('a').each((_, el) => {
        const link = $(el);
        const href = realAddress(link.attr('href') || '');
        if (!/^(https?:|mailto:|#|\/)/i.test(href)) { link.removeAttr('href'); return; }
        link.attr('href', href);
        // A link whose whole text is "pdf" becomes the download of this CV.
        if (link.text().trim().toLowerCase() === 'pdf') link.attr('href', '/cv.pdf');
        else if (/^https?:/i.test(href)) link.attr({ target: '_blank', rel: 'noopener noreferrer' });
    });

    return $.html();
}

async function read() {
    const address = (process.env.CV_DOC_URL || '').trim();
    if (!address) {
        console.log('CV_DOC_URL is not set: using the example CV in sample/google-doc.html');
        return fs.readFileSync(SAMPLE, 'utf8');
    }
    if (!/^https:\/\/docs\.google\.com\/document\/.+\/pub(\?|$)/.test(address)) {
        throw new Error('CV_DOC_URL must be the published address of a Google Doc: https://docs.google.com/document/d/e/.../pub');
    }
    const res = await fetch(address);
    if (!res.ok) throw new Error(`Google answered ${res.status}. Is the Doc still published to the web?`);
    const html = await res.text();
    if (!html.includes('doc-content')) throw new Error('That address did not give a published Google Doc');
    return html;
}

async function makePdf(html, file) {
    let chromium;
    try { ({ chromium } = require('playwright')); } catch (_) {
        throw new Error('The PDF needs Playwright: npm install && npx playwright install chromium');
    }
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        await page.setContent(html, { waitUntil: 'networkidle' });
        await page.addStyleTag({ content: 'h1,h2,h3 { break-after: avoid } p,li,tr { break-inside: avoid }' });
        const printed = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        await page.pdf({
            path: file, format: 'Letter', displayHeaderFooter: true, headerTemplate: '<div></div>',
            footerTemplate: `<div style="width:100%;text-align:center;font:9px Arial;color:#777">Printed ${printed} | Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>`,
            margin: { top: '0.6in', bottom: '0.7in', left: '0.6in', right: '0.6in' },
        });
    } finally {
        await browser.close();
    }
}

async function main() {
    const html = clean(await read());
    fs.mkdirSync(PUBLIC, { recursive: true });
    fs.writeFileSync(path.join(PUBLIC, 'cv.html'), html);
    console.log(`frontend/public/cv.html: ${(html.length / 1024).toFixed(1)} KB`);
    if (process.argv.includes('--pdf')) {
        await makePdf(html, path.join(PUBLIC, 'cv.pdf'));
        console.log('frontend/public/cv.pdf: done');
    }
}

module.exports = { clean, realAddress };
if (require.main === module) main().catch((err) => { console.error(err.message); process.exit(1); });
