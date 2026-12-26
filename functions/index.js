/** The deployed functions. Only the prompt box needs one; the page itself is static. */
const admin = require("firebase-admin");

admin.initializeApp();
exports.wikiware = require("./wikiware/server").wikiware;
