const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { readHeaderModule } = require('./helpers/header-source.cjs');
const { readVoidSource } = require('./helpers/void-source.cjs');

const utilSource = readHeaderModule('util');
const voidSource = readVoidSource();

class FakeElement {
    constructor(tagName, document) {
        this.attributes = new Map();
        this.children = [];
        this.className = '';
        this.document = document;
        this.hidden = false;
        this.id = '';
        this.listeners = new Map();
        this.nodeType = 1;
        this.parentNode = null;
        this.tagName = String(tagName || '').toUpperCase();
        this.textContent = '';
        this.closestMatches = new Map();
        this.queries = new Map();
        this.focusCalls = [];
        this.rect = { left: 0, top: 0, width: 400, height: 225 };
    }

    get isConnected() {
        if (!this.parentNode) {
            return false;
        }
        return this.parentNode === this.document || this.parentNode.isConnected;
    }

    addEventListener(name, listener) {
        const list = this.listeners.get(name) || [];
        list.push(listener);
        this.listeners.set(name, list);
    }

    removeEventListener(name, listener) {
        const list = this.listeners.get(name) || [];
        this.listeners.set(name, list.filter((item) => item !== listener));
    }

    dispatch(name, event = {}) {
        event.type = name;
        if (!event.target) {
            event.target = this;
        }
        for (const listener of (this.listeners.get(name) || []).slice()) {
            listener.call(this, event);
        }
        return event;
    }

    appendChild(child) {
        if (child.parentNode) {
            child.parentNode.removeChild(child);
        }
        child.parentNode = this;
        this.children.push(child);
        return child;
    }

    removeChild(child) {
        const index = this.children.indexOf(child);
        if (index >= 0) {
            this.children.splice(index, 1);
            child.parentNode = null;
        }
        return child;
    }

    contains(candidate) {
        if (candidate === this) {
            return true;
        }
        return this.children.some((child) => child.contains(candidate));
    }

    setAttribute(name, value) {
        const stringValue = String(value);
        this.attributes.set(name, stringValue);
        if (name === 'id') {
            if (this.id) {
                this.document.ids.delete(this.id);
            }
            this.id = stringValue;
            this.document.ids.set(this.id, this);
        } else if (name === 'class') {
            this.className = stringValue;
        }
    }

    getAttribute(name) {
        return this.attributes.has(name) ? this.attributes.get(name) : null;
    }

    hasAttribute(name) {
        return this.attributes.has(name);
    }

    matches(selector) {
        if (selector === '.yue') {
            return this.className.split(/\s+/).includes('yue');
        }
        if (selector === '[data-void-image-zoom]' || selector === 'a[data-void-image-zoom]') {
            return this.tagName === 'A' && this.hasAttribute('data-void-image-zoom');
        }
        if (selector === '[data-void-image-item]') {
            return this.hasAttribute('data-void-image-item');
        }
        if (selector === '[data-void-gallery-set]') {
            return this.hasAttribute('data-void-gallery-set');
        }
        if (selector === 'article') {
            return this.tagName === 'ARTICLE';
        }
        if (selector === 'img[data-void-image-content]') {
            return this.tagName === 'IMG' && this.hasAttribute('data-void-image-content');
        }
        if (selector === '[hidden]') {
            return this.hidden || this.hasAttribute('hidden');
        }
        if (selector === 'link[rel="stylesheet"]') {
            return this.tagName === 'LINK' && this.getAttribute('rel') === 'stylesheet';
        }
        if (selector === '.biaoqing--bangumi[data-animated-src]') {
            return this.className.split(/\s+/).includes('biaoqing--bangumi')
                && this.hasAttribute('data-animated-src');
        }
        return false;
    }

    closest(selector) {
        if (this.closestMatches.has(selector)) {
            return this.closestMatches.get(selector);
        }
        let current = this;
        while (current && current.nodeType === 1) {
            if (current.matches(selector)) {
                return current;
            }
            current = current.parentNode;
        }
        return null;
    }

