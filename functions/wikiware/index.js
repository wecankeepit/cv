/** The deployed function, for a project that is this folder and nothing more. A larger one requires server.js itself. */
const admin = require("firebase-admin");

admin.initializeApp();
exports.wikiware = require("./server").wikiware;
