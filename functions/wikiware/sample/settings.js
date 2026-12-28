/**
 * The sample's settings: an invented person's page. Copy this file to wikiware.settings.js beside the engine's folder
 * (or name yours in WIKIWARE_SETTINGS) and make it yours. The engine itself names nobody.
 */
const path = require("path");

const ADDRESS = "http://localhost:5182";

module.exports = {
    // The title of the browser tab.
    title: "Maren Quillfeather, kite maker",

    site: {
        address: ADDRESS,             // where visitors open the site
        label: "the kite maker's page",   // as OpenRouter shows it to a visitor who signs in there
        published: ADDRESS,           // where the server reads the page, the box and the library
        origins: [ADDRESS],           // every address the site answers at
        server: "",                   // the address of the deployed function; empty for the same address, at /api
        images: [],                   // other sites the published page takes pictures from
        sources: [ADDRESS + "/source/"],   // lists of code a model may open, this site's own first
    },

    // Marks that go into hashes and seals. Any words will do; changing one later signs visitors out.
    marks: { ip: "sample-ip", work: "sample", pending: "sample-pending", request: "sample", seal: "sample-seal", app: "sample", plansApp: "sample-plans" },

    // A gateway to free models. Without one, the box works only for a visitor signed in to OpenRouter.
    // `here: true` in it: this server asks for all visitors, and the pages don't name it.
    // `window` in it, beside `here`: the address of its window for visitors' own subscriptions, once this site is entered there. Without it they aren't offered.
    gateway: null,

    // Private links to a saved version of the page. They need a sign-in for the site's owner, so they are off here.
    shares: null,

    // Optional: async (ai, messages) => text, a chatbot of the site's own.
    answer: null,

    // How the page is built, for the outline and the sample of it that go into a prompt.
    page: { root: ".page", outlineFrom: "class=\"page\"", sampleFrom: "Kites and other work", sampleIs: "one row of the table of work" },

    // A coding harness that works on the public copy of a site's code in the visitor's browser, picked by the gateway:
    // { address: "https://gateway.example/work-on.html", repo: "owner/name", page: "sample/page.html", on: true }. `tickets`, optional: where this server asks for a ticket for the gateway's own free models.
    harness: null,

    // How the site came to be: a list of passages in this file (story.js says how it is written), shown behind small question marks, and the
    // parts of this page they can be about besides the box's. `note` may hold a line to stand above them. Without the file nothing is shown.
    story: { file: "sample/annotations.json", parts: { "theme-button": { in: "page", at: "#theme", side: "before", whole: true } } },

    // What the build publishes, and where, from the folder `root`.
    code: {
        root: path.join(__dirname, ".."),
        out: "sample/site",
        engine: "",
        page: "sample/page.html",     // copied to site.html, the page visitors change
        files: [
            ["sample/site/box.html", "the box, as this site serves it: the prompt box, the conversation, and the row and bubble they fold into; visitors change it as they change the page. Made from pages/box.html"],
            ["sample/site/chat.html", "the core, the fixed part, as this site serves it: sign-in, how a prompt goes to a model and how a change is applied, kept, undone and reset, and what the box may ask for. Made from pages/chat.html"],
            ["sample/site/frame.html", "the frame inside the box that the page is shown in; frame-closed.html is the same without pictures from other sites"],
            ["sample/page.html", "the page itself"],
            ["server.js", "the server behind the box: writes the prompt you are reading, checks the answer, records the turn"],
            ["sample/settings.js", "whose site this is: names, addresses, wording, what is switched on, this list"],
            ["claims.js", "names claims in new text that the page does not back"],
            ["webpages.js", "opens web pages a visitor names"],
            ["web.js", "what lies outside the site, for whichever model answers: a search of the web, a page, pictures"],
            ["pictures.js", "finds pictures that anyone may use, for a change that needs some"],
            ["accounts.js", "signing in to an AI account of the visitor's own"],
            ["account-error.js", "what a visitor is told when their account cannot answer"],
            ["openrouter.js", "asking a model on the visitor's own OpenRouter account"],
            ["copilot.js", "asking a model on the visitor's own GitHub Copilot plan"],
            ["pages/account.js", "the same sign-in in the browser, and the window that lists the accounts"],
            ["pages/story.js", "the question marks beside parts of the site, and the panel that shows how each part came to be"],
            ["pages/harness.js", "hands a wish to a coding harness that works on the public code in the visitor's browser; off here"],
            ["pages/carry.js", "takes what such a harness changed over to the page"],
            ["pages/check.js", "measures a changed page in a frame nobody sees, before a visitor is offered it"],
            ["story.js", "makes what the question marks open out of the list of passages, at build time"],
            ["free.js", "free models: which ones to ask, and asking them from a server"],
            ["json.js", "reads the JSON a model writes, mending what models often get wrong"],
            ["record.js", "keeps what was asked and answered for the daily improvement, without who it was"],
            ["secret.js", "the secret this server seals and hashes with, from its environment"],
            ["limits.js", "rate limits, proof of work and checks on messages"],
            ["gateway.js", "the server's client for a gateway to AI models; this site has none"],
            ["settings.js", "finds the settings of the site"],
            ["build.mjs", "fills in the pages from the settings, and builds the library's index and this list"],
            ["dev.js", "the local test server, with stand-ins for the models"],
        ],
        masks: [],                    // [pattern, replacement] for anything private in those files
    },

    // Words about the person and the page, used in what visitors see and in what models are told.
    words: {
        owner: "Maren Quillfeather",
        name: "Maren Quillfeather",
        first: "Maren",
        he: "she", his: "her", him: "her",
        whole: "portfolio",                                    // "her whole portfolio"
        page: "portfolio",                                     // "the portfolio", "the portfolio page"
        self: "talking portfolio",                             // "You are the ... of Maren Quillfeather"
        speaker: "The page",                                   // over its answers in the conversation
        topics: "her kites, workshops, travels or skills",
        topicsAnd: "her kites, workshops, travels, skills",
        frame: "Portfolio of Maren Quillfeather",
        hint: "Ask this page anything, or change it as \"wikiware\" using your own words",
        suggestions: ["What does Maren make?", "Make the headings dark red", "Add a button that shows only the box kites", "How does this page work?"],
    },

    // Instructions to the models that only make sense for this page.
    instructions: {
        dates: "Read dates carefully: work with an end year is over.",
        reader: "The reader is likely someone who wants a kite or a workshop. Be accurate first, then say why the work matters where",
        links: "When you mention a specific kite or workshop, name it as the page does.",
        kinds: "Name kites and workshops by their titles.",
        markup: "The page is plain HTML: headings are h1 and h2, the work is one table, and the rest is paragraphs and a list.",
        selectors: "The page's own colours are CSS variables on :root and html[data-theme='dark']: --paper, --ink, --soft, --accent and --line. Change those, or start your selectors with html[data-theme] .page so that your rule wins.",
        structure: "The table of work has one row for each piece, with its year, name, kind and a note.",
        truth: "Having flown a kite at a festival is not having run the festival.",
        library: "The page has no library of documents yet.",
        libraryHolds: "how a piece was made, or what a workshop taught",
        libraryNeeds: "how a piece was made, or what a workshop taught",
        libraryRow: "",
        summaries: "",
        matching: "When the request compares Maren with that page, go through the whole page to its end, then give your best judgment: name the best matches in the page's own words, say for each which facts in the portfolio support it, and name the main gap if there is one. Say that the ranking is your reading, not something the portfolio or the page states.",
        agentPage: "",
        agentFacts: "",
    },
};
