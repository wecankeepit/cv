/**
 * wikiware.settings.js: whose CV this is, and what the prompt box is told about it.
 * Make this file yours. The example in it is a CV of the latest Nobel Peace Prize winner, from public records (sample/google-doc.html).
 * Not written, approved or endorsed by Navi Pillay or the Norwegian Nobel Committee.
 */
const path = require("path");

const SITE = "http://localhost:5182";                       // your site's address once it is online

module.exports = {
    title: "Example CV: Navi Pillay, Nobel Peace Prize 2026",

    site: {
        address: SITE,
        label: "a CV that answers",                         // as OpenRouter shows it to a visitor who signs in there
        published: SITE,                                    // where the server reads the page, the box and the library
        origins: [SITE],                                    // every address the site answers at
        server: "",                                         // the address of the deployed function; empty for /api here
        images: ["https://lh7-rt.googleusercontent.com"],   // where a published Google Doc keeps its pictures
        sources: [SITE + "/source/"],                       // lists of code a model may open, this site's own first
    },

    // What the box may look up outside the site (wikiware/web.js). Wikimedia asks programs that search its pictures to say who they are: put your own address there.
    web: { agent: "wikiware-pictures/1.0 (https://github.com/wecankeepit/cv)" },

    // Marks that go into hashes and seals. Any words will do; changing one later signs visitors out.
    marks: { ip: "cv-ip", work: "cv", pending: "cv-pending", request: "cv", seal: "cv-seal", app: "cv", plansApp: "cv-plans" },

    // To answer visitors with free models, without a sign-in: run a Bloomwinnow of your own (github.com/wecankeepit/bloomwinnow), add this site's
    // address to its functions/src/sites.ts, and set this to { here: true, web: { projectId: "...", apiKey: "..." }, catalog:
    // "https://firestore.googleapis.com/v1/projects/<its project>/databases/(default)/documents/system/catalog?mask.fieldPaths=models" }.
    // The apiKey is the one in its public web settings. "here" means that this site's function asks, not the visitor's browser.
    gateway: null,   // without it, a visitor signs in to OpenRouter
    // To offer visitors their own GitHub Copilot plan too: register an OAuth app at github.com/settings/developers with the callback
    // address <your site>/chat.html, set { clientId: "..." } here, and its client secret as COPILOT_CLIENT_SECRET (firebase functions:secrets:set).
    copilot: null,
    shares: null,    // private links to a version need an owner's sign-in, which this copy does not have
    answer: null,    // no chatbot of the site's own

    // How the page is built, for the outline and the sample of it that go into a prompt.
    page: { root: ".cv-document", outlineFrom: "doc-content", sampleFrom: "WORK HISTORY", sampleIs: "one row of the work history" },

    // How this software came to be, passage by passage (wikiware/story.js), and the parts of this page a passage can be about besides the box's.
    // The note stands above them: the person on this page is not the one who had the software made.
    story: { file: "annotations.json", note: "This is the story of the software behind this page. The human in it is the person who first had it made, not the person this CV is about.",
        parts: { "theme-button": { in: "page", at: "#themeToggle", side: "before", whole: true } } },

    // What the build publishes, and where. A model asked through the box can open any of it.
    code: {
        root: path.join(__dirname, ".."),
        out: "frontend/public",
        engine: "functions/wikiware",
        row: "cv_row",                                      // ties a library document to its row of the CV
        files: [
            ["frontend/public/box.html", "the box, as this site serves it: the prompt box, the conversation, and the row and bubble they fold into; visitors change it as they change the page. Made from functions/wikiware/pages/box.html"],
            ["frontend/public/chat.html", "the core, the fixed part, as this site serves it: sign-in, how a prompt goes to a model and how a change is applied, kept, undone and reset, and what the box may ask for. Made from functions/wikiware/pages/chat.html"],
            ["frontend/public/frame.html", "the frame inside the box that the page is shown in; frame-closed.html is the same without pictures from other sites"],
            ["frontend/site/page.html", "the page around the CV: its styles and theme button; build-site.mjs puts the CV in it to make site.html, the page visitors change"],
            ["functions/update_cv.js", "reads the CV from its Google Doc and cleans it, as a web page and a PDF"],
            ["addon/Code.js", "the CV Tools menu inside the Google Doc: checks the links"],
            ["frontend/build-site.mjs", "puts the CV into its page"],
            ["frontend/mark-sections.mjs", "names the CV's sections and entries with data- attributes, for changes that filter or sort them"],
            ["functions/wikiware/visits.js", "keeps what a visit looked like, without who it was"],
            ["functions/wikiware/pages/visit.js", "records the screen as the visitor has it, in the browser"],
            ["functions/wikiware/pages/harness.js", "hands a wish to a coding harness that works on the public code in the visitor's browser; off unless the settings name one"],
            ["functions/wikiware/pages/carry.js", "takes what such a harness changed over to this site's own page"],
            ["functions/wikiware/pages/check.js", "measures a changed page in a frame nobody sees, before a visitor is offered it"],
            ["functions/wikiware/pages/story.js", "the question marks beside parts of the site, and the panel that shows how each part came to be"],
            ["functions/wikiware/story.js", "makes what the question marks open out of annotations.json, at build time"],
            ["functions/wikiware/server.js", "the server behind the box: writes the prompt you are reading, checks the answer, records the turn"],
            ["functions/wikiware.settings.js", "whose site this is: names, addresses, wording, the instructions that only make sense for this CV, this list"],
            ["functions/wikiware/claims.js", "names claims in new text that the CV does not back"],
            ["functions/wikiware/webpages.js", "opens web pages a visitor names"],
            ["functions/wikiware/web.js", "what lies outside the site, for whichever model answers: a search of the web, a page, pictures"],
            ["functions/wikiware/pictures.js", "finds pictures that anyone may use, for a change that needs some"],
            ["functions/wikiware/accounts.js", "signing in to an AI account of the visitor's own"],
            ["functions/wikiware/account-error.js", "what a visitor is told when their account cannot answer"],
            ["functions/wikiware/openrouter.js", "asking a model on the visitor's own OpenRouter account"],
            ["functions/wikiware/copilot.js", "asking a model on the visitor's own GitHub Copilot plan"],
            ["functions/wikiware/pages/account.js", "the same sign-in in the browser, and the window that lists the accounts"],
            ["functions/wikiware/free.js", "free models: which ones to ask; this site has none"],
            ["functions/wikiware/json.js", "reads the JSON a model writes, mending what models often get wrong"],
            ["functions/wikiware/record.js", "keeps what was asked and answered for the daily improvement, without who it was"],
            ["functions/wikiware/secret.js", "the secret this server seals and hashes with, from its environment"],
            ["functions/wikiware/limits.js", "rate limits, proof of work and checks on messages"],
            ["functions/wikiware/gateway.js", "the server's client for a gateway to AI models; this site has none"],
            ["functions/wikiware/settings.js", "finds the settings of the site"],
            ["functions/wikiware/build.mjs", "fills in the pages from the settings, and builds the library's index and this list"],
            ["functions/wikiware/dev.js", "the local test server, with stand-ins for the models"],
            ["frontend/public/library/README.md", "how the library behind the CV is laid out"],
            ["firebase.json", "hosting: addresses, headers, what is deployed"],
        ],
        masks: [],
    },

    words: {
        owner: "Navi Pillay",
        name: "Navi Pillay",
        first: "Navi Pillay",
        he: "she", his: "her", him: "her",
        whole: "curriculum vitae",
        page: "CV",
        self: "talking example CV (made from public records, not by or for her)", // "You are the ... of Navi Pillay"
        speaker: "The CV",                                  // over its answers in the conversation
        topics: "her offices, judgments, writing or prizes",
        topicsAnd: "her offices, judgments, writing, prizes",
        frame: "Example CV of Navi Pillay",
        hint: `Ask anything, provide feedback, and/or improve ${new URL(SITE).host} immediately by sharing your thoughts.`,
        ps: "", phone: "",                              // a smaller line in the open box that ends with a telephone number, if you want to be called
        suggestions: ["What did she do before 1995?", "Make the section headings dark red", "Add a button that shows only the judgments", "How does this page work?"],
    },

    // Instructions to the models that only make sense for this page.
    instructions: {
        dates: "Read dates carefully: a role with an end date is over.",
        reader: "The reader is trying out this kind of page. The CV is an example about a living person, made from public records and not by her. Be accurate first, then say why the work matters where",
        links: "When you mention a specific paper or project, give its link if the CV has one.",
        kinds: "Name papers and projects by their titles; their links are on the page, so do not write out addresses. A judgment is the work of all its judges, and a talk is not a paper: say which kind each is.",
        markup: "The CV's markup is exported from Google Docs: it has no heading tags, its class names (.c12 and the like) are generated, and nearly all text sits in <span> elements inside <p>, <li> and <td>. The build adds stable names to it: data-heading=\"section\" or \"subsection\" on each heading, data-section and data-subsection with its name, and data-entry on each whole entry, with the data-section and data-subsection it belongs to. Rows or lines that carry the same data-entry value are one entry.",
        selectors: "The page's own rules set colours with !important, including theme rules such as [data-theme='dark'] .cv-document span. For your rule to win it must be !important AND more specific: start every selector with html[data-theme] .cv-document (for example html[data-theme] .cv-document span.c1).",
        structure: "The CV is made of several tables and lists: look through all of them, not only the first. To filter, sort or count entries, select [data-entry][data-section=\"NAME\"], with NAME as the page gives it. A heading is one line and holds no entries: its data-section is a name, not a container, so look for entries in the whole document and never inside the heading. A filter hides and shows elements with data-entry whose data-section is the section asked about, and nothing else: no heading, no table and no other section. The subsections of a section are the kinds its author sorted it into; for another kind, decide for each entry by its own words. A part without these marks was not clear to the build: read it before you change it.",
        truth: "Sitting on a court or commission is not having decided alone what it decided.",
        library: "The CV's rows link to public pages, and the library holds short notes made from them.",
        libraryHolds: "what the judgments decided, what the UN commission was and found, how this example was made",
        libraryNeeds: "what the judgments decided, what the UN commission was and found, or how this example was made",
        libraryRow: "cv_row (the CV row it belongs to), ",
        summaries: "Give the date and the source that a note names.",
        matching: "When the request compares Navi Pillay with that page, go through the whole page to its end, then give your best judgment: name the best matches in the page's own words, say for each which facts in the CV support it, and name the main gap if there is one. Say that the ranking is your reading, not something the CV or the page states.",
        agentPage: "",
        agentFacts: "",
    },
};
