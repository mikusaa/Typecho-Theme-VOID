/* global __dirname */

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const sass = require('sass');
const { readVoidModule } = require('./helpers/void-source.cjs');

const videoPlayersSource = readVoidModule('video-players');
const root = path.resolve(__dirname, '../..');
const compiledCss = sass.compile(path.join(root, 'assets/VOID.scss'), {
    style: 'expanded'
}).css;

function createEnvironment(options = {}) {
    const observers = [];
    const timers = new Map();
    let nextTimerId = 1;

    class StyleMap {
        constructor() {
            this.values = new Map();
        }
        setProperty(name, value) {
            this.values.set(name, String(value));
        }
        getPropertyValue(name) {
            return this.values.get(name) || '';
        }
        removeProperty(name) {
            this.values.delete(name);
        }
    }

    class TextNode {
        constructor(text) {
            this.nodeType = 3;
            this.nodeValue = String(text);
            this.parentNode = null;
        }
        get nextSibling() {
            if (!this.parentNode) {
                return null;
            }
            const index = this.parentNode.childNodes.indexOf(this);
            return this.parentNode.childNodes[index + 1] || null;
        }
    }

    class Element {
        constructor(tagName) {
            this.nodeType = 1;
            this.tagName = String(tagName || 'div').toUpperCase();
            this.childNodes = [];
            this.parentNode = null;
            this.attributes = new Map();
            this.listeners = new Map();
            this.style = new StyleMap();
            this.className = '';
            this.textContent = '';
            this.type = '';
            this.preload = '';
            this.paused = true;
            this.loop = false;
            this.muted = false;
            this.controls = false;
            this.playsInline = false;
            this.readyState = 0;
            this.videoWidth = 0;
            this.videoHeight = 0;
            this.loadCount = 0;
            this.playCount = 0;
            this.pauseCount = 0;
            this.playHandler = null;
        }

        get firstChild() {
            return this.childNodes[0] || null;
        }

        get nextSibling() {
            if (!this.parentNode) {
                return null;
            }
            const index = this.parentNode.childNodes.indexOf(this);
            return this.parentNode.childNodes[index + 1] || null;
        }

        appendChild(child) {
            if (child.parentNode) {
                child.parentNode.removeChild(child);
            }
            child.parentNode = this;
            this.childNodes.push(child);
            return child;
        }

        insertBefore(newNode, referenceNode) {
            if (newNode.parentNode) {
                newNode.parentNode.removeChild(newNode);
            }
            const index = referenceNode ? this.childNodes.indexOf(referenceNode) : -1;
            newNode.parentNode = this;
            if (index === -1) {
                this.childNodes.push(newNode);
            } else {
                this.childNodes.splice(index, 0, newNode);
            }
            return newNode;
        }

        replaceChild(newNode, oldNode) {
            const index = this.childNodes.indexOf(oldNode);
            if (index === -1) {
                return oldNode;
            }
            if (newNode.parentNode) {
                newNode.parentNode.removeChild(newNode);
            }
            newNode.parentNode = this;
            oldNode.parentNode = null;
            this.childNodes[index] = newNode;
            return oldNode;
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
            } else if (name === 'preload') {
                this.preload = str;
            } else if (name === 'loop') {
                this.loop = true;
            } else if (name === 'muted') {
                this.muted = true;
            } else if (name === 'controls') {
                this.controls = true;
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
            } else if (name === 'controls') {
                this.controls = false;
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
            if (selector === 'video[data-void-video]') {
                return this.tagName === 'VIDEO' && this.hasAttribute('data-void-video');
            }
            if (selector === 'source[src]') {
                return this.tagName === 'SOURCE' && this.hasAttribute('src');
            }
            if (selector === '.void-video-toggle') {
                return this.className.split(/\s+/).includes('void-video-toggle');
            }
            if (selector === '.void-video-badge') {
                return this.className.split(/\s+/).includes('void-video-badge');
            }
            if (selector === '.void-video-toggle, .void-video-badge') {
                const classes = this.className.split(/\s+/);
                return classes.includes('void-video-toggle') || classes.includes('void-video-badge');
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

        load() {
            this.loadCount += 1;
        }

        play() {
            this.playCount += 1;
            if (this.playHandler) {
                return this.playHandler(this);
            }
            this.paused = false;
            this.dispatchEvent({ type: 'playing' });
            return Promise.resolve();
        }

        pause() {
            this.pauseCount += 1;
            if (!this.paused) {
                this.paused = true;
                this.dispatchEvent({ type: 'pause' });
            }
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

        unobserve(target) {
            this.observed.delete(target);
        }

        disconnect() {
            this.disconnected = true;
            this.observed.clear();
        }

        trigger(target, isIntersecting) {
            this.callback([{ target, isIntersecting }]);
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
        createTextNode(text) {
            return new TextNode(text);
        },
        getElementById(id) {
            return id === 'pjax-container' ? rootContainer : null;
        },
        querySelectorAll(selector) {
            return rootContainer.querySelectorAll(selector);
        }
    };

    const window = {
        setTimeout(fn, delay) {
            const id = nextTimerId++;
            timers.set(id, { fn, delay });
            return id;
        },
        clearTimeout(id) {
            timers.delete(id);
        }
    };

    if (options.withIntersectionObserver !== false) {
        window.IntersectionObserver = MockIntersectionObserver;
    }

    const context = { document, window, Promise };
    vm.runInNewContext(videoPlayersSource, context);

    return {
        document,
        window,
        rootContainer,
        observers,
        timers,
        runAllTimers() {
            for (const [id, timer] of Array.from(timers.entries())) {
                timers.delete(id);
                timer.fn();
            }
        },
        players: context.VOID_VideoPlayers
    };
}

test('wraps solo paragraph gif video, removes fallback controls, and renders solid SVG toggle', () => {
    const env = createEnvironment();
    const paragraph = env.document.createElement('p');
    const video = env.document.createElement('video');
    video.setAttribute('src', 'https://static.himiku.com/video/clip.mp4');
    video.setAttribute('preload', 'none');
    video.setAttribute('controls', '');
    video.setAttribute('loop', '');
    video.setAttribute('muted', '');
    video.setAttribute('data-void-video', 'gif');
    paragraph.appendChild(video);
    env.rootContainer.appendChild(paragraph);

    env.players.init(env.rootContainer);

    assert.equal(env.rootContainer.childNodes.length, 1);
    const wrapper = env.rootContainer.childNodes[0];
    assert.equal(wrapper.tagName, 'DIV');
    assert.equal(wrapper.className, 'void-video-player');
    assert.equal(wrapper.getAttribute('data-void-video-state'), 'paused');
    assert.equal(video.hasAttribute('controls'), false, 'removes fallback native controls');
    assert.equal(video.playsInline, true);

    const button = wrapper.querySelector('.void-video-toggle');
    assert.ok(button, 'renders toggle button');
    assert.equal(button.getAttribute('aria-label'), '播放视频');
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    assert.equal(button.querySelectorAll('svg').length, 3, 'renders play/pause/loading SVGs');
    const playPolygon = button.querySelector('polygon');
    assert.ok(playPolygon, 'renders solid play triangle polygon');
    assert.equal(playPolygon.getAttribute('fill'), 'currentColor');
    assert.equal(button.querySelectorAll('rect').length, 2, 'renders two solid pause bars');

    const badge = wrapper.querySelector('.void-video-badge');
    assert.ok(badge, 'renders GIF badge for muted looping gif-mode video');
    assert.equal(badge.textContent, 'GIF');
    assert.equal(badge.getAttribute('aria-hidden'), 'true');
});

test('wraps controlled regular video without GIF badge and hands off to native controls on play', async () => {
    const env = createEnvironment();
    const paragraph = env.document.createElement('p');
    const video = env.document.createElement('video');
    video.setAttribute('src', 'https://static.himiku.com/video/talk.mp4');
    video.setAttribute('preload', 'none');
    video.setAttribute('controls', '');
    video.setAttribute('data-void-video', 'controls');
    paragraph.appendChild(video);
    env.rootContainer.appendChild(paragraph);

    env.players.init(env.rootContainer);

    const wrapper = env.rootContainer.childNodes[0];
    assert.equal(wrapper.className, 'void-video-player');
    assert.equal(wrapper.getAttribute('data-void-video-player'), 'controls');
    assert.equal(video.hasAttribute('controls'), false, 'hides native controls before first play');
    assert.equal(wrapper.querySelector('.void-video-badge'), null, 'regular controlled video has no GIF badge');

    const button = wrapper.querySelector('.void-video-toggle');
    button.dispatchEvent({ type: 'click' });
    await Promise.resolve();

    assert.equal(wrapper.getAttribute('data-void-video-state'), 'playing');
    assert.equal(wrapper.getAttribute('data-void-video-controls-active'), 'true');
    assert.equal(video.controls, true, 'restores native controls once playback starts');
    assert.equal(video.hasAttribute('controls'), true);

    // Leaving viewport does not force-pause regular controlled video.
    const viewportObserver = env.observers[1];
    assert.equal(viewportObserver.observed.has(wrapper), false);
});

test('lazily warms first frame with #t=0.001 on preloadObserver intersection, and skips warming when poster exists', () => {
    const env = createEnvironment();

    const noPoster = env.document.createElement('video');
    noPoster.setAttribute('src', 'https://static.himiku.com/video/clip.mp4');
    noPoster.setAttribute('preload', 'none');
    noPoster.setAttribute('data-void-video', 'gif');
    env.rootContainer.appendChild(noPoster);

    const withPoster = env.document.createElement('video');
    withPoster.setAttribute('src', 'https://static.himiku.com/video/poster-clip.mp4');
    withPoster.setAttribute('poster', 'https://static.himiku.com/video/poster.webp');
    withPoster.setAttribute('preload', 'none');
    withPoster.setAttribute('data-void-video', 'gif');
    env.rootContainer.appendChild(withPoster);

    const controlled = env.document.createElement('video');
    controlled.setAttribute('src', 'https://static.himiku.com/video/full.mp4');
    controlled.setAttribute('preload', 'none');
    controlled.setAttribute('controls', '');
    controlled.setAttribute('data-void-video', 'controls');
    env.rootContainer.appendChild(controlled);

    env.players.init(env.rootContainer);

    assert.equal(noPoster.getAttribute('src'), 'https://static.himiku.com/video/clip.mp4', 'does not fetch before intersection');
    assert.equal(noPoster.preload, 'none');
    assert.equal(noPoster.loadCount, 0);

    const preloadObserver = env.observers[0];
    assert.equal(preloadObserver.observed.has(withPoster.parentNode), false, 'video with poster skips preload observation');
    assert.equal(withPoster.parentNode.getAttribute('data-void-video-ready'), 'true');
    assert.equal(preloadObserver.observed.has(noPoster.parentNode), true);
    assert.equal(preloadObserver.observed.has(controlled.parentNode), true);

    preloadObserver.trigger(noPoster.parentNode, true);
    assert.equal(noPoster.getAttribute('src'), 'https://static.himiku.com/video/clip.mp4#t=0.001');
    assert.equal(noPoster.preload, 'metadata');
    assert.equal(noPoster.loadCount, 1);

    noPoster.videoWidth = 908;
    noPoster.videoHeight = 478;
    noPoster.readyState = 2;
    noPoster.dispatchEvent({ type: 'loadeddata' });
    assert.equal(noPoster.parentNode.getAttribute('data-void-video-ready'), 'true');
    assert.equal(noPoster.parentNode.style.getPropertyValue('--void-video-ratio'), String(908 / 478));

    preloadObserver.trigger(controlled.parentNode, true);
    assert.equal(controlled.getAttribute('src'), 'https://static.himiku.com/video/full.mp4#t=0.001');
    assert.equal(controlled.preload, 'metadata');
    assert.equal(controlled.hasAttribute('controls'), false, 'controls stay hidden until user clicks play');
});

test('toggles playback on click, auto-pauses off-screen, and handles loading/error/retry', async () => {
    const env = createEnvironment();
    const video = env.document.createElement('video');
    video.setAttribute('src', 'https://static.himiku.com/video/clip.mp4');
    video.setAttribute('preload', 'none');
    video.setAttribute('loop', '');
    video.setAttribute('data-void-video', 'gif');
    env.rootContainer.appendChild(video);

    let resolvePlay;
    video.playHandler = () => new Promise((resolve) => {
        resolvePlay = resolve;
    });

    env.players.init(env.rootContainer);
    const wrapper = video.parentNode;
    const button = wrapper.querySelector('.void-video-toggle');
    const viewportObserver = env.observers[1];

    button.dispatchEvent({ type: 'click' });
    assert.equal(video.preload, 'auto');
    env.runAllTimers();
    assert.equal(wrapper.getAttribute('data-void-video-state'), 'loading');

    video.paused = false;
    resolvePlay();
    await Promise.resolve();
    assert.equal(wrapper.getAttribute('data-void-video-state'), 'playing');
    assert.equal(button.getAttribute('aria-pressed'), 'true');

    // Leaving viewport auto-pauses playing gif video.
    viewportObserver.trigger(wrapper, false);
    assert.equal(video.paused, true);
    assert.equal(wrapper.getAttribute('data-void-video-state'), 'paused');

    // Playback failure transitions to retryable error state.
    video.playHandler = () => Promise.reject(new Error('network error'));
    button.dispatchEvent({ type: 'click' });
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(wrapper.getAttribute('data-void-video-state'), 'error');
    assert.equal(button.getAttribute('aria-label'), '视频加载失败，点击重试');

    // Retry reloads and plays cleanly.
    video.playHandler = null;
    button.dispatchEvent({ type: 'click' });
    assert.equal(video.loadCount, 1);
    assert.equal(wrapper.getAttribute('data-void-video-state'), 'playing');
});

test('destroy disconnects observers, pauses active playback, blocks stale promises, and re-init is idempotent', async () => {
    const env = createEnvironment();
    const video = env.document.createElement('video');
    video.setAttribute('src', 'https://static.himiku.com/video/clip.mp4');
    video.setAttribute('preload', 'none');
    video.setAttribute('data-void-video', 'gif');
    env.rootContainer.appendChild(video);

    let resolvePlay;
    video.playHandler = () => new Promise((resolve) => {
        resolvePlay = resolve;
    });

    env.players.init(env.rootContainer);
    const wrapper = video.parentNode;
    wrapper.querySelector('.void-video-toggle').dispatchEvent({ type: 'click' });

    env.players.destroy();
    assert.equal(env.observers[0].disconnected, true);
    assert.equal(env.observers[1].disconnected, true);
    assert.equal(wrapper.querySelectorAll('.void-video-toggle').length, 0);

    // Late resolution after destroy must pause and not update state.
    video.paused = false;
    resolvePlay();
    await Promise.resolve();
    assert.equal(video.pauseCount > 0, true);

    // Re-init on the same DOM reuses wrapper without duplicating toggle buttons.
    env.players.init(env.rootContainer);
    assert.equal(video.parentNode, wrapper);
    assert.equal(wrapper.querySelectorAll('.void-video-toggle').length, 1);
});

test('compiled CSS defines responsive player styles, top-right GIF badge, dark mode, and reduced-motion rules', () => {
    assert.match(compiledCss, /article \.void-video-player\s*\{/);
    assert.match(compiledCss, /article \.void-video-player \.void-video-badge\s*\{[^}]*top:\s*10px;[^}]*right:\s*10px;[^}]*border-radius:\s*3px;/s);
    assert.match(compiledCss, /article \.void-video-player\[data-void-video-controls-active=["']?true["']?\]/);
    assert.match(compiledCss, /\.theme-dark article \.void-video-player\s*\{/);
    assert.match(compiledCss, /\.theme-dark article \.void-video-player \.void-video-toggle\s*\{/);
    assert.match(compiledCss, /\.theme-dark article \.void-video-player \.void-video-badge\s*\{/);
    assert.match(compiledCss, /@media \(prefers-reduced-motion: reduce\)/);
    assert.match(compiledCss, /@keyframes void-video-spin/);
});
