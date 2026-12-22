const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const sass = require('sass');
const { readHeaderModule } = require('./helpers/header-source.cjs');
const { readVoidModule, readVoidSource } = require('./helpers/void-source.cjs');

class FakeClassList {
    constructor() {
        this.names = new Set();
    }

    add(name) {
        this.names.add(name);
    }

    contains(name) {
        return this.names.has(name);
    }

    remove(name) {
        this.names.delete(name);
    }
}

class FakeElement {
    constructor(tagName = 'div') {
        this.attributes = new Map();
        this.children = [];
        this.classList = new FakeClassList();
        this.className = '';
        this.clientWidth = 320;
        this.focusCount = 0;
        this.focusCalls = [];
        this.hidden = false;
        this.listenerOptions = new Map();
        this.listeners = new Map();
        this.nodeType = 1;
        this.offsetLeft = 0;
        this.offsetWidth = 100;
        this.open = false;
        this.ownerDocument = null;
        this.parentNode = null;
        this.rect = { left: 0, top: 0, width: 100, height: 100 };
        this.rectProvider = null;
        this.releasePointerCaptureCalls = [];
        this.scrollLeft = 0;
        this.scrollWidth = 320;
        this.scrollToCalls = [];
        this.setPointerCaptureCalls = [];
        this.styleValues = new Map();
        this.styleAssignments = [];
        const style = {
            getPropertyValue: (name) => this.styleValues.get(name) || '',
            removeProperty: (name) => this.styleValues.delete(name),
            setProperty: (name, value) => this.styleValues.set(name, String(value))
        };
        this.style = new Proxy(style, {
            set: (target, name, value) => {
                this.styleAssignments.push({ name: String(name), value: String(value) });
                target[name] = value;
                return true;
            }
        });
        this.tagName = tagName.toUpperCase();
        this.textContent = '';
    }

    get firstChild() {
        return this.children[0] || null;
    }

    get nextSibling() {
        if (!this.parentNode) {
            return null;
        }
        const index = this.parentNode.children.indexOf(this);
        return this.parentNode.children[index + 1] || null;
    }

    addEventListener(name, listener, options) {
        const listeners = this.listeners.get(name) || [];
        const listenerOptions = this.listenerOptions.get(name) || [];
        listeners.push(listener);
        listenerOptions.push({ listener, options });
        this.listeners.set(name, listeners);
        this.listenerOptions.set(name, listenerOptions);
    }

    assignOwnerDocument(document) {
        this.ownerDocument = document;
        this.children.forEach((child) => child.assignOwnerDocument(document));
    }

    appendChild(child) {
        if (child && child.nodeType === 11) {
            child.children.slice().forEach((item) => this.appendChild(item));
            return child;
        }
        if (child.parentNode) {
            child.parentNode.removeChild(child);
        }
        child.parentNode = this;
        child.assignOwnerDocument(this.ownerDocument || (this.tagName === 'DOCUMENT' ? this : null));
        this.children.push(child);
        return child;
    }

    insertBefore(child, reference) {
        let index;

        if (child && child.nodeType === 11) {
            child.children.slice().forEach((item) => this.insertBefore(item, reference));
            return child;
        }
        if (child.parentNode) {
            child.parentNode.removeChild(child);
        }
        index = this.children.indexOf(reference);
        child.parentNode = this;
        child.assignOwnerDocument(this.ownerDocument || (this.tagName === 'DOCUMENT' ? this : null));
        if (index < 0) {
            this.children.push(child);
        } else {
            this.children.splice(index, 0, child);
        }
        return child;
    }

    contains(candidate) {
        if (candidate === this) {
            return true;
        }
        return this.children.some((child) => child.contains(candidate));
    }

    dispatch(name, event = {}) {
        event.type = name;
        if (!event.target) {
            event.target = this;
        }
        (this.listeners.get(name) || []).slice().forEach((listener) => listener.call(this, event));
    }

    focus(options) {
        this.focusCount += 1;
        this.focusCalls.push(options);
        if (this.ownerDocument) {
            this.ownerDocument.activeElement = this;
        }
    }

    getAttribute(name) {
        return this.attributes.has(name) ? this.attributes.get(name) : null;
    }

    getBoundingClientRect() {
        const rect = this.rectProvider ? this.rectProvider() : this.rect;
        return {
            ...rect,
            right: rect.left + rect.width,
            bottom: rect.top + rect.height
        };
    }

    hasAttribute(name) {
        return this.attributes.has(name);
    }

    listenerCount(name) {
        return (this.listeners.get(name) || []).length;
    }

    listenerOptionsFor(name) {
        return (this.listenerOptions.get(name) || []).map((record) => record.options);
    }

    keyboardActivate(key) {
        if (this.tagName === 'BUTTON' && (key === 'Enter' || key === ' ')) {
            this.dispatch('click', preventableEvent({ detail: 0, key, target: this }));
        }
    }

    matchesSelector(selector) {
        if (selector.includes(',')) {
            return selector.split(',').some((part) => this.matchesSelector(part.trim()));
        }
        if (selector === 'img[data-void-image-content]') {
            return this.tagName === 'IMG' && this.hasAttribute('data-void-image-content');
        }
        if (selector === 'a[data-void-image-zoom]') {
            return this.tagName === 'A' && this.hasAttribute('data-void-image-zoom');
        }
        if (selector === '[data-void-image-zoom]') {
            return this.hasAttribute('data-void-image-zoom');
        }
        if (selector === 'figure[data-void-image-item]') {
            return this.tagName === 'FIGURE' && this.hasAttribute('data-void-image-item');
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
        if (selector === '[hidden]') {
            return !!(this.hidden || this.hasAttribute('hidden'));
        }
        if (selector === '[contenteditable="true"]') {
            return this.getAttribute('contenteditable') === 'true';
        }
        if (selector === 'button' || selector === 'a' || selector === 'input'
            || selector === 'select' || selector === 'textarea') {
            return this.tagName === selector.toUpperCase();
        }
        if (selector === '[data-void-reward-link]') {
            return this.hasAttribute('data-void-reward-link');
        }
        if (selector === 'dialog[data-void-reward-dialog]') {
            return this.tagName === 'DIALOG' && this.hasAttribute('data-void-reward-dialog');
        }
        if (selector === '[data-void-reward-close]') {
            return this.hasAttribute('data-void-reward-close');
        }
        if (selector === '[data-void-photo-prev]') {
            return this.hasAttribute('data-void-photo-prev');
        }
        if (selector === '[data-void-photo-next]') {
            return this.hasAttribute('data-void-photo-next');
        }
        if (selector === '[data-void-photo-set]') {
            return this.hasAttribute('data-void-photo-set');
        }
        if (selector === 'figcaption') {
            return this.tagName === 'FIGCAPTION';
        }
        if (selector === 'img') {
            return this.tagName === 'IMG';
        }
        return false;
    }

    closest(selector) {
        let current = this;
        while (current) {
            if (typeof current.matchesSelector === 'function' && current.matchesSelector(selector)) {
                return current;
            }
            current = current.parentNode;
        }
        return null;
    }

    querySelector(selector) {
        const visit = (node) => {
            for (const child of node.children) {
                if (child.matchesSelector(selector)) {
                    return child;
                }
                const nested = visit(child);
                if (nested) {
                    return nested;
                }
            }
            return null;
        };
        return visit(this);
    }

    querySelectorAll(selector) {
        const matches = [];
        const visit = (node) => {
            for (const child of node.children) {
                if (child.matchesSelector(selector)) {
                    matches.push(child);
                }
                visit(child);
            }
        };
        visit(this);
        return matches;
    }

    releasePointerCapture(pointerId) {
        this.releasePointerCaptureCalls.push(pointerId);
    }

    removeAttribute(name) {
        this.attributes.delete(name);
    }

    removeChild(child) {
        this.children = this.children.filter((candidate) => candidate !== child);
        if (this.ownerDocument && child.contains(this.ownerDocument.activeElement)) {
            this.ownerDocument.activeElement = this.ownerDocument.body;
        }
        child.parentNode = null;
        return child;
    }

    removeEventListener(name, listener) {
        const listeners = this.listeners.get(name) || [];
        const listenerOptions = this.listenerOptions.get(name) || [];
        this.listeners.set(name, listeners.filter((candidate) => candidate !== listener));
        this.listenerOptions.set(
            name,
            listenerOptions.filter((record) => record.listener !== listener)
        );
    }

    scrollTo(options) {
        this.scrollToCalls.push(options);
        this.scrollLeft = options.left;
    }

    setAttribute(name, value) {
        this.attributes.set(name, String(value));
    }

    setPointerCapture(pointerId) {
        this.setPointerCaptureCalls.push(pointerId);
    }
}

class FakeDocument extends FakeElement {
    constructor(dialogMode = 'supported') {
        super('document');
        this.ownerDocument = this;
        this.activeElement = null;
        this.documentElement = new FakeElement('html');
        this.documentElement.parentNode = this;
        this.documentElement.assignOwnerDocument(this);
        this.body = new FakeElement('body');
        this.body.assignOwnerDocument(this);
        this.documentElement.appendChild(this.body);
        this.createdTags = [];
        this.dialogMode = dialogMode;
        this.root = null;
    }

