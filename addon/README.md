# CV Tools, a menu inside the Google Doc

Adds a **CV Tools** menu to the Doc the CV is kept in:

- **Check Links** opens every link and colors the broken ones red and the redirects yellow
- **Show no-pdf-rows** colors the table rows that have a link but no PDF
- **Apply Local Scan Highlights** colors a pasted list of broken links, for sites that turn Google's servers away
- **Reset Highlights** clears the colors, including any cell colors of your own

## Install

1. In the Doc, choose **Extensions > Apps Script**.
2. Replace what is in `Code.gs` with `Code.js` from this folder, and save.
3. Reload the Doc. **CV Tools** appears beside **Help** after a few seconds.
4. The first run asks for two permissions: this one document, and opening web addresses.

Clear the colors before you publish: the web page shows them too.
