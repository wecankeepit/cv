# wikiware

A web page with a prompt box around it. A visitor asks the page a question, or tells it how to change, and an AI model
writes the change. The change is a small patch to that visitor's own copy, kept in their browser. Nobody else sees it,
and "Reset to published" always brings the page back.

The box can be changed too. Only a small core is fixed: signing in, sending, saving, undo and reset.

## Try it

```
npm install
npm run sample
```

Then open the address it prints. The sample is an invented person's page. OpenRouter is a stand-in there: signing in
works, answers are canned, and nothing is charged.

## What is where

- `pages/`: the core (`chat.html`), the box (`box.html`) and the frames, with places for the settings
- `server.js`: writes the prompt, checks the answer against the page, keeps a record of the turn
- `accounts.js`: the visitor's sign-in to an AI account of their own; `openrouter.js` and `copilot.js` ask a model on it; `pages/account.js` is its half in the browser
- `free.js`, `json.js`, `record.js`, `secret.js`: which free models to ask, reading what a model writes, the record of a turn, the server's secret
- `web.js`, `webpages.js`, `pictures.js`, `claims.js`, `limits.js`: what a model may look up outside the site (a search of the web without a key, a public page, pictures anyone may use from Wikimedia Commons), claims nothing backs, limits
- `gateway.js`: for a site with a gateway to free models. The sample has none.
- `pages/harness.js`, `pages/carry.js`: a coding harness on the public copy of the site's code, in the visitor's browser, and its changes taken over to the page
- `story.js`, `pages/story.js`: how the site came to be, from a list of passages, behind small question marks
- `build.mjs`: makes the site's pages from the engine and the settings
- `sample/`: the sample page and its settings

## Make it yours

1. Copy `sample/settings.js` to a file of your own and `sample/page.html` to your page. Every setting is explained there.
2. Name your settings in `WIKIWARE_SETTINGS`, and run `node build.mjs`.
3. Serve the folder it makes, with the function in `index.js` behind `/or/**` and `/api`. The function needs Firestore,
   for the limits and the record, and a long random secret in `OPENROUTER_SEAL`.
4. Send `/frame.html` and `/frame-closed.html` with the header
   `Content-Security-Policy: sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox`.

Without a gateway, the box works only for visitors signed in to OpenRouter, at their own cost.
