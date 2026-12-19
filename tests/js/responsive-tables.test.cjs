const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const sass = require('sass');
const { readVoidSource } = require('./helpers/void-source.cjs');

const themeSource = readVoidSource();

class FakeClassList {
    constructor(element) {
        this.element = element;
    }

    values() {
        return this.element.className ? this.element.className.split(/\s+/).filter(Boolean) : [];
    }

    add(name) {
        const names = this.values();
        if (!names.includes(name)) {
            names.push(name);
            this.element.className = names.join(' ');
        }
    }

    contains(name) {
        return this.values().includes(name);
    }

    remove(name) {
        this.element.className = this.values().filter((candidate) => candidate !== name).join(' ');
    }
}

class FakeStyle {
    constructor() {
        this.properties = new Map();
    }

    getPropertyValue(name) {
        return this.properties.get(name) || '';
    }

    removeProperty(name) {
        const previous = this.getPropertyValue(name);
        this.properties.delete(name);
        return previous;
    }

    setProperty(name, value) {
        this.properties.set(name, String(value));
    }
}

class FakeTextNode {
    constructor(ownerDocument, value = '') {
        this.nodeType = 3;
        this.ownerDocument = ownerDocument;
        this.parentNode = null;
        this.textContent = String(value);
    }
}

class FakeElement {
    constructor(tagName, ownerDocument, text = '') {
        this.attributes = new Map();
        this.childNodes = [];
        this.className = '';
        this.classList = new FakeClassList(this);
        this.nodeType = 1;
        this.ownerDocument = ownerDocument;
        this.parentNode = null;
        this.style = new FakeStyle();
        this.tagName = String(tagName || '').toUpperCase();
        if (text !== '') {
            this.appendChild(new FakeTextNode(ownerDocument, text));
        }
    }

    get children() {
        return this.childNodes.filter((node) => node.nodeType === 1);
    }

    get firstChild() {
        return this.childNodes[0] || null;
    }

    get textContent() {
        return this.childNodes.map((child) => child.textContent).join('');
    }

    set textContent(value) {
        this.childNodes.forEach((child) => {
            child.parentNode = null;
        });
        this.childNodes = [];
        if (value !== '') {
            this.appendChild(new FakeTextNode(this.ownerDocument, value));
        }
    }

    appendChild(child) {
        if (child.parentNode) {
            child.parentNode.childNodes = child.parentNode.childNodes.filter((candidate) => candidate !== child);
        }
        child.parentNode = this;
        this.childNodes.push(child);
        return child;
    }

    getAttribute(name) {
        return this.attributes.has(name) ? this.attributes.get(name) : null;
    }

    hasAttribute(name) {
        return this.attributes.has(name);
    }

    insertBefore(child, reference) {
        if (child.parentNode) {
            child.parentNode.childNodes = child.parentNode.childNodes.filter((candidate) => candidate !== child);
        }
        const index = this.childNodes.indexOf(reference);
        child.parentNode = this;
        this.childNodes.splice(index < 0 ? this.childNodes.length : index, 0, child);
        return child;
    }

    removeChild(child) {
        const index = this.childNodes.indexOf(child);
        if (index < 0) {
            throw new Error('Node is not a child');
        }
        this.childNodes.splice(index, 1);
        child.parentNode = null;
        return child;
    }

    matches(selector) {
        if (selector === 'td') {
            return this.tagName === 'TD';
        }
        if (selector === 'tbody tr') {
            return this.tagName === 'TR' && this.parentNode && this.parentNode.tagName === 'TBODY';
        }
        if (selector === 'table') {
            return this.tagName === 'TABLE';
        }
        if (selector === 'img[data-void-image-content]' || selector === 'img') {
            return this.tagName === 'IMG';
        }
        return false;
    }

    querySelector(selector) {
        const selectors = selector.split(',').map((value) => value.trim());
        return this.querySelectorAll(selectors).shift() || null;
    }

    querySelectorAll(selector) {
        const selectors = Array.isArray(selector) ? selector : [selector];
        const matches = [];
        const visit = (node) => {
            node.children.forEach((child) => {
                if (selectors.some((candidate) => child.matches(candidate))) {
                    matches.push(child);
                }
                visit(child);
            });
        };
        visit(this);
        return matches;
    }

    removeAttribute(name) {
        this.attributes.delete(name);
    }

    setAttribute(name, value) {
        this.attributes.set(name, String(value));
    }
}

class FakeDocument {
    createElement(tagName) {
        return new FakeElement(tagName, this);
    }

    createTextNode(text) {
        return new FakeTextNode(this, text);
    }
}

