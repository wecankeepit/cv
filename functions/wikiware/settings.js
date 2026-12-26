/**
 * settings.js — finds the settings of the site this engine runs.
 *
 * The engine names nobody. Whose page it is, its addresses, the words and instructions about it, and what is
 * switched on all come from one file: the one WIKIWARE_SETTINGS names, else wikiware.settings.js beside this
 * folder, else the sample's.
 */
const fs = require("fs");
const path = require("path");

const file = process.env.WIKIWARE_SETTINGS ? path.resolve(process.env.WIKIWARE_SETTINGS)
    : [path.join(__dirname, "..", "wikiware.settings.js"), path.join(__dirname, "sample", "settings.js")].find((f) => fs.existsSync(f));
if (!file) throw new Error("no settings: name a file in WIKIWARE_SETTINGS");

module.exports = require(file);