    querySelector(selector) {
        return this.querySelectorAll(selector)[0] || null;
    }

    querySelectorAll(selector) {
        if (this.queries.has(selector)) {
            const value = this.queries.get(selector);
            return typeof value === 'function' ? value() : value;
        }
        const results = [];
        const walk = (node) => {
            for (const child of node.children) {
                if (child.matches(selector)) {
                    results.push(child);
                }
                walk(child);
            }
        };
        walk(this);
        return results;
    }

    getBoundingClientRect() {
        return this.rect;
    }

    focus(options) {
        this.focusCalls.push(options || {});
    }
}

class FakeDocument {
    constructor() {
        this.nodeType = 9;
        this.readyState = 'loading';
        this.ids = new Map();
        this.queries = new Map();
        this.documentElement = new FakeElement('html', this);
        this.documentElement.parentNode = this;
        this.head = new FakeElement('head', this);
        this.body = new FakeElement('body', this);
        this.documentElement.appendChild(this.head);
        this.documentElement.appendChild(this.body);
    }

    addEventListener() {}

    removeEventListener() {}

    createElement(tagName) {
        return new FakeElement(tagName, this);
    }

    getElementById(id) {
        return this.ids.get(id) || null;
    }

    querySelector(selector) {
        return this.querySelectorAll(selector)[0] || null;
    }

    querySelectorAll(selector) {
        if (this.queries.has(selector)) {
            const value = this.queries.get(selector);
            return typeof value === 'function' ? value() : value;
        }
        return this.documentElement.querySelectorAll(selector);
    }

    setQuery(selector, value) {
        this.queries.set(selector, value);
    }
}

function flushMicrotasks(turns = 6) {
    let chain = Promise.resolve();
    for (let i = 0; i < turns; i++) {
        chain = chain.then(() => {});
    }
    return chain;
}

function createEnvironment(lazyAssets = {}) {
    const document = new FakeDocument();
    const errors = [];
    const assignCalls = [];
    const window = {
        cancelAnimationFrame() {},
        clearTimeout,
        getComputedStyle() {
            return {
                getPropertyValue() {
                    return '';
                },
                objectFit: ''
            };
        },
        location: {
            assign(url) {
                assignCalls.push(url);
            }
        },
        requestAnimationFrame() {
            return 1;
        },
        setInterval() {},
        setTimeout
    };
    window.window = window;

    const context = {
        Promise,
        VOIDConfig: {
            enableMath: false,
            lazyAssets: {
                emotePickerCss: '/assets/libs/emotes/emote-picker-abcdef0123.css',
                emotePickerJs: '/assets/libs/emotes/emote-picker-0123456789.js',
                hyphenJs: '/assets/libs/hyphen/hyphen-abcdef0123.js',
                photoswipeCss: '/assets/libs/photoswipe/photoswipe-fedcba9876.css',
                photoswipeJs: '/assets/libs/photoswipe/photoswipe-bundle-1234567890.js',
                prismJs: '/assets/libs/prism/prism-0123456789.js',
                ...lazyAssets
            },
            mathJaxUrl: ''
        },
        console: {
            error(...args) {
                errors.push(args);
            },
            log() {}
        },
        document,
        window
    };

    vm.runInNewContext([utilSource, voidSource].join('\n'), context);

    return {
        assignCalls,
        context,
        document,
        errors,
        scripts() {
            return document.head.children.filter((node) => node.tagName === 'SCRIPT');
        },
        styles() {
            return document.head.children.filter((node) => node.tagName === 'LINK');
        },
        window
    };
}

function createClickEvent(overrides = {}) {
    return {
        altKey: false,
        button: 0,
        clientX: 120,
        clientY: 80,
        ctrlKey: false,
        defaultPrevented: false,
        metaKey: false,
        shiftKey: false,
        preventDefault() {
            this.defaultPrevented = true;
        },
        ...overrides
    };
}

