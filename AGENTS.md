# Where things are

**The page a visitor sees is one file: `frontend/site/page.html`.** Its `<style>` holds the look, light and dark, wide and narrow; its
`<script>`s hold the behavior. Most changes to the page are made there and nowhere else.

A change to the page needs nothing installed, built or tested: the file is read as it is. Colors must stay readable in light and in dark.

**The words of the CV** are in `sample/google-doc.html`, a Google Doc as Google publishes it. The build puts them where `<!--CV-->` stands in
the page. There are no `h1` or `h2` tags in it: every element has a class such as `c1`, whose rule sets its size and color. The build marks
the parts, so styles and scripts of the page can find them:

- `[data-heading="section"]`, `[data-heading="subsection"]`: a heading. The text is in a `span` inside, which has its own size and color.
- `[data-entry="ID"]`: an entry. Where it takes several rows or lines, all of them carry the same ID.
- `data-section="NAME"`, on headings and entries: the section they belong to.

So a color or size set on `.cv-document`, on a heading or on an entry doesn't reach its words: the spans inside have their own. Name the spans, as in
`.cv-document [data-heading="section"] span`, with `!important`. Setting one size for all spans also shrinks the name at the top and the headings, which are larger.

**The prompt box** below the page, and how a visitor's change is made and kept, is `functions/wikiware/`. A change to the page doesn't need it.

- `functions/wikiware.settings.js`: the name, wording and addresses of this site.
- `functions/update_cv.js`: turns the Doc into the CV. `frontend/build-site.mjs`, `frontend/mark-sections.mjs`: put the page together.
- `frontend/public/library/docs/`: the documents that answers come from.
- `addon/`: the link checker inside the Doc.

`npm run setup` installs, `npm run build` makes the site in `frontend/public` (made files, never edited by hand: `cv.html`, `site.html`,
`chat.html`, `box.html`), `npm test` runs the tests.
