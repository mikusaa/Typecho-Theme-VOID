const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const sass = require('sass');

const root = path.resolve(__dirname, '../..');
const css = sass.compile(path.join(root, 'assets/VOID.scss'), {
    style: 'expanded'
}).css;

test('article videos constrain width to container and keep aspect ratio', () => {
    const match = css.match(/\.yue video\s*\{([^}]*)\}/);

    assert.ok(match, 'missing compiled .yue video selector');
    assert.match(match[1], /display: block;/);
    assert.match(match[1], /max-width: 100%;/);
    assert.match(match[1], /height: auto;/);
    assert.match(match[1], /margin: 0 auto;/);
});

test('article audio elements constrain width to container', () => {
    const match = css.match(/\.yue audio\s*\{([^}]*)\}/);

    assert.ok(match, 'missing compiled .yue audio selector');
    assert.match(match[1], /display: block;/);
    assert.match(match[1], /max-width: 100%;/);
});
