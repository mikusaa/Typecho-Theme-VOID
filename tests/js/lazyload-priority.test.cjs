const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { readHeaderSource } = require('./helpers/header-source.cjs');

function createItem(attributes, options = {}) {
    const classes = new Set(['lazyload']);
    const parentClasses = new Set();
    const parentElement = {
        classList: {
            add(name) {
                parentClasses.add(name);
            }
        }
    };

    return {
        attributes: new Map(Object.entries(attributes)),
        classList: {
            add(name) {
                classes.add(name);
            },
            contains(name) {
                return classes.has(name);
            }
        },
        classes,
        closest(selector) {
            return selector === '[hidden]' && this.hiddenAncestor ? {} : null;
        },
        getBoundingClientRect() {
            return { bottom: 200, top: 100 };
        },
        hiddenAncestor: options.hiddenAncestor === true,
        parentClasses,
        parentElement,
        getAttribute(name) {
            return this.attributes.has(name) ? this.attributes.get(name) : null;
        },
        setAttribute(name, value) {
            this.attributes.set(name, String(value));
        }
    };
}

function loadLazyload(items, isVisible) {
    const preloadImages = [];
    const requestLog = [];
    const scrollListeners = new Set();
    const document = {
        body: { scrollTop: 0 },
        documentElement: { clientHeight: 800, scrollTop: 0 },
        querySelectorAll(selector) {
            if (selector === '[data-void-gallery] img.lazyload:not(.loaded):not(.error)') {
                return items.filter((item) => (
                    !item.classes.has('loaded') && !item.classes.has('error')
                ));
            }
            return [];
        }
    };

    class FakePreloadImage {
        constructor() {
            this.attributes = new Map();
            this.operations = [];
            preloadImages.push(this);
        }

        setAttribute(name, value) {
            this.attributes.set(name, String(value));
            this.operations.push(`attribute:${name}:${value}`);
        }

        set src(value) {
            this.operations.push(`src:${value}`);
            requestLog.push({
                priority: this.attributes.get('fetchpriority') || null,
                url: value
            });
        }
    }

    const runImmediately = (callback) => {
        callback();
        return 1;
    };
    const window = {
        addEventListener(name, listener) {
            if (name === 'scroll') {
                scrollListeners.add(listener);
            }
        },
        clearTimeout() {},
        removeEventListener(name, listener) {
            if (name === 'scroll') {
                scrollListeners.delete(listener);
            }
        },
        setTimeout: runImmediately
    };
    window.window = window;
    const context = {
        Image: FakePreloadImage,
        clearTimeout() {},
        console: { log() {} },
        document,
        escape,
        setTimeout: runImmediately,
        unescape,
        window
    };

    vm.runInNewContext(
        readHeaderSource(),
        context
    );
    context.VOID_GalleryLazyload.inViewport = isVisible;

    return { context, preloadImages, requestLog, scrollListeners };
}

test('an eager Gallery image starts outside the viewport with propagated priority', () => {
    const item = createItem({
        'data-src': 'https://example.test/gallery-first.jpg',
        fetchpriority: 'high',
        loading: 'eager'
    });
    const fixture = loadLazyload([item], () => false);

    fixture.context.VOID_GalleryLazyload.callback();
    fixture.context.VOID_GalleryLazyload.callback();

    assert.deepEqual(fixture.requestLog, [{
        priority: 'high',
        url: 'https://example.test/gallery-first.jpg'
    }]);
    assert.deepEqual(fixture.preloadImages[0].operations, [
        'attribute:fetchpriority:high',
        'src:https://example.test/gallery-first.jpg'
    ]);

    fixture.preloadImages[0].onload();
    assert.equal(item.getAttribute('src'), 'https://example.test/gallery-first.jpg');
    assert.equal(item.classes.has('loaded'), true);
    assert.equal(item.parentClasses.has('loaded'), true);
});

test('an eager image waits while a hidden ancestor conceals it', () => {
    const item = createItem({
        'data-src': 'https://example.test/gallery-hidden-first.jpg',
        fetchpriority: 'high',
        loading: 'eager'
    }, { hiddenAncestor: true });
    const fixture = loadLazyload([item], () => false);

    fixture.context.VOID_GalleryLazyload.callback();

    assert.deepEqual(fixture.requestLog, []);
    assert.equal(fixture.preloadImages.length, 0);
    assert.equal(fixture.context.VOID_GalleryLazyload.finish(), true);

    item.hiddenAncestor = false;
    assert.equal(fixture.context.VOID_GalleryLazyload.finish(), false);
    fixture.context.VOID_GalleryLazyload.callback();

    assert.deepEqual(fixture.requestLog, [{
        priority: 'high',
        url: 'https://example.test/gallery-hidden-first.jpg'
    }]);
    assert.deepEqual(fixture.preloadImages[0].operations, [
        'attribute:fetchpriority:high',
        'src:https://example.test/gallery-hidden-first.jpg'
    ]);
});

