/* global __dirname */

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const sass = require('sass');
const { readVoidModule } = require('./helpers/void-source.cjs');

const animatedImagesSource = readVoidModule('animated-images');
const root = path.resolve(__dirname, '../..');
const compiledCss = sass.compile(path.join(root, 'assets/VOID.scss'), {
    style: 'expanded'
}).css;

function createEnvironment() {
    const observers = [];
    const timers = new Map();
    const loadedImages = [];
    let nextTimerId = 1;

    class Element {
        constructor(tagName) {
            this.nodeType = 1;
            this.tagName = String(tagName || 'div').toUpperCase();
            this.childNodes = [];
            this.parentNode = null;
            this.attributes = new Map();
            this.listeners = new Map();
            this.className = '';
            this.textContent = '';
        }

        appendChild(child) {
            if (child.parentNode) {
                child.parentNode.removeChild(child);
            }
            child.parentNode = this;
            this.childNodes.push(child);
            return child;
        }

        removeChild(child) {
            const index = this.childNodes.indexOf(child);
            if (index !== -1) {
                this.childNodes.splice(index, 1);
                child.parentNode = null;
            }
            return child;
        }

        setAttribute(name, value) {
            const str = String(value);
            this.attributes.set(name, str);
            if (name === 'class') {
                this.className = str;
            }
        }

        getAttribute(name) {
            if (name === 'class') {
                return this.className || null;
            }
            return this.attributes.has(name) ? this.attributes.get(name) : null;
        }

        hasAttribute(name) {
            return this.attributes.has(name);
        }

        removeAttribute(name) {
            this.attributes.delete(name);
            if (name === 'class') {
                this.className = '';
            }
        }

        addEventListener(type, handler) {
            const list = this.listeners.get(type) || [];
            list.push(handler);
            this.listeners.set(type, list);
        }

        removeEventListener(type, handler) {
            const list = this.listeners.get(type) || [];
            this.listeners.set(type, list.filter((item) => item !== handler));
        }

        dispatchEvent(event) {
            event.target = event.target || this;
            event.preventDefault = event.preventDefault || function () {
                event.defaultPrevented = true;
            };
            event.stopPropagation = event.stopPropagation || function () {
                event.propagationStopped = true;
            };
            (this.listeners.get(event.type) || []).slice().forEach((handler) => handler.call(this, event));
            return !event.defaultPrevented;
        }

        matches(selector) {
            const classes = this.className.split(/\s+/).filter(Boolean);
            if (selector === 'figure[data-void-animated-image]') {
                return this.tagName === 'FIGURE' && this.hasAttribute('data-void-animated-image');
            }
            if (selector === 'a.void-image-link') {
                return this.tagName === 'A' && classes.includes('void-image-link');
            }
            if (selector === 'img[data-void-animated-src]') {
                return this.tagName === 'IMG' && this.hasAttribute('data-void-animated-src');
            }
            if (selector === '.void-animated-toggle') {
                return classes.includes('void-animated-toggle');
            }
            if (selector === '.void-animated-badge') {
                return classes.includes('void-animated-badge');
            }
            if (selector === '.void-animated-toggle, .void-animated-badge') {
                return classes.includes('void-animated-toggle') || classes.includes('void-animated-badge');
            }
            if (selector === '[data-void-gallery]') {
                return this.hasAttribute('data-void-gallery');
            }
            if (selector === '[data-void-photo-set]') {
                return this.hasAttribute('data-void-photo-set');
            }
            if (selector === 'svg') {
                return this.tagName === 'SVG';
            }
            if (selector === 'polygon') {
                return this.tagName === 'POLYGON';
            }
            if (selector === 'rect') {
                return this.tagName === 'RECT';
            }
            return false;
        }

        closest(selector) {
            let current = this;
            while (current) {
                if (current.matches && current.matches(selector)) {
                    return current;
                }
                current = current.parentNode;
            }
            return null;
        }

        querySelectorAll(selector) {
            const results = [];
            const visit = (node) => {
                for (const child of node.childNodes) {
                    if (child.nodeType === 1) {
                        if (child.matches(selector)) {
                            results.push(child);
                        }
                        visit(child);
                    }
                }
            };
            visit(this);
            return results;
        }

        querySelector(selector) {
            return this.querySelectorAll(selector)[0] || null;
        }
    }

    class MockIntersectionObserver {
        constructor(callback, observerOptions) {
            this.callback = callback;
            this.options = observerOptions || {};
            this.observed = new Set();
            this.disconnected = false;
            observers.push(this);
        }

        observe(target) {
            this.observed.add(target);
        }

        disconnect() {
            this.disconnected = true;
            this.observed.clear();
        }

        trigger(target, isIntersecting) {
            this.callback([{ target, isIntersecting }]);
        }
    }

    class MockImage {
        constructor() {
            this._src = '';
            this.onload = null;
            this.onerror = null;
            loadedImages.push(this);
        }

        set src(value) {
            this._src = String(value);
        }

        get src() {
            return this._src;
        }
    }

    const rootContainer = new Element('div');
    rootContainer.setAttribute('id', 'pjax-container');

    const document = {
        createElement(tag) {
            return new Element(tag);
        },
        createElementNS(ns, tag) {
            const el = new Element(tag);
            el.namespaceURI = ns;
            return el;
        },
        getElementById(id) {
            return id === 'pjax-container' ? rootContainer : null;
        },
        querySelectorAll(selector) {
            return rootContainer.querySelectorAll(selector);
        }
    };

    const window = {
        Image: MockImage,
        IntersectionObserver: MockIntersectionObserver,
        setTimeout(fn, delay) {
            const id = nextTimerId++;
            timers.set(id, { fn, delay });
            return id;
        },
        clearTimeout(id) {
            timers.delete(id);
        }
    };

    const VOID_Util = {
        isPrimaryClick(event) {
            return !event.button && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
        }
    };

    const context = { document, window, VOID_Util };
    vm.runInNewContext(animatedImagesSource, context);

    function createAnimatedFigure({
        poster = 'https://static.himiku.com/2026/12/16/abc.poster.webp',
        animated = 'https://static.himiku.com/2026/12/16/abc.webp'
    } = {}) {
        const figure = document.createElement('figure');
        figure.setAttribute('data-void-image-item', '');
        figure.setAttribute('data-void-animated-image', '');
        const link = document.createElement('a');
        link.setAttribute('class', 'void-image-link');
        link.setAttribute('data-void-image-zoom', '');
        link.setAttribute('href', animated);
        const img = document.createElement('img');
        img.setAttribute('data-void-image-content', '');
        img.setAttribute('src', poster);
        img.setAttribute('data-void-poster-src', poster);
        img.setAttribute('data-void-animated-src', animated);
        link.appendChild(img);
        figure.appendChild(link);
        return { figure, link, img, poster, animated };
    }

    return {
        document,
        window,
        rootContainer,
        observers,
        timers,
        loadedImages,
        createAnimatedFigure,
        runAllTimers() {
            for (const [id, timer] of Array.from(timers.entries())) {
                timers.delete(id);
                timer.fn();
            }
        },
        animatedImages: context.VOID_AnimatedImages
    };
}

