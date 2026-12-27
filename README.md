# cv

**Source snapshot**: a point-in-time copy of a working project, with private values removed. The CV in it is an example:
that of Navi Pillay, who won the Nobel Peace Prize in 2026, put together from public records. Not written, approved or endorsed by Navi Pillay or the Norwegian Nobel Committee.

For an introduction: **[wecankeepit.org/cv](https://wecankeepit.org/cv)**

A CV that you keep writing where you already write it, in a Google Doc, and publish as a web page that can answer
questions about itself.

## What it does

- **The Google Doc is the source.** Edit the Doc, run one command, and the page is up to date. Nothing is written twice.
- **Clean output.** Google's banner, redirects and narrow column are removed; tables, links and pictures stay. Light and dark.
- **A PDF of the same text**, with page numbers and the date.
- **A link checker inside the Doc.** A *CV Tools* menu marks dead links red, right where you fix them.
- **A library behind the links.** Keep the text of your papers and projects beside the page, and answers can come from them.
- **A prompt box.** A visitor can ask the CV a question, or change how it looks and works in their own words. A change is kept
  in that visitor's browser only, and one click brings the published page back.

## Try it

You need Node.js 22 or newer.

```
npm run setup
npm run dev
```

Open the address it prints. You see the example CV of Navi Pillay. The AI is a stand-in there: signing in works, the answers
are canned, and nothing is charged.

## Use your own Google Doc

1. In the Doc: **File > Share > Publish to web > Link**. Anyone with that address can read the published version.
2. Copy `functions/.env.example` to `functions/.env` and put the address in `CV_DOC_URL`.
3. Make `functions/wikiware.settings.js` yours: name, wording, and what the models are told about your page.
4. `npm run dev`. After each edit of the Doc, run it again.

For the PDF: `npm install && npx playwright install chromium`, then `npm run pdf`. The word "pdf", linked anywhere in your Doc,
becomes the download. For the link checker, see `addon/README.md`.

## Put it online

It is made for Firebase: Hosting for the page, one function for the prompt box, Firestore for limits and the record.

1. Create a Firebase project on the Blaze plan, with Firestore, and run `firebase use --add`.
2. Put a long random text in `OPENROUTER_SEAL` in `functions/.env`.
3. Put your address in `SITE` in `functions/wikiware.settings.js`, then `npm run build` and `firebase deploy`.
4. Put the function's address in `server` in the same file. Build and deploy once more.

Visitors pay for their own AI use through an OpenRouter sign-in. To let the box answer for free as well, run a
[bloomwinnow](https://github.com/wecankeepit/bloomwinnow) of your own, which asks free models, and name it as `gateway` in `functions/wikiware.settings.js`.

**What the server keeps.** Each prompt with its answer (`wikiwareEvents`; the line under the box says that what is typed is saved), what
each visit looked like (`wikiwareVisits`: the screen as the visitor had it, with what stands in ordinary text fields, scrolls and clicks) and sums for each day (`wikiwareDays`).
Network addresses are not in these records. Prompts and visits carry an end date 90 days on; Firestore deletes them by it once you switch
that on, for each of the two:

    gcloud firestore fields ttls update expireAt --collection-group=wikiwareEvents --enable-ttl --project=YOUR_PROJECT
    gcloud firestore fields ttls update expireAt --collection-group=wikiwareVisits --enable-ttl --project=YOUR_PROJECT

## What is where

- `functions/update_cv.js`: from the Google Doc to the page and the PDF
- `frontend/site/page.html`: the page around the CV
- `frontend/mark-sections.mjs`: gives headings and entries stable names, so that a change can find them
- `frontend/public/library/`: the text behind the links
- `addon/`: the menu inside the Doc
- `functions/wikiware/`: the prompt box, with its own README
- `sample/google-doc.html`: the example CV, as Google publishes a Doc

## License

[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/)

Knowledge lives in relationship, not ownership.
