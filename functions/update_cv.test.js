const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { clean, realAddress } = require('./update_cv');

const sample = clean(fs.readFileSync(path.join(__dirname, '..', 'sample', 'google-doc.html'), 'utf8'));

test("Google's own parts are gone, the CV is not", () => {
    assert.doesNotMatch(sample, /<script|id="banners"|id="footer"|google\.com\/url/);
    assert.match(sample, /Navi Pillay/);
});
test('list items are numbered through the whole document', () => {
    const numbers = [...sample.matchAll(/nowrap;">(\d+)\.<\/span>/g)].map((m) => Number(m[1]));
    assert.ok(numbers.length > 3);
    assert.deepEqual(numbers, numbers.map((_, i) => i + 1));
});
test('links are unwrapped, and one that could run a script is dropped', () => {
    assert.equal(realAddress('https://www.google.com/url?q=https://example.com/a%3Fb%3D1&sa=D'), 'https://example.com/a?b=1');
    assert.equal(realAddress('https://example.com/url?q=x'), 'https://example.com/url?q=x');
    assert.doesNotMatch(clean('<a href="javascript:alert(1)">x</a>'), /javascript:/);
});
test('the example says what it is', () => assert.match(sample, /Not written, approved or endorsed by/));
test('the word pdf becomes the download', () => assert.match(sample, /href="\/cv\.pdf"/));