    get root() {
        return this._root;
    }

    set root(value) {
        this._root = value;
        if (value) {
            value.assignOwnerDocument(this);
        }
    }

    createElement(tagName) {
        const element = new FakeElement(tagName);
        this.createdTags.push(tagName.toUpperCase());
        element.assignOwnerDocument(this);
        if (tagName.toLowerCase() === 'dialog' && this.dialogMode !== 'unsupported') {
            element.showModal = () => {
                if (this.dialogMode === 'throw') {
                    throw new Error('showModal failed');
                }
                element.open = true;
                element.setAttribute('open', '');
            };
            element.close = () => {
                element.open = false;
                element.removeAttribute('open');
                element.dispatch('close', { target: element });
            };
        }
        return element;
    }

    createDocumentFragment() {
        const fragment = new FakeElement('#fragment');
        fragment.nodeType = 11;
        return fragment;
    }

    getElementById(id) {
        return id === 'pjax-container' ? this.root : null;
    }
}

class FakeWindow extends FakeElement {
    constructor(document, reducedMotion = false) {
        super('window');
        this.animationFrames = new Map();
        this.cancelAnimationFrameCalls = [];
        this.document = document;
        this.innerHeight = 800;
        this.innerWidth = 1280;
        this.nextAnimationFrameId = 1;
        this.nextTimerId = 1;
        this.now = 0;
        this.pageYOffset = 0;
        this.pageXOffset = 0;
        this.reducedMotion = reducedMotion;
        this.scrollToCalls = [];
        this.scrollX = 0;
        this.scrollY = 0;
        this.timers = new Map();
        this.window = this;
    }

    advanceTime(milliseconds) {
        const targetTime = this.now + milliseconds;
        let nextTimer;

        while (true) {
            nextTimer = Array.from(this.timers.entries())
                .filter(([, timer]) => timer.runAt <= targetTime)
                .sort((first, second) => first[1].runAt - second[1].runAt || first[0] - second[0])[0];
            if (!nextTimer) {
                break;
            }

            this.now = nextTimer[1].runAt;
            this.timers.delete(nextTimer[0]);
            nextTimer[1].callback();
        }

        this.now = targetTime;
    }

    cancelAnimationFrame(id) {
        this.cancelAnimationFrameCalls.push(id);
        this.animationFrames.delete(id);
    }

    clearInterval() {}

    clearTimeout(id) {
        this.timers.delete(id);
    }

    flushAnimationFrames() {
        const frames = Array.from(this.animationFrames.values());
        this.animationFrames.clear();
        frames.forEach((callback) => callback(this.now));
    }

    matchMedia() {
        return { matches: this.reducedMotion };
    }

    getComputedStyle(element) {
        const computedStyle = {
            paddingTop: '24px',
            paddingRight: '24px',
            paddingBottom: '24px',
            paddingLeft: '24px',
            ...(element.computedStyle || {})
        };
        computedStyle.getPropertyValue = (name) => computedStyle[name] || '';
        return computedStyle;
    }

    pendingTimerCount() {
        return this.timers.size;
    }

    requestAnimationFrame(callback) {
        const id = this.nextAnimationFrameId++;
        this.animationFrames.set(id, callback);
        return id;
    }

    setInterval() {
        return 1;
    }

    setScrollY(value, dispatch = true) {
        let event = null;
        this.scrollY = value;
        this.pageYOffset = value;
        if (dispatch) {
            event = preventableEvent({ target: this });
            this.dispatch('scroll', event);
        }
        return event;
    }

    scrollTo(first, second) {
        const options = typeof first === 'object' ? first : { left: first, top: second };
        this.scrollToCalls.push(options);
        this.scrollX = options.left || 0;
        this.pageXOffset = this.scrollX;
        this.setScrollY(options.top || 0, false);
    }

    setTimeout(callback, delay) {
        const id = this.nextTimerId++;
        this.timers.set(id, {
            callback,
            delay,
            runAt: this.now + delay
        });
        return id;
    }
}

class FakePhotoSwipeLightbox {
    constructor(options) {
        this.destroyCount = 0;
        this.initCount = 0;
        this.listeners = new Map();
        this.openCalls = [];
        this.options = options;
        FakePhotoSwipeLightbox.instances.push(this);
    }

    destroy() {
        this.destroyCount += 1;
    }

    init() {
        this.initCount += 1;
    }

    on(name, listener) {
        const listeners = this.listeners.get(name) || [];
        listeners.push(listener);
        this.listeners.set(name, listeners);
    }

    emit(name, event) {
        (this.listeners.get(name) || []).forEach((listener) => listener(event));
    }