test('single article animated image mounts inline toggle + GIF badge, disables PhotoSwipe zoom, and toggles play/pause/off-screen reset', () => {
    const env = createEnvironment();
    const { figure, link, img, poster, animated } = env.createAnimatedFigure();
    env.rootContainer.appendChild(figure);

    env.animatedImages.init(env.rootContainer);

    assert.equal(figure.getAttribute('data-void-animated-mode'), 'inline');
    assert.equal(figure.getAttribute('data-void-animated-state'), 'paused');
    assert.equal(link.hasAttribute('data-void-image-zoom'), false, 'single animated image clicks play inline instead of opening PhotoSwipe');
    assert.equal(link.getAttribute('role'), 'button');
    assert.equal(link.getAttribute('aria-label'), '播放动图');
    assert.equal(link.getAttribute('aria-pressed'), 'false');
    const toggle = link.querySelector('.void-animated-toggle');
    assert.ok(toggle);
    assert.equal(toggle.querySelectorAll('svg').length, 3);
    assert.equal(toggle.querySelector('polygon').getAttribute('fill'), 'currentColor');
    assert.equal(toggle.querySelectorAll('rect').length, 2);
    assert.equal(link.querySelector('.void-animated-badge').textContent, 'GIF');
    assert.equal(env.loadedImages.length, 0, 'does not preload animated image before click');

    // Click starts preloading; after delay enters loading state.
    link.dispatchEvent({ type: 'click' });
    assert.equal(env.loadedImages.length, 1);
    assert.equal(env.loadedImages[0].src, animated);
    env.runAllTimers();
    assert.equal(figure.getAttribute('data-void-animated-state'), 'loading');

    // Preload completes -> swaps img src to animated image and enters playing state.
    env.loadedImages[0].onload();
    assert.equal(img.getAttribute('src'), animated);
    assert.equal(figure.getAttribute('data-void-animated-state'), 'playing');
    assert.equal(link.getAttribute('aria-pressed'), 'true');

    // Space key pauses and restores static poster frame.
    link.dispatchEvent({ type: 'keydown', key: ' ' });
    assert.equal(img.getAttribute('src'), poster);
    assert.equal(figure.getAttribute('data-void-animated-state'), 'paused');
    assert.equal(link.getAttribute('aria-pressed'), 'false');

    // Play again then leave viewport -> auto-resets to static poster.
    link.dispatchEvent({ type: 'click' });
    env.loadedImages[1].onload();
    assert.equal(figure.getAttribute('data-void-animated-state'), 'playing');
    env.observers[0].trigger(figure, false);
    assert.equal(img.getAttribute('src'), poster);
    assert.equal(figure.getAttribute('data-void-animated-state'), 'paused');
});