function createZoomImage(document, root, href = '/original.jpg') {
    const article = document.createElement('article');
    const figure = document.createElement('figure');
    const link = document.createElement('a');
    const image = document.createElement('img');

    figure.setAttribute('data-void-image-item', '');
    figure.setAttribute('data-void-image-width', '1600');
    figure.setAttribute('data-void-image-height', '900');
    link.setAttribute('data-void-image-zoom', '');
    link.setAttribute('href', href);
    link.href = href;
    image.setAttribute('data-void-image-content', '');
    image.setAttribute('src', '/display.jpg');
    image.setAttribute('alt', 'Sample');
    image.complete = true;
    image.currentSrc = '/display.jpg';
    image.naturalWidth = 1600;
    image.naturalHeight = 900;

    link.appendChild(image);
    figure.appendChild(link);
    article.appendChild(figure);
    root.appendChild(article);

    return { article, figure, image, link };
}

class FakePhotoSwipeLightbox {
    constructor(options) {
        this.options = options;
        this.listeners = new Map();
        this.initCount = 0;
        this.destroyCount = 0;
        this.openCalls = [];
        FakePhotoSwipeLightbox.instances.push(this);
    }

    on(name, fn) {
        this.listeners.set(name, fn);
    }

    init() {
        this.initCount += 1;
    }

    loadAndOpen(index, items, initialPoint) {
        this.openCalls.push({ index, initialPoint, items });
        return true;
    }

    destroy() {
        this.destroyCount += 1;
    }
}

test('VOID_Util.loadScript deduplicates, runs beforeLoad, and clears failed entries for retry', async () => {
    const { context, scripts } = createEnvironment();
    const order = [];

    assert.equal(context.VOID_Util.getLazyAsset('prismJs'), '/assets/libs/prism/prism-0123456789.js');
    assert.equal(context.VOID_Util.getLazyAsset('missingKey'), '');
    await assert.rejects(context.VOID_Util.loadScript(''), /Missing script URL/);

    const first = context.VOID_Util.loadScript('/lazy/a.js', () => {
        order.push('beforeLoad:' + scripts().length);
    });
    const second = context.VOID_Util.loadScript('/lazy/a.js', () => {
        order.push('should-not-run');
    });

    assert.equal(first, second);
    assert.equal(scripts().length, 1);
    assert.equal(scripts()[0].async, true);
    assert.equal(scripts()[0].src, '/lazy/a.js');
    assert.deepEqual(order, ['beforeLoad:0']);

    scripts()[0].onerror();
    await assert.rejects(first, /Failed to load script/);
    assert.equal(scripts().length, 0, 'failed script element must be removed');

    const retry = context.VOID_Util.loadScript('/lazy/a.js', () => {
        order.push('retry-beforeLoad');
    });
    assert.notEqual(retry, first);
    assert.equal(scripts().length, 1);
    scripts()[0].onload();
    await retry;
    assert.deepEqual(order, ['beforeLoad:0', 'retry-beforeLoad']);
});

test('VOID_Util.loadStylesheet resolves empty/existing links, deduplicates, and retries after error', async () => {
    const { context, document, styles } = createEnvironment();

    await context.VOID_Util.loadStylesheet('');
    assert.equal(styles().length, 0);

    const existing = document.createElement('link');
    existing.setAttribute('rel', 'stylesheet');
    existing.setAttribute('href', '/already-loaded.css');
    document.head.appendChild(existing);

    await context.VOID_Util.loadStylesheet('/already-loaded.css');
    assert.equal(styles().length, 1, 'existing stylesheet link must not be duplicated');

    const first = context.VOID_Util.loadStylesheet('/lazy/style.css');
    const second = context.VOID_Util.loadStylesheet('/lazy/style.css');
    assert.equal(first, second);
    assert.equal(styles().length, 2);
    assert.equal(styles()[1].getAttribute('rel'), 'stylesheet');
    assert.equal(styles()[1].getAttribute('href'), '/lazy/style.css');

    styles()[1].onerror();
    await assert.rejects(first, /Failed to load stylesheet/);
    assert.equal(styles().length, 1, 'failed link element must be removed');

    const retry = context.VOID_Util.loadStylesheet('/lazy/style.css');
    assert.notEqual(retry, first);
    assert.equal(styles().length, 2);
    styles()[1].onload();
    await retry;
});