function createCell(document, tagName, text = '') {
    return new FakeElement(tagName, document, text);
}

function createTable(headers, rows, options = {}) {
    const document = new FakeDocument();
    const host = document.createElement('article');
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const tbody = document.createElement('tbody');
    const headerRows = [];
    const primaryHeaderRow = document.createElement('tr');

    primaryHeaderRow.cells = headers.map((header) => createCell(document, 'th', header));
    primaryHeaderRow.cells.forEach((cell) => primaryHeaderRow.appendChild(cell));
    headerRows.push(primaryHeaderRow);
    thead.appendChild(primaryHeaderRow);

    if (options.multipleHeaderRows) {
        const extraHeaderRow = document.createElement('tr');
        extraHeaderRow.cells = headers.map((header) => createCell(document, 'th', header));
        extraHeaderRow.cells.forEach((cell) => extraHeaderRow.appendChild(cell));
        headerRows.push(extraHeaderRow);
        thead.appendChild(extraHeaderRow);
    }

    tbody.rows = rows.map((values) => {
        const row = document.createElement('tr');
        row.cells = values.map((value) => {
            if (value === 'IMAGE') {
                const cell = createCell(document, 'td');
                const image = createCell(document, 'img');
                image.setAttribute('data-void-image-content', '');
                cell.appendChild(image);
                return cell;
            }
            if (value === 'FIGURE_IMAGE') {
                const cell = createCell(document, 'td');
                const figure = createCell(document, 'figure');
                const link = createCell(document, 'a');
                const image = createCell(document, 'img');
                const caption = createCell(document, 'figcaption', '图片说明');
                figure.setAttribute('data-void-image-item', '');
                image.setAttribute('data-void-image-content', '');
                link.appendChild(image);
                figure.appendChild(link);
                figure.appendChild(caption);
                cell.appendChild(figure);
                return cell;
            }
            return createCell(document, 'td', value);
        });
        row.cells.forEach((cell) => row.appendChild(cell));
        tbody.appendChild(row);
        return row;
    });

    thead.rows = headerRows;
    table.tHead = thead;
    table.tBodies = [tbody];
    table.tFoot = options.footer ? document.createElement('tfoot') : null;
    table.appendChild(thead);
    table.appendChild(tbody);
    host.appendChild(table);

    return { document, host, table, thead, tbody };
}

function loadContent() {
    const document = {
        readyState: 'loading',
        addEventListener() {},
        createElement() {},
        querySelectorAll() { return []; }
    };

    const window = {
        clearTimeout() {},
        setInterval() {},
        setTimeout() {}
    };
    window.window = window;

    const context = {
        console: { error() {}, log() {} },
        document,
        window
    };

    vm.runInNewContext(themeSource, context);
    return context.VOID_Content;
}

function createScope(tables) {
    return {
        querySelectorAll(selector) {
            return selector === '.yue table' ? tables : [];
        }
    };
}

test('simple image tables map headers and keep one idempotent wrapper', () => {
    const content = loadContent();
    const fixture = createTable(
        ['图片', '文章', '出处'],
        [['IMAGE', 'Steam Deck 初步上手指南', '休息日 / Homutan #Pixiv']]
    );
    const scope = createScope([fixture.table]);

    content.parseTables(scope);
    content.parseTables(scope);

    const wrapper = fixture.table.parentNode;
    const row = fixture.tbody.rows[0];
    assert.equal(fixture.host.children.length, 1);
    assert.equal(wrapper.classList.contains('void-table-scroll'), true);
    assert.equal(wrapper.classList.contains('void-table-scroll--responsive'), true);
    assert.equal(wrapper.getAttribute('role'), 'region');
    assert.equal(wrapper.getAttribute('tabindex'), '0');
    assert.equal(wrapper.children.length, 1);
    assert.equal(fixture.table.hasAttribute('data-void-table-responsive'), true);
    assert.equal(fixture.thead.rows[0].cells[0].getAttribute('scope'), 'col');
    assert.equal(row.getAttribute('data-void-table-has-media'), '');
    assert.equal(row.cells[0].getAttribute('data-void-table-label'), '图片');
    assert.equal(row.cells[0].getAttribute('data-void-table-media'), '');
    assert.equal(row.cells[1].getAttribute('data-void-table-label'), '文章');
    assert.equal(row.cells[1].getAttribute('data-void-table-primary'), '');
    assert.equal(row.cells[2].getAttribute('data-void-table-label'), '出处');
    assert.equal(row.cells[2].getAttribute('data-void-table-primary'), null);
});