    loadAndOpen(index, dataSource, initialPoint) {
        this.openCalls.push({ dataSource, index, initialPoint });
        return true;
    }
}
FakePhotoSwipeLightbox.instances = [];

function loadVoid(options = {}) {
    const document = new FakeDocument(options.dialogMode || 'supported');
    const window = new FakeWindow(document, options.reducedMotion || false);
    document.readyState = 'loading';
    const PhotoSwipeCore = options.photoSwipeCore === false
        ? undefined : (options.photoSwipeCore || function PhotoSwipe() {});
    const PhotoSwipeLightbox = options.photoSwipeLightbox === false
        ? undefined : (options.photoSwipeLightbox || FakePhotoSwipeLightbox);
    const ContextDate = options.now ? class extends Date {
        static now() {
            return options.now();
        }
    } : Date;
    FakePhotoSwipeLightbox.instances = [];
    window.PhotoSwipe = PhotoSwipeCore;
    window.PhotoSwipeLightbox = PhotoSwipeLightbox;
    const resizeObservers = [];
    if (options.resizeObserver) {
        window.ResizeObserver = class FakeResizeObserver {
            constructor(callback) {
                this.callback = callback;
                this.observed = [];
                this.disconnected = false;
                resizeObservers.push(this);
            }
            observe(target) {
                this.observed.push(target);
            }
            disconnect() {
                this.disconnected = true;
            }
            trigger(entries) {
                this.callback(entries, this);
            }
        };
    }

    const context = {
        Date: ContextDate,
        Promise,
        console: { error() {}, log() {} },
        document,
        window
    };
    vm.runInNewContext(
        [readHeaderModule('util'), readVoidSource()].join('\n'),
        context
    );
    return { context, document, PhotoSwipeLightbox, resizeObservers, window };
}

function preventableEvent(properties = {}) {
    return {
        altKey: false,
        button: 0,
        ctrlKey: false,
        defaultPrevented: false,
        metaKey: false,
        shiftKey: false,
        preventDefault() {
            this.defaultPrevented = true;
        },
        ...properties
    };
}

function createSource(root, options = {}) {
    const figure = new FakeElement('figure');
    const link = new FakeElement('a');
    const image = new FakeElement('img');
    figure.setAttribute('data-void-image-item', '');
    if (options.dimensions !== false) {
        figure.setAttribute('data-void-image-width', String(options.width || 1600));
        figure.setAttribute('data-void-image-height', String(options.height || 900));
        image.setAttribute('width', String(options.width || 1600));
        image.setAttribute('height', String(options.height || 900));
    }
    link.setAttribute('data-void-image-zoom', '');
    link.setAttribute('href', options.href || '/original.jpg');
    image.setAttribute('data-void-image-content', '');
    image.setAttribute('alt', options.alt || '测试图片');
    image.setAttribute('src', options.previewSource === undefined ? '/display.jpg' : options.previewSource);
    if (options.lazySource) {
        image.setAttribute('data-src', options.lazySource);
    }
    image.complete = options.complete !== false;
    image.currentSrc = options.previewSource === undefined ? '/display.jpg' : options.previewSource;
    image.naturalWidth = options.naturalWidth === undefined
        ? (options.width || 1600) : options.naturalWidth;
    image.naturalHeight = options.naturalHeight === undefined
        ? (options.height || 900) : options.naturalHeight;
    image.rect = options.rect || { left: 20, top: 30, width: 320, height: 180 };
    if (options.objectFit) {
        image.computedStyle = { objectFit: options.objectFit };
    }
    link.appendChild(image);
    figure.appendChild(link);
    root.appendChild(figure);
    return { figure, image, link };
}

function createRewardSource(root, document) {
    const trigger = new FakeElement('a');
    const dialog = document.createElement('dialog');
    const content = new FakeElement('div');
    const closeButton = new FakeElement('button');
    const rewardImage = new FakeElement('img');
    trigger.setAttribute('data-void-reward-link', '');
    trigger.setAttribute('href', '/reward.png');
    trigger.setAttribute('target', '_blank');
    dialog.setAttribute('data-void-reward-dialog', '');
    closeButton.setAttribute('data-void-reward-close', '');
    closeButton.setAttribute('type', 'button');
    closeButton.setAttribute('aria-label', '关闭赞赏二维码');
    closeButton.appendChild(rewardImage);
    content.appendChild(closeButton);
    dialog.appendChild(content);
    root.appendChild(trigger);
    root.appendChild(dialog);
    return { closeButton, content, dialog, rewardImage, trigger };
}

function createPhotoSetFixture(items, options = {}) {
    const env = loadVoid(options);
    const root = new FakeElement('main');
    const set = new FakeElement('div');
    const figures = [];

    set.setAttribute('data-void-photo-set', '');
    set.setAttribute('data-void-photo-count', String(items.length));
    set.setAttribute('data-void-photo-layout', options.initialLayout || (items.length <= 1 ? 'single' : 'grid'));
    set.clientWidth = options.containerWidth === undefined ? 820 : options.containerWidth;
    set.rect = { left: 0, top: 0, width: set.clientWidth, height: 300 };
    if (options.viewportWidth !== undefined) {
        env.window.innerWidth = options.viewportWidth;
    }

    items.forEach((item) => {
        const figure = new FakeElement('figure');
        const link = new FakeElement('a');
        const image = new FakeElement('img');

        figure.setAttribute('data-void-image-item', '');
        if (item.semantic !== false && item.width > 0 && item.height > 0) {
            figure.setAttribute('data-void-image-width', String(item.width));
            figure.setAttribute('data-void-image-height', String(item.height));
            figure.style.setProperty('--void-image-ratio', String(item.width / item.height));
            image.setAttribute('width', String(item.width));
            image.setAttribute('height', String(item.height));
        }

        link.setAttribute('data-void-image-zoom', '');
        link.setAttribute('href', item.href || '/photo.jpg');
        image.setAttribute('data-void-image-content', '');
        image.complete = item.complete !== false;
        image.naturalWidth = item.naturalWidth === undefined ? (item.width || 0) : item.naturalWidth;
        image.naturalHeight = item.naturalHeight === undefined ? (item.height || 0) : item.naturalHeight;
        link.appendChild(image);
        figure.appendChild(link);

        if (item.caption !== undefined || item.captionEmote) {
            const figcaption = new FakeElement('figcaption');
            figcaption.textContent = item.caption || '';
            if (item.captionEmote) {
                const emote = new FakeElement('img');
                emote.className = 'biaoqing';
                figcaption.appendChild(emote);
            }
            figure.appendChild(figcaption);
        }

        set.appendChild(figure);
        figures.push({ figure, image, link });
    });

    root.appendChild(set);
    env.document.root = root;
    if (options.autoInit !== false) {
        env.context.VOID_PhotoSets.init(root);
    }

    return { ...env, figures, root, set };
}

test('photo layout classification and dimension priority are deterministic', () => {
    const { context } = loadVoid();
    const figure = new FakeElement('figure');
    const image = new FakeElement('img');
    figure.setAttribute('data-void-image-width', '1920');
    figure.setAttribute('data-void-image-height', '1080');
    image.complete = true;
    image.naturalWidth = 800;
    image.naturalHeight = 600;

    assert.equal(context.VOID_PhotoSets.__test.classifyLayout(0), 'single');
    assert.equal(context.VOID_PhotoSets.__test.classifyLayout(1), 'single');
    assert.equal(context.VOID_PhotoSets.__test.classifyLayout(2), 'grid');
    assert.equal(context.VOID_PhotoSets.__test.classifyLayout(3), 'grid');
    assert.equal(context.VOID_PhotoSets.__test.classifyLayout(2, { hasCaptions: true }), 'rows');
    assert.equal(context.VOID_PhotoSets.__test.classifyLayout(3, { hasTallPortrait: true }), 'rows');
    assert.equal(context.VOID_PhotoSets.__test.tallPortraitRatioThreshold, 0.65);
    assert.equal(context.VOID_PhotoSets.resolveDimensions(figure, image).source, 'semantic');

    figure.removeAttribute('data-void-image-width');
    figure.removeAttribute('data-void-image-height');
    assert.equal(context.VOID_PhotoSets.resolveDimensions(figure, image).source, 'natural');
    image.complete = false;
    assert.equal(context.VOID_PhotoSets.resolveDimensions(figure, image), null);
});

test('unknown image dimensions hydrate from the real load and stale callbacks are ignored', () => {
    const { context } = loadVoid();
    const firstRoot = new FakeElement('main');
    const secondRoot = new FakeElement('main');
    const figure = new FakeElement('figure');
    const image = new FakeElement('img');
    image.setAttribute('data-void-image-content', '');
    image.complete = false;
    image.naturalWidth = 0;
    image.naturalHeight = 0;
    figure.appendChild(image);
    firstRoot.appendChild(figure);
    firstRoot.querySelectorAll = (selector) => selector === 'figure[data-void-image-item]' ? [figure] : [];
    secondRoot.querySelectorAll = () => [];

    context.VOID_PhotoSets.init(firstRoot);
    const staleLoad = image.listeners.get('load')[0];
    context.VOID_PhotoSets.init(secondRoot);
    image.complete = true;
    image.naturalWidth = 1200;
    image.naturalHeight = 800;
    staleLoad();
    assert.equal(figure.hasAttribute('data-void-image-width'), false);

    context.VOID_PhotoSets.init(firstRoot);
    image.dispatch('load');
    assert.equal(figure.getAttribute('data-void-image-width'), '1200');
    assert.equal(figure.getAttribute('data-void-image-height'), '800');
    assert.equal(image.getAttribute('width'), '1200');
    assert.equal(figure.styleValues.get('--void-image-ratio'), '1.5');
});

test('an early lazyload error does not discard later dimension hydration', () => {
    const { context } = loadVoid();
    const root = new FakeElement('main');
    const figure = new FakeElement('figure');
    const image = new FakeElement('img');
    image.setAttribute('data-void-image-content', '');
    image.complete = false;
    image.naturalWidth = 0;
    image.naturalHeight = 0;
    figure.appendChild(image);
    root.appendChild(figure);
    root.querySelectorAll = (selector) => selector === 'figure[data-void-image-item]' ? [figure] : [];

    context.VOID_PhotoSets.init(root);
    image.dispatch('error');
    assert.equal(image.listenerCount('load'), 1);

    image.complete = true;
    image.naturalWidth = 900;
    image.naturalHeight = 1200;
    image.dispatch('load');
    assert.equal(figure.getAttribute('data-void-image-width'), '900');
    assert.equal(figure.getAttribute('data-void-image-height'), '1200');
    assert.equal(image.listenerCount('load'), 0);
});

test('Scheme C routes captioned or tall-portrait sets to uncropped rows and regular sets to grid', () => {
    const { context } = loadVoid();

    assert.equal(context.VOID_PhotoSets.__test.classifyGridVariant([1.8, 1.8]), '2-wide');
    assert.equal(context.VOID_PhotoSets.__test.classifyGridVariant([0.75, 0.75]), '2-portrait');
    assert.equal(context.VOID_PhotoSets.__test.classifyGridVariant([1.33, 0.75]), '2');

    assert.equal(context.VOID_PhotoSets.__test.classifyGridVariant([0.654, 1.5, 1.5]), '3-left');
    assert.equal(context.VOID_PhotoSets.__test.classifyGridVariant([1.33, 1.33, 0.71]), '3-right');
    assert.equal(context.VOID_PhotoSets.__test.classifyGridVariant([1.78, 1.33, 1.33]), '3-top');
    assert.equal(context.VOID_PhotoSets.__test.classifyGridVariant([1.33, 0.75, 0.75]), '3-top');
    assert.equal(context.VOID_PhotoSets.__test.classifyGridVariant([0.75, 0.75, 0.75]), '3-cols');

    assert.equal(context.VOID_PhotoSets.__test.classifyGridVariant([0.75, 0.75, 0.75, 0.75]), '4-portrait');
    assert.equal(context.VOID_PhotoSets.__test.classifyGridVariant([1.33, 0.78, 0.72, 1.33]), '4');

    assert.deepEqual(Array.from(context.VOID_PhotoSets.__test.getGridRowPartition(5, false)), [2, 3]);
    assert.deepEqual(Array.from(context.VOID_PhotoSets.__test.getGridRowPartition(6, false)), [3, 3]);
    assert.deepEqual(Array.from(context.VOID_PhotoSets.__test.getGridRowPartition(6, true)), [2, 2, 2]);
    assert.deepEqual(Array.from(context.VOID_PhotoSets.__test.getGridRowPartition(7, false)), [3, 4]);
    assert.deepEqual(Array.from(context.VOID_PhotoSets.__test.getGridRowPartition(7, true)), [2, 3, 2]);
    assert.deepEqual(Array.from(context.VOID_PhotoSets.__test.getGridRowPartition(8, false)), [4, 4]);
    assert.deepEqual(Array.from(context.VOID_PhotoSets.__test.getGridRowPartition(8, true)), [2, 3, 3]);
    assert.deepEqual(Array.from(context.VOID_PhotoSets.__test.getGridRowPartition(9, false)), [3, 3, 3]);
    assert.deepEqual(Array.from(context.VOID_PhotoSets.__test.getGridRowPartition(10, false)), [3, 3, 2, 2]);

    const emoteOnlyCaption = createPhotoSetFixture([
        { width: 1600, height: 900, caption: '  ', captionEmote: true },
        { width: 1600, height: 900 }
    ]);
    assert.equal(emoteOnlyCaption.set.getAttribute('data-void-photo-layout'), 'rows');

    const emptyCaption = createPhotoSetFixture([
        { width: 1600, height: 900, caption: '   ' },
        { width: 1600, height: 900 }
    ]);
    assert.equal(emptyCaption.set.getAttribute('data-void-photo-layout'), 'grid');
    assert.equal(emptyCaption.set.getAttribute('data-void-photo-grid'), '2-wide');

    const tallPair = createPhotoSetFixture([
        { width: 1220, height: 2712 },
        { width: 1220, height: 2712 }
    ]);
    assert.equal(tallPair.set.getAttribute('data-void-photo-layout'), 'rows');
    assert.equal(tallPair.set.children.length, 1);
    assert.equal(tallPair.set.children[0].className, 'void-photo-row is-centered');

    const regularPortraits = createPhotoSetFixture([
        { width: 3024, height: 4032 },
        { width: 3024, height: 4032 },
        { width: 3024, height: 4032 }
    ]);
    assert.equal(regularPortraits.set.getAttribute('data-void-photo-layout'), 'grid');
    assert.equal(regularPortraits.set.getAttribute('data-void-photo-grid'), '3-cols');
});

test('justified row DP caps tall pairs, centers incomplete rows, and avoids orphan mobile rows', () => {
    const { context } = loadVoid();
    const { computeJustifiedRows, getRowsOptions } = context.VOID_PhotoSets.__test;

    const desktopOpts = getRowsOptions(820, 1280);
    const tallPairRows = computeJustifiedRows([0.45, 0.45], 820, desktopOpts);
    assert.equal(tallPairRows.length, 1);
    assert.equal(tallPairRows[0].centered, true);
    assert.equal(tallPairRows[0].height, desktopOpts.maxRowH);
    assert.ok(tallPairRows[0].widths[0] < 220);

    const desktopFiveShots = computeJustifiedRows([0.45, 0.45, 0.45, 0.45, 0.45], 820, desktopOpts);
    assert.equal(desktopFiveShots.length, 1);
    assert.equal(desktopFiveShots[0].centered, false);
    assert.ok(Math.abs(desktopFiveShots[0].widths.reduce((sum, w) => sum + w, 0) + 6 * 4 - 820) < 0.01);

    const mobileOpts = getRowsOptions(350, 390);
    const mobileFourShots = computeJustifiedRows([0.45, 0.45, 0.45, 0.45], 350, mobileOpts);
    assert.deepEqual(Array.from(mobileFourShots, (r) => r.count), [2, 2]);
    assert.equal(mobileFourShots[0].centered, true);
    assert.equal(mobileFourShots[1].centered, true);

    const mobileFiveShots = computeJustifiedRows([0.45, 0.45, 0.45, 0.45, 0.45], 350, mobileOpts);
    assert.deepEqual(Array.from(mobileFiveShots, (r) => r.count), [3, 2]);

    const mobileMixedCaptioned = computeJustifiedRows([4 / 3, 2895 / 4030, 4 / 3], 350, mobileOpts);
    assert.deepEqual(Array.from(mobileMixedCaptioned, (r) => r.count), [2, 1]);
    assert.ok(mobileMixedCaptioned[0].widths[1] > 110);

    const wideOpts = getRowsOptions(1200, 1440);
    assert.equal(wideOpts.maxRowH, 480);
    const wideThreeShots = computeJustifiedRows([0.45, 0.45, 0.45], 1200, wideOpts);
    assert.equal(wideThreeShots.length, 1);
    assert.equal(wideThreeShots[0].centered, true);
    assert.equal(wideThreeShots[0].height, 480);

    const panoramas = computeJustifiedRows([4, 4, 4], 1000, {
        gap: 16,
        targetH: 320,
        maxRowH: 480,
        maxSingleH: 560,
        minItemW: 144,
        maxPerRow: 4
    });
    assert.deepEqual(Array.from(panoramas, (r) => r.count), [1, 1, 1]);
    assert.equal(panoramas.every((r) => !r.centered && r.height === 250), true);

    const forcedSoloWide = computeJustifiedRows([16 / 9, 1.5, 1.5], 564, {
        gap: 14,
        targetH: 160,
        maxRowH: 240,
        maxSingleH: 280,
        minItemW: 72,
        maxPerRow: 2,
        singleItemMinRatio: 1.6
    });
    assert.deepEqual(Array.from(forcedSoloWide, (r) => r.count), [1, 2]);
    assert.equal(forcedSoloWide[0].centered, false);
    assert.ok(Math.abs(forcedSoloWide[0].widths[0] - 564) < 0.01);
});

test('multi-row grid builds responsive subrows for 5+ photos and restores clean DOM on destroy', () => {
    const items = Array.from({ length: 6 }, (_, index) => ({
        width: 1600,
        height: 1200,
        href: `/photo-${index + 1}.jpg`
    }));
    const { context, document, figures, set, window } = createPhotoSetFixture(items, {
        containerWidth: 820,
        viewportWidth: 1280
    });

    assert.equal(set.getAttribute('data-void-photo-layout'), 'grid');
    assert.equal(set.getAttribute('data-void-photo-grid'), 'multi');
    assert.equal(set.children.length, 2);
    assert.equal(set.children[0].className, 'void-photo-grid-row');
    assert.equal(set.children[0].getAttribute('data-void-grid-cols'), '3');
    assert.equal(set.children[1].getAttribute('data-void-grid-cols'), '3');

    document.activeElement = figures[2].link;
    set.clientWidth = 350;
    window.innerWidth = 390;
    window.dispatch('resize');
    assert.equal(window.animationFrames.size, 1);
    window.flushAnimationFrames();

    assert.deepEqual(
        Array.from(set.children, (row) => row.getAttribute('data-void-grid-cols')),
        ['2', '2', '2']
    );
    assert.equal(document.activeElement, figures[2].link, 'relayout must preserve focus');
    assert.equal(figures[2].link.focusCalls.at(-1).preventScroll, true);

    context.VOID_PhotoSets.destroy();
    context.VOID_PhotoSets.destroy();
    assert.deepEqual(set.children, figures.map((item) => item.figure));
    assert.equal(window.listenerCount('resize'), 0);
});

test('unsized images inside a photo set hydrate asynchronously and flip grid to rows when tall portrait loads', () => {
    const { context, figures, set, window } = createPhotoSetFixture([
        { semantic: false, complete: false, naturalWidth: 0, naturalHeight: 0 },
        { semantic: false, complete: false, naturalWidth: 0, naturalHeight: 0 },
        { semantic: false, complete: false, naturalWidth: 0, naturalHeight: 0 }
    ], {
        containerWidth: 820,
        viewportWidth: 1280,
        initialLayout: 'grid'
    });

    assert.equal(set.getAttribute('data-void-photo-layout'), 'grid');

    figures.forEach(({ image }) => {
        image.complete = true;
        image.naturalWidth = 1220;
        image.naturalHeight = 2712;
        image.dispatch('load');
    });

    assert.equal(window.animationFrames.size, 1, 'parallel image loads coalesce into one relayout frame');
    window.flushAnimationFrames();

    assert.equal(set.getAttribute('data-void-photo-layout'), 'rows');
    assert.equal(set.hasAttribute('data-void-photo-grid'), false);
    assert.equal(set.children.length, 1);
    assert.equal(set.children[0].className, 'void-photo-row is-centered');

    context.VOID_PhotoSets.destroy();
});

test('PhotoSets shares one ResizeObserver, skips unchanged widths and pre-hydrated semantic figures, and upgrades legacy strip DOM', () => {
    const { context, resizeObservers, window } = loadVoid({ resizeObserver: true });
    const root = new FakeElement('main');
    const legacySet = new FakeElement('div');
    const items = [
        { width: 1220, height: 2712, caption: '一' },
        { width: 1220, height: 2712, caption: '二' },
        { width: 1220, height: 2712, caption: '三' }
    ];
    let applySizeCalls = 0;

    legacySet.setAttribute('data-void-photo-set', '');
    legacySet.setAttribute('data-void-photo-layout', 'strip');
    legacySet.clientWidth = 820;
    items.forEach((item) => {
        const fig = new FakeElement('figure');
        const img = new FakeElement('img');
        const cap = new FakeElement('figcaption');
        fig.setAttribute('data-void-image-item', '');
        fig.setAttribute('data-void-image-width', String(item.width));
        fig.setAttribute('data-void-image-height', String(item.height));
        fig.style.setProperty('--void-image-ratio', String(item.width / item.height));
        img.setAttribute('data-void-image-content', '');
        img.setAttribute('width', String(item.width));
        img.setAttribute('height', String(item.height));
        cap.textContent = item.caption;
        fig.appendChild(img);
        fig.appendChild(cap);
        legacySet.appendChild(fig);
    });
    root.appendChild(legacySet);

    const originalApply = context.VOID_Content.applyFigureSize;
    context.VOID_Content.applyFigureSize = (...args) => {
        applySizeCalls += 1;
        return originalApply.apply(context.VOID_Content, args);
    };

    context.VOID_PhotoSets.init(root);
    assert.equal(applySizeCalls, 0, 'pre-hydrated semantic figures must skip applyFigureSize');
    assert.equal(legacySet.getAttribute('data-void-photo-layout'), 'rows');
    assert.equal(resizeObservers.length, 1);
    assert.deepEqual(resizeObservers[0].observed, [legacySet]);
    assert.equal(window.listenerCount('resize'), 0);

    resizeObservers[0].trigger([{ target: legacySet, contentRect: { width: 820 } }]);
    assert.equal(window.animationFrames.size, 0, 'unchanged width must not schedule relayout');

    legacySet.clientWidth = 350;
    window.innerWidth = 390;
    resizeObservers[0].trigger([{ target: legacySet, contentRect: { width: 350 } }]);
    assert.equal(window.animationFrames.size, 1);
    window.flushAnimationFrames();
    assert.equal(legacySet.styleValues.get('--void-photo-gap'), '4px');
    assert.equal(legacySet.children[0].className, 'void-photo-row');

    context.VOID_PhotoSets.destroy();
    assert.equal(resizeObservers[0].disconnected, true);
    assert.equal(window.animationFrames.size, 0);
});

test('collapsed zero-width rows sets stay direct until ResizeObserver reveals non-zero width', () => {
    const { context, resizeObservers, set, window } = createPhotoSetFixture([
        { width: 1220, height: 2712, caption: '折叠图 1' },
        { width: 1220, height: 2712, caption: '折叠图 2' }
    ], {
        containerWidth: 0,
        viewportWidth: 1280,
        resizeObserver: true
    });

    assert.equal(set.getAttribute('data-void-photo-layout'), 'rows');
    assert.equal(set.children.length, 2);
    assert.equal(set.children[0].tagName, 'FIGURE');

    set.clientWidth = 820;
    resizeObservers[0].trigger([{ target: set, contentRect: { width: 820 } }]);
    window.flushAnimationFrames();
    assert.equal(set.children.length, 1);
    assert.equal(set.children[0].className, 'void-photo-row is-centered');

    context.VOID_PhotoSets.destroy();
});

test('theme external-link parsing excludes generated image links', () => {
    const source = readVoidModule('content');
    assert.match(source, /:not\(\.void-image-link\)/);
});

test('ordinary image styles preserve declared display dimensions and stable aspect ratio', () => {
    const styles = fs.readFileSync(path.resolve(__dirname, '../../assets/parts/_article.scss'), 'utf8');
    const ordinaryImageRule = styles.match(
        /img\[data-void-image-content\] \{[\s\S]*?\n\s*\}/
    );

    assert.ok(ordinaryImageRule);
    assert.doesNotMatch(ordinaryImageRule[0], /width: auto;/);
    assert.match(ordinaryImageRule[0], /max-width: 100%;/);
    assert.match(ordinaryImageRule[0], /height: auto;/);
    assert.match(ordinaryImageRule[0], /max-height: min\(78svh, 680px\);/);
    assert.match(ordinaryImageRule[0], /aspect-ratio: var\(--void-image-ratio\);/);
});

test('photo-set styles remove horizontal strips and implement adaptive rows and grid collage', () => {
    const styles = fs.readFileSync(path.resolve(__dirname, '../../assets/parts/_article.scss'), 'utf8');
    const photoSetsSource = readVoidModule('photo-sets');
    const compiled = sass.compile(path.resolve(__dirname, '../../assets/VOID.scss'), {
        loadPaths: [path.resolve(__dirname, '../../assets')],
        style: 'expanded'
    }).css;

    assert.doesNotMatch(styles, /void-photo-strip|data-void-photo-layout="strip"|data-void-photo-layout="pair"|scroll-snap-type:\s*x|overflow-x:\s*auto/);
    assert.doesNotMatch(styles, /calc\(100% \+ 40px\);\s*\n\s*margin-left:\s*-20px;/);
    assert.doesNotMatch(photoSetsSource, /pointerdown|setPointerCapture|addEventListener\(['"](?:wheel|mousewheel|scroll)/);

    assert.match(styles, /&\[data-void-photo-layout="rows"\][\s\S]*\.void-photo-row[\s\S]*object-fit: contain;/);
    assert.match(styles, /&\[data-void-photo-layout="grid"\][\s\S]*object-fit: cover;/);
    assert.match(styles, /&\[data-void-photo-layout="rows"\][\s\S]*\[data-void-image-zoom\]:focus-visible[\s\S]*outline-offset: -3px;/);
    assert.match(styles, /&\[data-void-photo-layout="grid"\][\s\S]*\[data-void-image-zoom\]:focus-visible[\s\S]*outline-offset: -3px;/);
    assert.match(styles, /&\[data-void-photo-grid="3-left"\][\s\S]*&\[data-void-photo-grid="3-right"\][\s\S]*&\[data-void-photo-grid="3-top"\][\s\S]*&\[data-void-photo-grid="3-cols"\]/);
    assert.match(styles, /&\[data-void-photo-grid="multi"\][\s\S]*\.void-photo-grid-row/);
    assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*transform: none;/);
    assert.match(compiled, /article \.photos\.large[\s\S]*width:\s*1024px;/);
    assert.match(compiled, /\.sidebar-show article \.photos[\s\S]*width:\s*100%\s*!important;/);
    assert.match(
        fs.readFileSync(path.resolve(__dirname, '../../assets/parts/_image-experience.scss'), 'utf8'),
        /\.void-image-link\[data-void-image-zoom\][\s\S]*&:focus-visible[\s\S]*outline: 2px solid \$highlightColor;/
    );
});

test('PhotoSwipe adapter only overrides explicit VOID integration options', () => {
    const regular = loadVoid();
    const options = regular.context.VOID_PhotoSwipe.__test.getOptions();
    const nativeOptionNames = [
        'allowPanToNext',
        'closeOnVerticalDrag',
        'pinchToClose',
        'wheelToZoom',
        'loop',
        'imageClickAction',
        'tapAction',
        'doubleTapAction',
        'bgClickAction',
        'clickToCloseNonZoomable',
        'secondaryZoomLevel',
        'showAnimationDuration',
        'hideAnimationDuration',
        'zoomAnimationDuration',
        'easing'
    ];

    assert.equal(options.pswpModule, regular.window.PhotoSwipe);
    assert.equal(options.mainClass, 'void-photoswipe');
    assert.equal(options.bgOpacity, 1);
    assert.equal(options.returnFocus, false);
    assert.equal(typeof options.paddingFn, 'function');
    assert.equal(options.closeTitle, '关闭图片预览');
    assert.equal(options.zoomTitle, '切换图片缩放');
    assert.equal(options.arrowPrevTitle, '上一张图片');
    assert.equal(options.arrowNextTitle, '下一张图片');
    assert.equal(options.errorMsg, '图片加载失败');
    nativeOptionNames.forEach((name) => {
        assert.equal(Object.prototype.hasOwnProperty.call(options, name), false, name);
    });
});

test('PhotoSwipe padding combines responsive spacing with valid safe-area insets', () => {
    const { context, window } = loadVoid();
    const photoSwipeRoot = new FakeElement('div');
    window.pswp = { element: photoSwipeRoot };

    assert.deepEqual(
        { ...context.VOID_PhotoSwipe.__test.getPadding({ x: 1280, y: 800 }) },
        { top: 24, right: 24, bottom: 24, left: 24 }
    );
    assert.deepEqual(
        { ...context.VOID_PhotoSwipe.__test.getPadding({ x: 390, y: 844 }) },
        { top: 16, right: 12, bottom: 16, left: 12 }
    );

    photoSwipeRoot.computedStyle = {
        '--void-pswp-safe-top': '47px',
        '--void-pswp-safe-right': '21.5px',
        '--void-pswp-safe-bottom': '34px',
        '--void-pswp-safe-left': 'invalid'
    };
    assert.deepEqual(
        { ...context.VOID_PhotoSwipe.__test.getPadding({ x: 390, y: 844 }) },
        { top: 47, right: 21.5, bottom: 34, left: 12 }
    );

    photoSwipeRoot.computedStyle = {
        '--void-pswp-safe-top': '-10px',
        '--void-pswp-safe-right': 'NaN',
        '--void-pswp-safe-bottom': '',
        '--void-pswp-safe-left': '-0.5px'
    };
    assert.deepEqual(
        { ...context.VOID_PhotoSwipe.__test.getPadding({ x: 390, y: 844 }) },
        { top: 16, right: 12, bottom: 16, left: 12 }
    );

    let computedStyleCalls = 0;
    const origGetComputedStyle = window.getComputedStyle.bind(window);
    window.getComputedStyle = (el) => {
        computedStyleCalls += 1;
        return origGetComputedStyle(el);
    };
    context.VOID_PhotoSwipe.__test.getPadding({ x: 390, y: 844 });
    assert.equal(computedStyleCalls, 1, 'getPadding must call getComputedStyle only once');
});

test('PhotoSwipe keeps VOID Space and Enter closing without overriding viewer controls', () => {
    const { context, document } = loadVoid();
    const root = new FakeElement('main');
    const article = new FakeElement('article');
    const source = createSource(article);
    const viewer = new FakeElement('div');
    const viewerImage = new FakeElement('img');
    const closeButton = new FakeElement('button');
    root.appendChild(article);
    viewer.appendChild(viewerImage);
    viewer.appendChild(closeButton);
    document.body.appendChild(viewer);
    document.root = root;
    context.VOID_PhotoSwipe.init(root);

    const lightbox = FakePhotoSwipeLightbox.instances[0];
    let closeCount = 0;
    lightbox.pswp = {
        close() {
            closeCount += 1;
        },
        element: viewer
    };

    for (const [key, target] of [[' ', source.link], ['Spacebar', viewerImage], ['Enter', viewer]]) {
        const originalEvent = preventableEvent({ key, target });
        const photoSwipeEvent = preventableEvent({ originalEvent });
        lightbox.emit('keydown', photoSwipeEvent);
        assert.equal(originalEvent.defaultPrevented, true, key);
        assert.equal(photoSwipeEvent.defaultPrevented, true, key);
    }
    assert.equal(closeCount, 3);

    for (const key of [' ', 'Enter']) {
        const originalEvent = preventableEvent({ key, target: closeButton });
        const photoSwipeEvent = preventableEvent({ originalEvent });
        lightbox.emit('keydown', photoSwipeEvent);
        assert.equal(originalEvent.defaultPrevented, false, key);
        assert.equal(photoSwipeEvent.defaultPrevented, false, key);
    }
    assert.equal(closeCount, 3);

    const modifiedEvent = preventableEvent({ ctrlKey: true, key: ' ', target: viewerImage });
    lightbox.emit('keydown', preventableEvent({ originalEvent: modifiedEvent }));
    assert.equal(modifiedEvent.defaultPrevented, false);
    assert.equal(closeCount, 3);
});

test('PhotoSwipe adapter groups article images and preserves item dimensions, alt, and crop data', () => {
    const { context, document } = loadVoid();
    const root = new FakeElement('main');
    const firstArticle = new FakeElement('article');
    const secondArticle = new FakeElement('article');
    const first = createSource(firstArticle, {
        alt: '第一张',
        height: 145,
        href: '/first.jpg',
        naturalHeight: 582,
        naturalWidth: 600,
        objectFit: 'cover',
        rect: { left: 20, top: 30, width: 150, height: 145 },
        width: 150
    });
    const hidden = createSource(firstArticle, {
        alt: '隐藏图片',
        height: 1600,
        href: '/hidden.jpg',
        lazySource: '/hidden-thumb.jpg',
        previewSource: '',
        width: 900
    });
    const other = createSource(secondArticle, { href: '/other-article.jpg' });
    root.appendChild(firstArticle);
    root.appendChild(secondArticle);
    document.root = root;
    context.VOID_PhotoSwipe.init(root);

    const dataSource = context.VOID_PhotoSwipe.__test.getDataSource(first.link);
    assert.equal(context.VOID_PhotoSwipe.__test.getGroupElement(first.link), firstArticle);
    assert.equal(dataSource.index, 0);
    assert.equal(dataSource.items.length, 2);
    assert.equal(dataSource.items[0].src, '/first.jpg');
    assert.equal(dataSource.items[0].width, 600);
    assert.equal(dataSource.items[0].height, 582);
    assert.equal(dataSource.items[0].alt, '第一张');
    assert.equal(dataSource.items[0].element, first.link);
    assert.equal(dataSource.items[0].thumbCropped, true);
    assert.equal(dataSource.items[1].src, '/hidden.jpg');
    assert.equal(dataSource.items[1].msrc, undefined);
    assert.equal(hidden.image.getAttribute('src'), '');
    assert.equal(hidden.image.getAttribute('data-src'), '/hidden-thumb.jpg');
    assert.equal(dataSource.items.some((item) => item.element === other.link), false);
});

test('PhotoSwipe temporarily uses display dimensions until the original image loads', () => {
    const { context } = loadVoid();
    const root = new FakeElement('article');
    const source = createSource(root, {
        complete: false,
        height: 145,
        naturalHeight: 0,
        naturalWidth: 0,
        width: 150
    });

    const itemData = context.VOID_PhotoSwipe.__test.getItemData(source.link);
    assert.equal(itemData.width, 150);
    assert.equal(itemData.height, 145);
});

test('PhotoSwipe replaces fallback dimensions after its original image loads', () => {
    const { context, document } = loadVoid();
    const root = new FakeElement('main');
    const article = new FakeElement('article');
    const source = createSource(article, {
        complete: false,
        height: 145,
        naturalHeight: 0,
        naturalWidth: 0,
        width: 150
    });
    root.appendChild(article);
    document.root = root;
    context.VOID_PhotoSwipe.init(root);

    const lightbox = FakePhotoSwipeLightbox.instances[0];
    const itemData = context.VOID_PhotoSwipe.__test.getItemData(source.link);
    const originalImage = new FakeElement('img');
    const calls = [];
    originalImage.naturalWidth = 600;
    originalImage.naturalHeight = 582;
    const content = {
        data: itemData,
        element: originalImage,
        height: 145,
        slide: null,
        width: 150
    };
    const slide = {
        applyCurrentZoomPan() { calls.push('applyCurrentZoomPan'); },
        calculateSize() { calls.push('calculateSize'); },
        content,
        currentResolution: 1,
        data: itemData,
        height: 145,
        isActive: true,
        updateContentSize(force) { calls.push(['updateContentSize', force]); },
        width: 150,
        zoomAndPanToInitial() { calls.push('zoomAndPanToInitial'); }
    };
    content.slide = slide;

    lightbox.emit('contentAppendImage', { content });

    assert.equal(itemData.width, 600);
    assert.equal(itemData.height, 582);
    assert.equal(itemData.w, 600);
    assert.equal(itemData.h, 582);
    assert.equal(content.width, 600);
    assert.equal(content.height, 582);
    assert.equal(slide.width, 600);
    assert.equal(slide.height, 582);
    assert.equal(slide.currentResolution, 0);
    assert.deepEqual(calls, [
        'calculateSize',
        'zoomAndPanToInitial',
        ['updateContentSize', true],
        'applyCurrentZoomPan'
    ]);

    lightbox.emit('loadComplete', { content, slide });
    assert.equal(calls.length, 4);
});

test('PhotoSwipe adapter keeps Gallery sets separate inside one article', () => {
    const { context, document } = loadVoid();
    const root = new FakeElement('main');
    const article = new FakeElement('article');
    const firstSet = new FakeElement('div');
    const secondSet = new FakeElement('div');
    firstSet.setAttribute('data-void-gallery-set', '');
    secondSet.setAttribute('data-void-gallery-set', '');
    const first = createSource(firstSet, { href: '/gallery-1.jpg' });
    const second = createSource(firstSet, { href: '/gallery-2.jpg' });
    const third = createSource(secondSet, { href: '/gallery-3.jpg' });
    article.appendChild(firstSet);
    article.appendChild(secondSet);
    root.appendChild(article);
    document.root = root;
    context.VOID_PhotoSwipe.init(root);

    const firstDataSource = context.VOID_PhotoSwipe.__test.getDataSource(second.link);
    const secondDataSource = context.VOID_PhotoSwipe.__test.getDataSource(third.link);
    assert.equal(context.VOID_PhotoSwipe.__test.getGroupElement(first.link), firstSet);
    assert.equal(firstDataSource.index, 1);
    assert.deepEqual(Array.from(firstDataSource.items, (item) => item.src), [
        '/gallery-1.jpg',
        '/gallery-2.jpg'
    ]);
    assert.deepEqual(Array.from(secondDataSource.items, (item) => item.src), ['/gallery-3.jpg']);
});

test('PhotoSwipe adapter init and destroy are idempotent across PJAX reconstruction', () => {
    const { context, document } = loadVoid();
    const root = new FakeElement('main');
    const article = new FakeElement('article');
    const source = createSource(article);
    root.appendChild(article);
    document.root = root;

    context.VOID_PhotoSwipe.init(root);
    const firstLightbox = FakePhotoSwipeLightbox.instances[0];
    context.VOID_PhotoSwipe.init(root);
    const secondLightbox = FakePhotoSwipeLightbox.instances[1];
    assert.equal(firstLightbox.destroyCount, 1);
    assert.equal(secondLightbox.initCount, 1);
    assert.equal(root.listenerCount('click'), 1);

    const click = preventableEvent({ clientX: 120, clientY: 80, target: source.image });
    root.dispatch('click', click);
    assert.equal(click.defaultPrevented, true);
    assert.equal(secondLightbox.openCalls.length, 1);
    assert.equal(secondLightbox.openCalls[0].index, 0);
    assert.equal(secondLightbox.openCalls[0].initialPoint.x, 120);
    assert.equal(secondLightbox.openCalls[0].initialPoint.y, 80);

    document.activeElement = document.body;
    secondLightbox.emit('destroy');
    secondLightbox.emit('destroy');
    assert.equal(document.activeElement, source.link);
    assert.equal(source.link.focusCount, 1);

    context.VOID_PhotoSwipe.destroy();
    context.VOID_PhotoSwipe.destroy();
    assert.equal(secondLightbox.destroyCount, 1);
    assert.equal(root.listenerCount('click'), 0);
});

test('PhotoSwipe avoids duplicate item calculation, short-circuits cover crop, and skips hidden rows', () => {
    const { context, document, window } = loadVoid();
    const root = new FakeElement('main');
    const article = new FakeElement('article');
    const visible = createSource(article, {
        href: '/cover.jpg',
        objectFit: 'cover'
    });
    const hiddenRow = new FakeElement('div');
    hiddenRow.hidden = true;
    hiddenRow.setAttribute('hidden', '');
    const hiddenSource = createSource(hiddenRow, { href: '/hidden-row.jpg' });
    article.appendChild(hiddenRow);
    root.appendChild(article);
    document.root = root;

    let visibleRectCalls = 0;
    visible.image.getBoundingClientRect = () => {
        visibleRectCalls += 1;
        return { left: 0, top: 0, width: 100, height: 100 };
    };
    let hiddenRectCalls = 0;
    hiddenSource.image.getBoundingClientRect = () => {
        hiddenRectCalls += 1;
        return { left: 0, top: 0, width: 0, height: 0 };
    };
    let hiddenStyleCalls = 0;
    const origStyle = window.getComputedStyle.bind(window);
    window.getComputedStyle = (el) => {
        if (el === hiddenSource.image) {
            hiddenStyleCalls += 1;
        }
        return origStyle(el);
    };

    context.VOID_PhotoSwipe.init(root);
    let itemDataCallsForClicked = 0;
    const origGetItemData = context.VOID_PhotoSwipe.getItemData.bind(context.VOID_PhotoSwipe);
    context.VOID_PhotoSwipe.getItemData = (link, options) => {
        if (link === visible.link) {
            itemDataCallsForClicked += 1;
        }
        return origGetItemData(link, options);
    };

    const click = preventableEvent({ clientX: 50, clientY: 60, target: visible.image });
    root.dispatch('click', click);
    assert.equal(click.defaultPrevented, true);
    assert.equal(itemDataCallsForClicked, 1, 'clicked link item data must be built once');
    assert.equal(visibleRectCalls, 0, 'objectFit cover must short-circuit before getBoundingClientRect');
    assert.equal(hiddenRectCalls, 0, 'hidden row images must skip getBoundingClientRect');
    assert.equal(hiddenStyleCalls, 0, 'hidden row images must skip getComputedStyle');
    context.VOID_PhotoSwipe.destroy();
});

test('PhotoSwipe adapter leaves modified, alternate-target, and invalid image links native', () => {
    const { context, document } = loadVoid();
    const root = new FakeElement('main');
    const article = new FakeElement('article');
    const source = createSource(article);
    root.appendChild(article);
    document.root = root;
    context.VOID_PhotoSwipe.init(root);
    const lightbox = FakePhotoSwipeLightbox.instances[0];

    for (const eventOptions of [
        { ctrlKey: true },
        { metaKey: true },
        { shiftKey: true },
        { altKey: true },
        { button: 1 }
    ]) {
        const click = preventableEvent({ ...eventOptions, target: source.image });
        root.dispatch('click', click);
        assert.equal(click.defaultPrevented, false);
    }

    source.link.setAttribute('target', '_blank');
    const blankClick = preventableEvent({ target: source.image });
    root.dispatch('click', blankClick);
    assert.equal(blankClick.defaultPrevented, false);
    source.link.removeAttribute('target');

    source.figure.removeAttribute('data-void-image-width');
    source.figure.removeAttribute('data-void-image-height');
    source.image.removeAttribute('width');
    source.image.removeAttribute('height');
    source.image.naturalWidth = 0;
    source.image.naturalHeight = 0;
    const missingDimensionsClick = preventableEvent({ target: source.image });
    root.dispatch('click', missingDimensionsClick);
    assert.equal(missingDimensionsClick.defaultPrevented, false);
    assert.equal(lightbox.openCalls.length, 0);
});

test('reward image button closes by click or keyboard while preserving its scroll lock', () => {
    const { context, document, window } = loadVoid();
    const root = new FakeElement('main');
    const { closeButton, content, dialog, rewardImage, trigger } = createRewardSource(root, document);
    document.root = root;
    document.body.classList.add('sidebar-show');

    context.VOID_RewardDialog.init(root);
    context.VOID_RewardDialog.init(root);
    assert.equal(trigger.listenerCount('click'), 1);
    assert.equal(closeButton.listenerCount('click'), 1);
    assert.equal(closeButton.listenerCount('keydown'), 0);
    assert.equal(closeButton.contains(rewardImage), true);
    assert.equal(closeButton.getAttribute('data-void-reward-close'), '');
    assert.equal(closeButton.getAttribute('aria-label'), '关闭赞赏二维码');

    const modifiedClick = preventableEvent({ ctrlKey: true, target: trigger });
    trigger.dispatch('click', modifiedClick);
    assert.equal(modifiedClick.defaultPrevented, false);
    assert.equal(dialog.open, false);

    const openClick = preventableEvent({ target: trigger });
    trigger.dispatch('click', openClick);
    assert.equal(openClick.defaultPrevented, true);
    assert.equal(dialog.open, true);
    assert.equal(closeButton.focusCount, 1);
    assert.equal(closeButton.focusCalls[0] && closeButton.focusCalls[0].preventScroll, true);
    assert.equal(document.activeElement, closeButton);
    assert.equal(document.body.classList.contains('void-dialog-open'), true);
    assert.equal(document.body.classList.contains('sidebar-show'), true);

    window.setScrollY(120);
    window.advanceTime(500);
    assert.equal(dialog.open, true);
    assert.equal(document.body.classList.contains('void-dialog-open'), true);

    dialog.dispatch('click', { target: content });
    assert.equal(dialog.open, false);

    trigger.dispatch('click', preventableEvent({ target: trigger }));
    closeButton.dispatch('click', { target: rewardImage });
    assert.equal(dialog.open, false);
    assert.equal(trigger.focusCount, 2);
    assert.equal(trigger.focusCalls[0].preventScroll, true);
    assert.equal(document.activeElement, trigger);
    assert.equal(document.body.classList.contains('void-dialog-open'), false);
    assert.equal(document.body.classList.contains('sidebar-show'), true);

    for (const key of ['Enter', ' ']) {
        trigger.dispatch('click', preventableEvent({ target: trigger }));
        closeButton.keyboardActivate(key);
        assert.equal(dialog.open, false);
    }

    trigger.dispatch('click', preventableEvent({ target: trigger }));
    dialog.dispatch('click', { target: dialog });
    assert.equal(dialog.open, false);

    trigger.dispatch('click', preventableEvent({ target: trigger }));
    const cancelEvent = preventableEvent({ target: dialog });
    dialog.dispatch('cancel', cancelEvent);
    assert.equal(cancelEvent.defaultPrevented, true);
    assert.equal(dialog.open, false);
    assert.equal(trigger.focusCount, 6);
    assert.equal(document.body.classList.contains('sidebar-show'), true);
});

test('reward dialog fallback preserves the real target-blank link', () => {
    for (const dialogMode of ['unsupported', 'throw']) {
        const { context, document } = loadVoid({ dialogMode });
        const root = new FakeElement('main');
        const { trigger } = createRewardSource(root, document);
        document.root = root;
        context.VOID_RewardDialog.init(root);

        const click = preventableEvent({ target: trigger });
        trigger.dispatch('click', click);
        assert.equal(click.defaultPrevented, false);
        assert.equal(trigger.getAttribute('target'), '_blank');
        assert.equal(document.body.classList.contains('void-dialog-open'), false);
    }
});

test('reward template makes the QR image the semantic close button', () => {
    const template = fs.readFileSync(path.resolve(__dirname, '../../includes/main.php'), 'utf8');
    const dialogStart = template.indexOf('<dialog class="void-reward-dialog"');
    const dialogEnd = template.indexOf('</dialog>', dialogStart);
    const rewardMarkup = template.slice(dialogStart, dialogEnd + '</dialog>'.length);

    assert.match(
        rewardMarkup,
        /<button(?=[^>]*data-void-reward-close)[^>]*>[\s\S]*?<img[\s\S]*?alt=""[\s\S]*?>[\s\S]*?<\/button>/
    );
    assert.doesNotMatch(rewardMarkup, /void-dialog-close/);
});

test('reward dialog has independent scroll ownership and PJAX-safe teardown', () => {
    const { context, document } = loadVoid();
    const root = new FakeElement('main');
    const { closeButton, dialog, trigger } = createRewardSource(root, document);
    document.root = root;
    context.VOID_RewardDialog.init(root);

    context.VOID_DialogScrollLock.lock('other-dialog');
    trigger.dispatch('click', preventableEvent({ target: trigger }));
    context.VOID_RewardDialog.destroy();
    context.VOID_RewardDialog.destroy();
    assert.equal(trigger.focusCount, 0);
    assert.equal(trigger.listenerCount('click'), 0);
    assert.equal(closeButton.listenerCount('click'), 0);
    assert.equal(dialog.listenerCount('click'), 0);
    assert.equal(dialog.listenerCount('cancel'), 0);
    assert.equal(dialog.listenerCount('close'), 0);
    assert.equal(document.body.classList.contains('void-dialog-open'), true);

    context.VOID_DialogScrollLock.unlock('other-dialog');
    assert.equal(document.body.classList.contains('void-dialog-open'), false);
});

test('PhotoSwipe 5.4.4 assets, license, build order, and adapter boundary are fixed', () => {
    const repositoryRoot = path.resolve(__dirname, '../..');
    const runtimeSource = readVoidSource();
    const packageSource = fs.readFileSync(path.join(repositoryRoot, 'package.json'), 'utf8');
    const gulpSource = fs.readFileSync(path.join(repositoryRoot, 'gulpfile.js'), 'utf8');
    const viewerStyles = fs.readFileSync(
        path.join(repositoryRoot, 'assets/parts/_image-experience.scss'),
        'utf8'
    );
    const photoSwipeRoot = path.join(repositoryRoot, 'assets/libs/photoswipe');
    const coreSource = fs.readFileSync(path.join(photoSwipeRoot, 'photoswipe.umd.min.js'), 'utf8');
    const lightboxSource = fs.readFileSync(
        path.join(photoSwipeRoot, 'photoswipe-lightbox.umd.min.js'),
        'utf8'
    );
    const cssSource = fs.readFileSync(path.join(photoSwipeRoot, 'photoswipe.css'), 'utf8');
    const licenseSource = fs.readFileSync(path.join(photoSwipeRoot, 'LICENSE'), 'utf8');
    const vendorDocument = new FakeDocument();
    const vendorWindow = new FakeWindow(vendorDocument);
    const vendorNavigator = { maxTouchPoints: 2, userAgent: '', vendor: '' };
    const vendorContext = {
        document: vendorDocument,
        navigator: vendorNavigator,
        window: vendorWindow
    };
    vendorWindow.navigator = vendorNavigator;
    vendorWindow.PointerEvent = function PointerEvent() {};

    assert.equal(fs.existsSync(path.join(repositoryRoot, 'assets/libs/fancybox')), false);
    assert.doesNotMatch(runtimeSource, /configureFancybox|data-fancybox|jQuery\.fancybox/);
    assert.doesNotMatch(runtimeSource, /VOID_ImageZoom|scrollThreshold|requestScrollClose/);
    assert.match(runtimeSource, /var VOID_PhotoSwipe/);
    assert.doesNotMatch(packageSource, /photoswipe|zoom\.js|fancybox/i);
    assert.match(coreSource, /PhotoSwipe 5\.4\.4/);
    assert.match(lightboxSource, /PhotoSwipe Lightbox 5\.4\.4/);
    assert.match(cssSource, /PhotoSwipe main CSS/);
    assert.match(licenseSource, /MIT License/);
    vm.runInNewContext(coreSource, vendorContext);
    vm.runInNewContext(lightboxSource, vendorContext);
    assert.equal(typeof vendorContext.PhotoSwipe, 'function');
    assert.equal(typeof vendorContext.PhotoSwipeLightbox, 'function');
    const photoSwipe = new vendorContext.PhotoSwipe();
    assert.equal(photoSwipe.options.allowPanToNext, true);
    assert.equal(photoSwipe.options.pinchToClose, true);
    assert.equal(photoSwipe.options.loop, true);
    assert.equal(photoSwipe.options.imageClickAction, 'zoom-or-close');
    assert.equal(photoSwipe.options.tapAction, 'toggle-controls');
    assert.equal(photoSwipe.options.doubleTapAction, 'zoom');
    assert.equal(photoSwipe.options.clickToCloseNonZoomable, true);
    assert.equal(photoSwipe.options.showAnimationDuration, 333);
    assert.equal(photoSwipe.options.hideAnimationDuration, 333);
    assert.equal(photoSwipe.options.zoomAnimationDuration, 333);
    assert.equal(new vendorContext.PhotoSwipe({ dataSource: [{}, {}] }).canLoop(), false);
    assert.equal(new vendorContext.PhotoSwipe({ dataSource: [{}, {}, {}] }).canLoop(), true);
    vendorWindow.reducedMotion = true;
    const reducedPhotoSwipe = new vendorContext.PhotoSwipe();
    assert.equal(reducedPhotoSwipe.options.showHideAnimationType, 'none');
    assert.equal(reducedPhotoSwipe.options.zoomAnimationDuration, 0);
    assert.match(
        coreSource,
        /allowPanToNext:!0[\s\S]*loop:!0[\s\S]*pinchToClose:!0[\s\S]*hideAnimationDuration:333[\s\S]*showAnimationDuration:333[\s\S]*zoomAnimationDuration:333/
    );
    assert.match(
        coreSource,
        /clickToCloseNonZoomable:!0[\s\S]*imageClickAction:"zoom-or-close"[\s\S]*bgClickAction:"close"[\s\S]*tapAction:"toggle-controls"[\s\S]*doubleTapAction:"zoom"/
    );
    assert.match(coreSource, /Math\.min\(1,3\*this\.fit\)/);
    assert.match(coreSource, />4e3/);
    assert.match(coreSource, /canLoop\(\)\{return this\.options\.loop&&this\.getNumItems\(\)>2\}/);
    assert.ok(
        gulpSource.indexOf("'./assets/libs/photoswipe/photoswipe.umd.min.js'")
            < gulpSource.indexOf("'./assets/libs/photoswipe/photoswipe-lightbox.umd.min.js'"),
        'PhotoSwipe core must be bundled before PhotoSwipeLightbox'
    );
    assert.match(gulpSource, /\.\/assets\/libs\/photoswipe\/LICENSE/);
    assert.match(viewerStyles, /\.void-photoswipe\s*\{/);
    assert.match(viewerStyles, /\.theme-dark \.void-photoswipe\s*\{/);
    assert.doesNotMatch(viewerStyles, /--pswp-root-z-index/);
    assert.match(viewerStyles, /--void-pswp-safe-top: env\(safe-area-inset-top, 0px\);/);
    assert.match(viewerStyles, /--void-pswp-safe-right: env\(safe-area-inset-right, 0px\);/);
    assert.match(viewerStyles, /--void-pswp-safe-bottom: env\(safe-area-inset-bottom, 0px\);/);
    assert.match(viewerStyles, /--void-pswp-safe-left: env\(safe-area-inset-left, 0px\);/);
    assert.match(viewerStyles, /\.pswp__top-bar[\s\S]*top: var\(--void-pswp-safe-top\);/);
    assert.match(viewerStyles, /\.pswp__button--arrow--prev[\s\S]*left: var\(--void-pswp-safe-left\);/);
    assert.match(viewerStyles, /\.pswp__button--arrow--next[\s\S]*right: var\(--void-pswp-safe-right\);/);
    assert.doesNotMatch(viewerStyles, /void-image-zoom-(?:overlay|stage|source)/);
});