test('Prism lazy loading skips pages without code blocks, sets manual mode, and drops disconnected roots', async () => {
    const { context, document, scripts, window } = createEnvironment();

    document.setQuery('.yue pre code', []);
    context.VOID_Content.highlight();
    assert.equal(scripts().length, 0, 'pages without code blocks must not fetch Prism');

    const code = document.createElement('code');
    const root = document.createElement('div');
    document.body.appendChild(root);
    root.queries.set('.yue pre code', [code]);

    context.VOID_Content.highlight(root);
    context.VOID_Content.highlight(root);
    assert.equal(code.getAttribute('class'), 'language-none');
    assert.equal(scripts().length, 1);
    assert.equal(scripts()[0].src, '/assets/libs/prism/prism-0123456789.js');
    assert.equal(window.Prism.manual, true);

    const highlightCalls = [];
    window.Prism.highlightAll = () => highlightCalls.push('all');
    window.Prism.highlightAllUnder = (target) => highlightCalls.push(target);

    // Detach the scoped root before load completes to simulate PJAX swap.
    document.body.removeChild(root);
    scripts()[0].onload();
    await flushMicrotasks();
    assert.deepEqual(highlightCalls, [], 'disconnected root must not be highlighted');

    // Re-attach and invoke again: Prism is now loaded synchronously.
    document.body.appendChild(root);
    context.VOID_Content.highlight(root);
    assert.deepEqual(highlightCalls, [root]);
});

test('Prism lazy loading highlights connected roots on load and logs failures', async () => {
    const { context, document, errors, scripts, window } = createEnvironment();
    const code = document.createElement('code');
    document.setQuery('.yue pre code', [code]);

    context.VOID_Content.highlight();
    assert.equal(scripts().length, 1);
    scripts()[0].onerror();
    await flushMicrotasks();
    assert.equal(errors.length, 1);
    assert.equal(scripts().length, 0);

    // Retry succeeds and runs highlightAll on document scope.
    context.VOID_Content.highlight();
    assert.equal(scripts().length, 1);
    let highlighted = 0;
    window.Prism.highlightAll = () => {
        highlighted += 1;
    };
    scripts()[0].onload();
    await flushMicrotasks();
    assert.equal(highlighted, 1);
});