test('text-only tables use the first column as the mobile primary field', () => {
    const content = loadContent();
    const fixture = createTable(
        ['命令', '说明'],
        [['npm test', '运行测试'], ['make build', '生成完整构建']]
    );

    content.parseTables(createScope([fixture.table]));

    fixture.tbody.rows.forEach((row) => {
        assert.equal(row.getAttribute('data-void-table-has-media'), null);
        assert.equal(row.cells[0].getAttribute('data-void-table-primary'), '');
        assert.equal(row.cells[1].getAttribute('data-void-table-primary'), null);
    });
});

test('semantic figures with captions remain pure mobile media cells', () => {
    const content = loadContent();
    const fixture = createTable(
        ['图片', '文章'],
        [['FIGURE_IMAGE', '带说明的图片']]
    );

    content.parseTables(createScope([fixture.table]));

    assert.equal(fixture.tbody.rows[0].getAttribute('data-void-table-has-media'), '');
    assert.equal(fixture.tbody.rows[0].cells[0].getAttribute('data-void-table-media'), '');
    assert.equal(fixture.tbody.rows[0].cells[1].getAttribute('data-void-table-primary'), '');
});

test('complex or ambiguous tables retain the scroll-only fallback', () => {
    const content = loadContent();
    const fixtures = [
        createTable(['分组', '值'], [['A', '1']], { multipleHeaderRows: true }),
        createTable(['', '值'], [['A', '1']]),
        createTable(['图片', '比较图'], [['IMAGE', 'IMAGE']]),
        createTable(['分组', '值'], [['A']]),
        createTable(['分组', '值'], [['A', '1']], { footer: true }),
        createTable(['分组', '值'], [['A', '1']])
    ];
    fixtures[0].thead.rows[0].cells[0].setAttribute('colspan', '2');
    fixtures[5].tbody.rows[0].cells[0].tagName = 'TH';

    content.parseTables(createScope(fixtures.map((fixture) => fixture.table)));

    fixtures.forEach((fixture) => {
        assert.equal(fixture.table.hasAttribute('data-void-table-responsive'), false);
        assert.equal(fixture.table.parentNode.classList.contains('void-table-scroll'), true);
        assert.equal(fixture.table.parentNode.classList.contains('void-table-scroll--responsive'), false);
        fixture.tbody.rows.forEach((row) => {
            row.cells.forEach((cell) => {
                assert.equal(cell.getAttribute('data-void-table-label'), null);
            });
        });
    });
});