test('visible Gallery images keep viewport gating and default request priority', () => {
    const outside = createItem({ 'data-src': 'https://example.test/outside.jpg' });
    const visible = createItem({ 'data-src': 'https://example.test/visible.jpg' });
    const fixture = loadLazyload([outside, visible], (item) => item === visible);

    fixture.context.VOID_GalleryLazyload.callback();

    assert.deepEqual(fixture.requestLog, [{
        priority: null,
        url: 'https://example.test/visible.jpg'
    }]);
    assert.deepEqual(fixture.preloadImages[0].operations, [
        'src:https://example.test/visible.jpg'
    ]);
});

test('concurrent Gallery preloads update only their own image and parent', () => {
    const first = createItem({
        'data-src': 'https://example.test/first.jpg',
        loading: 'eager'
    });
    const second = createItem({
        'data-src': 'https://example.test/second.jpg',
        loading: 'eager'
    });
    const fixture = loadLazyload([first, second], () => false);

    fixture.context.VOID_GalleryLazyload.callback();
    assert.equal(fixture.preloadImages.length, 2);

    fixture.preloadImages[0].onload();
    assert.equal(first.getAttribute('src'), 'https://example.test/first.jpg');
    assert.equal(second.getAttribute('src'), null);
    assert.equal(first.parentClasses.has('loaded'), true);
    assert.equal(second.parentClasses.has('loaded'), false);

    fixture.preloadImages[1].onload();
    assert.equal(second.getAttribute('src'), 'https://example.test/second.jpg');
    assert.equal(second.parentClasses.has('loaded'), true);
});

test('Gallery lazy-load initialization retains only one scroll listener', () => {
    const outside = createItem({ 'data-src': 'https://example.test/outside.jpg' });
    const fixture = loadLazyload([outside], () => false);

    fixture.context.VOID_GalleryLazyload.init();
    fixture.context.VOID_GalleryLazyload.init();

    assert.equal(fixture.scrollListeners.size, 1);

    fixture.context.VOID_GalleryLazyload.destroy();
    fixture.context.VOID_GalleryLazyload.destroy();
    assert.equal(fixture.scrollListeners.size, 0);
});

test('Gallery teardown invalidates stale PJAX image callbacks and permits a clean rebuild', () => {
    const item = createItem({
        'data-src': 'https://example.test/replaced.jpg',
        loading: 'eager'
    });
    const fixture = loadLazyload([item], () => false);
    const lazyload = fixture.context.VOID_GalleryLazyload;

    lazyload.callback();
    const staleLoad = fixture.preloadImages[0].onload;
    lazyload.destroy();
    staleLoad();

    assert.equal(item.getAttribute('src'), null);
    assert.equal(item.classes.has('loaded'), false);
    assert.equal(item.parentClasses.has('loaded'), false);
    assert.equal(item.__voidLazyLoading, false);

    lazyload.init();
    assert.equal(fixture.preloadImages.length, 2);
    fixture.preloadImages[1].onload();
    assert.equal(item.getAttribute('src'), 'https://example.test/replaced.jpg');
    assert.equal(item.classes.has('loaded'), true);
});

test('Gallery lazyload inViewport uses rect.bottom and init avoids scanning the DOM twice', () => {
    const item = createItem({ 'data-src': 'https://example.test/gallery-rect.jpg' });
    item.getBoundingClientRect = () => ({ bottom: -250, top: -450 });
    let queryCount = 0;
    const fixture = loadLazyload([item], () => false);
    const origInViewport = fixture.context.VOID_GalleryLazyload.__proto__ || null;
    void origInViewport;

    const freshContext = loadLazyload([item], null);
    const lazyload = freshContext.context.VOID_GalleryLazyload;
    // Restore original inViewport by re-evaluating header without override:
    const context = {
        Image: freshContext.context.Image,
        clearTimeout() {},
        console: { log() {} },
        document: {
            body: { scrollTop: 0 },
            documentElement: { clientHeight: 800, scrollTop: 0 },
            querySelectorAll(selector) {
                if (selector === '[data-void-gallery] img.lazyload:not(.loaded):not(.error)') {
                    queryCount += 1;
                    return [item];
                }
                return [];
            }
        },
        escape,
        setTimeout: (cb) => { cb(); return 1; },
        unescape,
        window: {
            addEventListener() {},
            clearTimeout() {},
            removeEventListener() {},
            setTimeout: (cb) => { cb(); return 1; }
        }
    };
    context.window.window = context.window;
    vm.runInNewContext(readHeaderSource(), context);

    let contentHeightCalls = 0;
    context.VOID_Util.getContentHeight = () => {
        contentHeightCalls += 1;
        return 200;
    };

    assert.equal(context.VOID_GalleryLazyload.inViewport(item, 800, true), true);
    assert.equal(contentHeightCalls, 0);

    item.getBoundingClientRect = () => ({ bottom: -301, top: -501 });
    assert.equal(context.VOID_GalleryLazyload.inViewport(item, 800, true), false);

    queryCount = 0;
    context.VOID_GalleryLazyload.init();
    assert.equal(queryCount, 1, 'init() must query lazyload items once instead of calling finish() again');
    assert.ok(lazyload);
});