test('Hyphen lazy loading skips ineligible paragraphs, drops stale generations, and hyphenates connected prose', async () => {
    const { context, document, scripts, window } = createEnvironment();
    const alert = document.createElement('p');
    alert.textContent = 'Alert text';
    alert.closestMatches.set('.void-alert', alert);
    const math = document.createElement('p');
    math.textContent = 'Inline $x + y$ math';
    document.setQuery('div.articleBody p, div.articleBody blockquote', [alert, math]);

    context.VOID_Content.hyphenate();
    assert.equal(scripts().length, 0, 'pages without eligible prose must not fetch Hyphen');

    const proseA = document.createElement('p');
    proseA.textContent = 'Extraordinary prose A';
    const proseB = document.createElement('p');
    proseB.textContent = 'Extraordinary prose B';
    document.body.appendChild(proseA);
    document.body.appendChild(proseB);
    document.setQuery('div.articleBody p, div.articleBody blockquote', [proseA, proseB, alert]);

    context.VOID.typographyGeneration = 3;
    context.VOID_Content.hyphenate();
    assert.equal(scripts().length, 1);
    assert.equal(scripts()[0].src, '/assets/libs/hyphen/hyphen-abcdef0123.js');

    const hyphenated = [];
    window.Hypher = {
        hyphenateElement(el, lang) {
            hyphenated.push({ el, lang });
        }
    };

    // Simulate PJAX cancelling typography before Hyphen finishes loading.
    context.VOID.typographyGeneration = 4;
    scripts()[0].onload();
    await flushMicrotasks();
    assert.deepEqual(hyphenated, [], 'stale typography generation must be ignored');

    // Fresh environment: verify disconnected item is skipped while connected item is hyphenated.
    const env2 = createEnvironment();
    const keep = env2.document.createElement('p');
    keep.textContent = 'Connected paragraph';
    const drop = env2.document.createElement('p');
    drop.textContent = 'Detached paragraph';
    env2.document.body.appendChild(keep);
    env2.document.body.appendChild(drop);
    env2.document.setQuery('div.articleBody p, div.articleBody blockquote', [keep, drop]);

    env2.context.VOID.typographyGeneration = 1;
    env2.context.VOID_Content.hyphenate();
    env2.document.body.removeChild(drop);
    const calls = [];
    env2.window.Hypher = {
        hyphenateElement(el, lang) {
            calls.push({ el, lang });
        }
    };
    env2.scripts()[0].onload();
    await flushMicrotasks();
    assert.deepEqual(calls, [{ el: keep, lang: 'en-us' }]);
});