test('new PJAX content can be enhanced independently after the first page', () => {
    const content = loadContent();
    const first = createTable(['项目', '状态'], [['首页', '完成']]);
    const next = createTable(['图片', '文章'], [['IMAGE', '下一篇']]);

    content.parseTables(createScope([first.table]));
    content.parseTables(createScope([next.table]));

    assert.equal(first.table.hasAttribute('data-void-table-responsive'), true);
    assert.equal(next.table.hasAttribute('data-void-table-responsive'), true);
    assert.equal(next.tbody.rows[0].cells[0].hasAttribute('data-void-table-media'), true);
    assert.match(themeSource, /initPageContent: function[\s\S]*?VOID_Content\.parseTables\(scope\);/);
    assert.match(themeSource, /init: function \(\) \{[\s\S]*?this\.initPageContent\(\{ isPjax: false \}\);/);
    assert.match(themeSource, /afterPjax: function \(\) \{[\s\S]*?this\.initPageContent\(\{ isPjax: true \}\);/);
});

test('reinitialization clears responsive state when a table becomes complex', () => {
    const content = loadContent();
    const fixture = createTable(['项目', '状态'], [['首页', '完成']]);
    const scope = createScope([fixture.table]);

    content.parseTables(scope);
    fixture.tbody.rows[0].cells[0].setAttribute('rowspan', '2');
    content.parseTables(scope);

    assert.equal(fixture.table.hasAttribute('data-void-table-responsive'), false);
    assert.equal(fixture.table.parentNode.classList.contains('void-table-scroll--responsive'), false);
    assert.equal(fixture.table.style.getPropertyValue('--void-table-label-width'), '');
    assert.equal(fixture.tbody.rows[0].cells[0].getAttribute('data-void-table-label'), null);
    assert.equal(fixture.tbody.rows[0].cells[0].getAttribute('data-void-table-primary'), null);
    assert.equal(fixture.tbody.rows[0].cells[0].children.length, 0);
    assert.equal(fixture.tbody.rows[0].cells[0].textContent, '首页');
});

test('inline elements in cells are wrapped into a single value container idempotently and unwrapped on fallback', () => {
    const content = loadContent();
    const fixture = createTable(
        ['流量类型', '常见举例', '处理方式', '说明'],
        [['隐藏敏感文件探测', '', '', '']]
    );
    const row = fixture.tbody.rows[0];
    const exampleCell = row.cells[1];
    const actionCell = row.cells[2];
    const noteCell = row.cells[3];
    const envCode = fixture.document.createElement('code');
    const gitCode = fixture.document.createElement('code');
    const statusCode = fixture.document.createElement('code');

    envCode.textContent = '/.env';
    gitCode.textContent = '/.git/HEAD';
    statusCode.textContent = '403';

    exampleCell.appendChild(envCode);
    exampleCell.appendChild(fixture.document.createTextNode('、'));
    exampleCell.appendChild(gitCode);

    actionCell.appendChild(fixture.document.createTextNode('路径拒绝（'));
    actionCell.appendChild(statusCode);
    actionCell.appendChild(fixture.document.createTextNode('）'));

    noteCell.textContent = '按路径拒绝所有点开头文件';

    const scope = createScope([fixture.table]);
    content.parseTables(scope);
    content.parseTables(scope);

    assert.equal(fixture.table.style.getPropertyValue('--void-table-label-width'), '4em');
    assert.equal(exampleCell.childNodes.length, 1);
    assert.equal(exampleCell.firstChild.className, 'void-table-cell-value');
    assert.equal(exampleCell.firstChild.childNodes.length, 3);
    assert.equal(exampleCell.firstChild.childNodes[0], envCode);
    assert.equal(exampleCell.firstChild.childNodes[2], gitCode);
    assert.equal(actionCell.childNodes.length, 1);
    assert.equal(actionCell.firstChild.className, 'void-table-cell-value');
    assert.equal(actionCell.textContent, '路径拒绝（403）');

    exampleCell.setAttribute('colspan', '2');
    content.parseTables(scope);

    assert.equal(fixture.table.hasAttribute('data-void-table-responsive'), false);
    assert.equal(fixture.table.style.getPropertyValue('--void-table-label-width'), '');
    assert.equal(exampleCell.childNodes.length, 3);
    assert.equal(exampleCell.childNodes[0], envCode);
    assert.equal(exampleCell.childNodes[2], gitCode);
    assert.equal(actionCell.childNodes.length, 3);
    assert.equal(actionCell.textContent, '路径拒绝（403）');
});

test('label column width clamps short, ASCII, and overly long secondary headers', () => {
    const content = loadContent();
    const shortTable = createTable(['命令', '说明'], [['npm test', '运行测试']]);
    const asciiTable = createTable(['Key', 'Description'], [['mode', 'Responsive table']]);
    const longTable = createTable(['项目', '启用前后的平均响应时间对比说明'], [['首页', '12ms']]);

    content.parseTables(createScope([shortTable.table, asciiTable.table, longTable.table]));

    assert.equal(shortTable.table.style.getPropertyValue('--void-table-label-width'), '2.5em');
    assert.equal(asciiTable.table.style.getPropertyValue('--void-table-label-width'), '6.6em');
    assert.equal(longTable.table.style.getPropertyValue('--void-table-label-width'), '7.5em');
});

test('fresh tables skip clearResponsiveTableState until previously enhanced', () => {
    const content = loadContent();
    const fixture = createTable(['项目', '状态'], [['首页', '完成']]);
    const scope = createScope([fixture.table]);
    let clearCalls = 0;
    const origClear = content.clearResponsiveTableState.bind(content);
    content.clearResponsiveTableState = (...args) => {
        clearCalls += 1;
        return origClear(...args);
    };

    content.parseTables(scope);
    assert.equal(clearCalls, 0);

    content.parseTables(scope);
    assert.equal(clearCalls, 1);
});

test('compiled table styles preserve labels, value wrappers, thumbnails, and natural desktop wrapping', () => {
    const css = sass.compile(path.resolve(__dirname, '../../assets/parts/_yue.scss')).css;

    assert.match(css, /\.yue \.void-table-scroll/);
    assert.doesNotMatch(css, /\.yue \.void-table-scroll\s*>\s*table\s*\{[^}]*min-width:\s*max-content/);
    assert.match(css, /table\[data-void-table-responsive\]/);
    assert.match(css, /\.void-table-cell-value/);
    assert.match(css, /--void-table-label-width/);
    assert.match(css, /content: attr\(data-void-table-label\)/);
    assert.match(css, /width: 144px !important/);
    assert.match(css, /width: 92px !important/);
    assert.match(css, /height: 90px/);
    assert.match(css, /height: 69px/);
    assert.match(css, /word-break: normal/);
    assert.match(css, /@media screen and \(max-width: 767px\)/);
});