test('error state keeps static poster and supports retry; stale preloads after destroy are ignored', () => {
    const env = createEnvironment();
    const { figure, link, img, poster, animated } = env.createAnimatedFigure();
    env.rootContainer.appendChild(figure);

    env.animatedImages.init(env.rootContainer);
    link.dispatchEvent({ type: 'click' });
    env.loadedImages[0].onerror();

    assert.equal(img.getAttribute('src'), poster);
    assert.equal(figure.getAttribute('data-void-animated-state'), 'error');
    assert.equal(link.getAttribute('aria-label'), '动图加载失败，点击重试');

    // Retry click starts a fresh preload, then destroy invalidates it.
    link.dispatchEvent({ type: 'click' });
    const pendingLoader = env.loadedImages[1];
    env.animatedImages.destroy();

    assert.equal(env.observers[0].disconnected, true);
    assert.equal(link.hasAttribute('data-void-image-zoom'), true, 'destroy restores original zoom attribute');
    assert.equal(link.querySelector('.void-animated-toggle'), null);
    assert.equal(link.querySelector('.void-animated-badge'), null);
    assert.equal(pendingLoader.onload, null, 'destroy cancels pending loader callbacks');
    assert.equal(img.getAttribute('src'), poster);

    // Re-init stays idempotent.
    env.animatedImages.init(env.rootContainer);
    assert.equal(link.querySelectorAll('.void-animated-toggle').length, 1);
    assert.equal(link.querySelectorAll('.void-animated-badge').length, 1);
    link.dispatchEvent({ type: 'click' });
    env.loadedImages[2].onload();
    assert.equal(img.getAttribute('src'), animated);
});

test('multi-photo [photos] sets and Gallery keep PhotoSwipe zoom and render GIF badge only', () => {
    const env = createEnvironment();

    const photoSet = env.document.createElement('div');
    photoSet.setAttribute('data-void-photo-set', '');
    photoSet.setAttribute('data-void-photo-count', '2');
    photoSet.setAttribute('data-void-photo-layout', 'grid');
    const inGrid = env.createAnimatedFigure();
    photoSet.appendChild(inGrid.figure);
    env.rootContainer.appendChild(photoSet);

    const singleSet = env.document.createElement('div');
    singleSet.setAttribute('data-void-photo-set', '');
    singleSet.setAttribute('data-void-photo-count', '1');
    singleSet.setAttribute('data-void-photo-layout', 'single');
    const inSingleSet = env.createAnimatedFigure();
    singleSet.appendChild(inSingleSet.figure);
    env.rootContainer.appendChild(singleSet);

    const gallery = env.document.createElement('article');
    gallery.setAttribute('data-void-gallery', '');
    const inGallery = env.createAnimatedFigure();
    gallery.appendChild(inGallery.figure);
    env.rootContainer.appendChild(gallery);

    env.animatedImages.init(env.rootContainer);

    assert.equal(inGrid.figure.getAttribute('data-void-animated-mode'), 'lightbox');
    assert.equal(inGrid.link.hasAttribute('data-void-image-zoom'), true);
    assert.equal(inGrid.link.querySelector('.void-animated-toggle'), null);
    assert.equal(inGrid.link.querySelector('.void-animated-badge').textContent, 'GIF');

    assert.equal(inGallery.figure.getAttribute('data-void-animated-mode'), 'lightbox');
    assert.equal(inGallery.link.hasAttribute('data-void-image-zoom'), true);
    assert.equal(inGallery.link.querySelector('.void-animated-toggle'), null);
    assert.equal(inGallery.link.querySelector('.void-animated-badge').textContent, 'GIF');

    assert.equal(inSingleSet.figure.getAttribute('data-void-animated-mode'), 'inline');
    assert.equal(inSingleSet.link.hasAttribute('data-void-image-zoom'), false);
    assert.ok(inSingleSet.link.querySelector('.void-animated-toggle'));
});

test('compiled CSS defines animated image inline toggle, top-right GIF badge, dark mode, and reduced-motion rules', () => {
    assert.match(compiledCss, /article figure\[data-void-animated-image\] > a\.void-image-link \.void-animated-badge\s*\{[^}]*top:\s*10px;[^}]*right:\s*10px;[^}]*border-radius:\s*3px;/s);
    assert.match(compiledCss, /article\.void-gallery figure\[data-void-animated-image\] > a\.void-image-link \.void-animated-badge/);
    assert.match(compiledCss, /article \.photos\[data-void-photo-layout=["']?grid["']?\] figure\[data-void-animated-image\] > a\.void-image-link \.void-animated-badge/);
    assert.match(compiledCss, /article figure\[data-void-animated-image\]\[data-void-animated-mode=["']?inline["']?\] \.void-animated-toggle\s*\{/);
    assert.match(compiledCss, /\.theme-dark article figure\[data-void-animated-image\]\[data-void-animated-mode=["']?inline["']?\] > a\.void-image-link\s*\{/);
    assert.match(compiledCss, /\.theme-dark article figure\[data-void-animated-image\]\[data-void-animated-mode=["']?inline["']?\] \.void-animated-toggle\s*\{/);
    assert.match(compiledCss, /article figure\[data-void-animated-image\] \.void-animated-toggle/);
});