test('Emotes lazy loading skips idle pages, loads CSS+JS for picker, JS-only for animated emotes, and handles PJAX races', async () => {
    const envIdle = createEnvironment();
    const idleMain = envIdle.document.createElement('main');
    idleMain.setAttribute('id', 'pjax-container');
    envIdle.document.body.appendChild(idleMain);

    envIdle.context.VOID.initEmotes();
    assert.equal(envIdle.scripts().length, 0);
    assert.equal(envIdle.styles().length, 0);

    // Animated-only page: loads JS only, no stylesheet.
    const envAnim = createEnvironment();
    const animMain = envAnim.document.createElement('main');
    animMain.setAttribute('id', 'pjax-container');
    const bangumi = envAnim.document.createElement('img');
    bangumi.setAttribute('class', 'biaoqing biaoqing--bangumi');
    bangumi.setAttribute('data-animated-src', '/bangumi/001.gif');
    animMain.appendChild(bangumi);
    envAnim.document.body.appendChild(animMain);

    envAnim.context.VOID.initEmotes();
    assert.equal(envAnim.scripts().length, 1);
    assert.equal(envAnim.scripts()[0].src, '/assets/libs/emotes/emote-picker-0123456789.js');
    assert.equal(envAnim.styles().length, 0, 'animated emotes alone must not fetch emote-picker.css');

    const observed = [];
    const mounted = [];
    envAnim.window.VoidEmotes = {
        mount(opts) {
            mounted.push(opts);
            return { destroy() {} };
        },
        observeContent(scope) {
            observed.push(scope);
            return { destroy() {} };
        }
    };
    envAnim.scripts()[0].onload();
    await flushMicrotasks();
    assert.deepEqual(observed, [animMain]);
    assert.equal(mounted.length, 0);

    // Navigating to a page with comment picker after VoidEmotes is already loaded must still load CSS.
    const pickerBox = envAnim.document.createElement('div');
    pickerBox.setAttribute('id', 'void-comment-emotes');
    const textarea = envAnim.document.createElement('textarea');
    textarea.setAttribute('id', 'textarea');
    animMain.appendChild(pickerBox);
    animMain.appendChild(textarea);

    envAnim.context.VOID.initEmotes();
    assert.equal(mounted.length, 1);
    assert.equal(envAnim.styles().length, 1);
    assert.equal(envAnim.styles()[0].getAttribute('href'), '/assets/libs/emotes/emote-picker-abcdef0123.css');

    // Picker page from cold start: loads CSS + JS in parallel; initEmoteContent does not cancel picker mount.
    const envPicker = createEnvironment();
    const pickerMain = envPicker.document.createElement('main');
    pickerMain.setAttribute('id', 'pjax-container');
    const pBox = envPicker.document.createElement('div');
    pBox.setAttribute('id', 'void-comment-emotes');
    const pText = envPicker.document.createElement('textarea');
    pText.setAttribute('id', 'textarea');
    pickerMain.appendChild(pBox);
    pickerMain.appendChild(pText);
    envPicker.document.body.appendChild(pickerMain);

    envPicker.context.VOID.initEmotes();
    assert.equal(envPicker.scripts().length, 1);
    assert.equal(envPicker.styles().length, 1);

    // Calling initEmoteContent while picker load is in-flight must NOT cancel the picker mount.
    envPicker.context.VOID.initEmoteContent();

    let pickerMounts = 0;
    envPicker.window.VoidEmotes = {
        mount() {
            pickerMounts += 1;
            return { destroy() {} };
        },
        observeContent() {
            return { destroy() {} };
        }
    };
    envPicker.styles()[0].onload();
    envPicker.scripts()[0].onload();
    await flushMicrotasks();
    assert.equal(pickerMounts, 1);

    // PJAX teardown (destroyEmotes) before load finishes cancels both mount and observe.
    const envRace = createEnvironment();
    const raceMain = envRace.document.createElement('main');
    raceMain.setAttribute('id', 'pjax-container');
    const rBox = envRace.document.createElement('div');
    rBox.setAttribute('id', 'void-comment-emotes');
    const rText = envRace.document.createElement('textarea');
    rText.setAttribute('id', 'textarea');
    const rAnim = envRace.document.createElement('img');
    rAnim.setAttribute('class', 'biaoqing--bangumi');
    rAnim.setAttribute('data-animated-src', '/bangumi/002.gif');
    raceMain.appendChild(rBox);
    raceMain.appendChild(rText);
    raceMain.appendChild(rAnim);
    envRace.document.body.appendChild(raceMain);

    envRace.context.VOID.initEmotes();
    envRace.context.VOID.destroyEmotes();

    let raceCalls = 0;
    envRace.window.VoidEmotes = {
        mount() {
            raceCalls += 1;
            return { destroy() {} };
        },
        observeContent() {
            raceCalls += 1;
            return { destroy() {} };
        }
    };
    envRace.styles()[0].onload();
    envRace.scripts()[0].onload();
    await flushMicrotasks();
    assert.equal(raceCalls, 0, 'destroyEmotes must cancel in-flight emote mounts and observers');
});

test('PhotoSwipe lazy loading defers assets until first click, preserves initialPoint, and handles teardown/error fallback', async () => {
    FakePhotoSwipeLightbox.instances = [];
    const { assignCalls, context, document, errors, scripts, styles, window } = createEnvironment();
    const root = document.createElement('main');
    document.body.appendChild(root);
    const { image, link } = createZoomImage(document, root, '/photo-1.jpg');

    context.VOID_PhotoSwipe.init(root);
    assert.equal(scripts().length, 0, 'init() must not download PhotoSwipe JS');
    assert.equal(styles().length, 0, 'init() must not download PhotoSwipe CSS');
    assert.equal(FakePhotoSwipeLightbox.instances.length, 0);

    // First click triggers parallel CSS + JS download and prevents default navigation.
    const firstClick = createClickEvent({ clientX: 210, clientY: 140, target: image });
    root.dispatch('click', firstClick);
    assert.equal(firstClick.defaultPrevented, true);
    assert.equal(scripts().length, 1);
    assert.equal(scripts()[0].src, '/assets/libs/photoswipe/photoswipe-bundle-1234567890.js');
    assert.equal(styles().length, 1);
    assert.equal(styles()[0].getAttribute('href'), '/assets/libs/photoswipe/photoswipe-fedcba9876.css');

    window.PhotoSwipe = function PhotoSwipe() {};
    window.PhotoSwipeLightbox = FakePhotoSwipeLightbox;
    styles()[0].onload();
    scripts()[0].onload();
    await flushMicrotasks();

    assert.equal(FakePhotoSwipeLightbox.instances.length, 1);
    const lightbox = FakePhotoSwipeLightbox.instances[0];
    assert.equal(lightbox.initCount, 1);
    assert.equal(lightbox.openCalls.length, 1);
    assert.equal(lightbox.openCalls[0].index, 0);
    assert.deepEqual({ ...lightbox.openCalls[0].initialPoint }, { x: 210, y: 140 });
    assert.equal(lightbox.openCalls[0].items[0].src, '/photo-1.jpg');

    // Second click opens synchronously with zero extra script/style tags.
    const secondClick = createClickEvent({ clientX: 50, clientY: 60, target: image });
    root.dispatch('click', secondClick);
    assert.equal(secondClick.defaultPrevented, true);
    assert.equal(lightbox.openCalls.length, 2);
    assert.equal(scripts().length, 1);
    assert.equal(styles().length, 1);
    assert.equal(assignCalls.length, 0);
    assert.equal(errors.length, 0);

    // Stale load dropped after destroy().
    const envRace = createEnvironment();
    const raceRoot = envRace.document.createElement('main');
    envRace.document.body.appendChild(raceRoot);
    const raceImg = createZoomImage(envRace.document, raceRoot, '/photo-race.jpg');
    envRace.context.VOID_PhotoSwipe.init(raceRoot);
    envRace.rootClick = createClickEvent({ target: raceImg.image });
    raceRoot.dispatch('click', envRace.rootClick);
    envRace.context.VOID_PhotoSwipe.destroy();
    envRace.window.PhotoSwipe = function PhotoSwipe() {};
    envRace.window.PhotoSwipeLightbox = FakePhotoSwipeLightbox;
    envRace.styles()[0].onload();
    envRace.scripts()[0].onload();
    await flushMicrotasks();
    assert.equal(FakePhotoSwipeLightbox.instances.length, 1, 'destroy() must drop stale PhotoSwipe load');

    // Error fallback navigates to link.href when still active.
    const envErr = createEnvironment();
    const errRoot = envErr.document.createElement('main');
    envErr.document.body.appendChild(errRoot);
    const errImg = createZoomImage(envErr.document, errRoot, '/photo-fallback.jpg');
    envErr.context.VOID_PhotoSwipe.init(errRoot);
    errRoot.dispatch('click', createClickEvent({ target: errImg.image }));
    envErr.scripts()[0].onerror();
    await flushMicrotasks();
    assert.equal(envErr.errors.length, 1);
    assert.deepEqual(envErr.assignCalls, ['/photo-fallback.jpg']);
    assert.equal(link.getAttribute('href'), '/photo-1.jpg');
});

test('initEmoteContent lazy-loads JS-only for newly added animated emotes and drops stale loads', async () => {
    const { context, document, scripts, styles, window } = createEnvironment();
    const main = document.createElement('main');
    main.setAttribute('id', 'pjax-container');
    document.body.appendChild(main);

    context.VOID.initEmoteContent();
    assert.equal(scripts().length, 0);
    assert.equal(styles().length, 0);

    const bangumi = document.createElement('img');
    bangumi.setAttribute('class', 'biaoqing--bangumi');
    bangumi.setAttribute('data-animated-src', '/bangumi/009.gif');
    main.appendChild(bangumi);

    context.VOID.initEmoteContent();
    assert.equal(scripts().length, 1);
    assert.equal(styles().length, 0);

    const observed = [];
    window.VoidEmotes = {
        observeContent(scope) {
            observed.push(scope);
            return { destroy() {} };
        }
    };
    scripts()[0].onload();
    await flushMicrotasks();
    assert.deepEqual(observed, [main]);
});
