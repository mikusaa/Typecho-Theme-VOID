const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { readHeaderSource } = require('./helpers/header-source.cjs');

class FakeClassList {
    constructor() {
        this.values = new Set();
    }

    contains(name) {
        return this.values.has(name);
    }

    add(name) {
        this.values.add(name);
    }

    remove(name) {
        this.values.delete(name);
    }

    toggle(name, force) {
        const enabled = force === undefined ? !this.values.has(name) : !!force;
        if (enabled) {
            this.values.add(name);
        } else {
            this.values.delete(name);
        }
        return enabled;
    }
}

class FakeMediaQuery {
    constructor(matches) {
        this.matches = matches;
        this.listeners = new Set();
        this.addCount = 0;
        this.removeCount = 0;
    }

    addEventListener(name, listener) {
        if (name === 'change') {
            this.addCount += 1;
            this.listeners.add(listener);
        }
    }

    removeEventListener(name, listener) {
        if (name === 'change') {
            this.removeCount += 1;
            this.listeners.delete(listener);
        }
    }

    emit(matches) {
        this.matches = matches;
        this.listeners.forEach((listener) => listener({ matches }));
    }
}

class FakeStorage {
    constructor(throws = false) {
        this.values = new Map();
        this.throws = throws;
    }

    getItem(key) {
        if (this.throws) {
            throw new Error('SecurityError');
        }
        return this.values.has(key) ? this.values.get(key) : null;
    }

    setItem(key, value) {
        if (this.throws) {
            throw new Error('SecurityError');
        }
        this.values.set(key, String(value));
    }

    removeItem(key) {
        if (this.throws) {
            throw new Error('SecurityError');
        }
        this.values.delete(key);
    }

    clear() {
        if (this.throws) {
            throw new Error('SecurityError');
        }
        this.values.clear();
    }
}

function loadThemeEnvironment(prefersDark = false, options = {}) {
    const cookies = new Map();
    const storage = new FakeStorage(Boolean(options.storageThrows));
    const windowListeners = new Map();
    let windowAddCount = 0;
    let windowRemoveCount = 0;
    const colorQuery = new FakeMediaQuery(prefersDark);
    const reducedMotionQuery = new FakeMediaQuery(
        options.reducedMotion === undefined ? true : options.reducedMotion
    );
    const html = { classList: new FakeClassList(), style: {} };
    const body = { classList: new FakeClassList() };
    const toggle = { classList: new FakeClassList(), offsetWidth: 0 };
    const elementsById = new Map([['toggle-night', toggle]]);
    const timers = [];
    let nextTimerId = 1;
    let setTimeoutCount = 0;
    const head = {
        children: [],
        appendChild(element) {
            this.children.push(element);
            if (element.id) {
                elementsById.set(element.id, element);
            }
            return element;
        }
    };
    const controlAttributes = new Map();
    const control = {
        setAttribute(name, value) {
            controlAttributes.set(name, String(value));
        }
    };
    const document = {
        body,
        documentElement: html,
        head,
        createElement(tagName) {
            return { tagName: tagName.toUpperCase() };
        },
        getElementById(id) {
            return elementsById.get(id) || null;
        },
        querySelector(selector) {
            return selector === '#toggle-night button' ? control : null;
        },
        querySelectorAll() {
            return [];
        }
    };

    Object.defineProperty(document, 'cookie', {
        get() {
            return [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
        },
        set(serialized) {
            const parts = serialized.split(';');
            const separator = parts[0].indexOf('=');
            const name = parts[0].slice(0, separator);
            const value = parts[0].slice(separator + 1);
            if (parts.some((part) => part.trim().toLowerCase() === 'max-age=0')) {
                cookies.delete(name);
            } else {
                cookies.set(name, value);
            }
        }
    });

    const window = {
        localStorage: storage,
        addEventListener(name, listener) {
            if (!windowListeners.has(name)) {
                windowListeners.set(name, new Set());
            }
            windowListeners.get(name).add(listener);
            if (name === 'storage') {
                windowAddCount += 1;
            }
        },
        removeEventListener(name, listener) {
            const listeners = windowListeners.get(name);
            if (listeners) {
                listeners.delete(listener);
            }
            if (name === 'storage') {
                windowRemoveCount += 1;
            }
        },
        clearTimeout(id) {
            const index = timers.findIndex((timer) => timer.id === id);
            if (index !== -1) timers.splice(index, 1);
        },
        matchMedia(query) {
            return query === '(prefers-color-scheme: dark)' ? colorQuery : reducedMotionQuery;
        },
        setTimeout(callback, delay) {
            setTimeoutCount += 1;
            if (options.manualTimers) {
                const id = nextTimerId++;
                timers.push({ callback, delay, id });
                return id;
            }
            callback();
            return nextTimerId++;
        }
    };
    window.window = window;

    const context = {
        VOIDConfig: {
            fontStylesheets: {
                serif: 'https://example.test/usr/themes/VOID/assets/fonts/fontsource/noto-serif-sc/5.3.0-r1/wght.css'
            }
        },
        console,
        document,
        window
    };

    vm.runInNewContext(
        readHeaderSource(),
        context
    );

    return {
        body,
        colorQuery,
        context,
        controlAttributes,
        cookies,
        emitStorage(key, newValue) {
            if (key === null) {
                storage.values.clear();
            } else if (newValue === null) {
                storage.values.delete(key);
            } else {
                storage.values.set(key, String(newValue));
            }
            const listeners = windowListeners.get('storage');
            if (listeners) {
                listeners.forEach((listener) => listener({ key, newValue }));
            }
        },
        flushTimer(delay) {
            const index = timers.findIndex((timer) => timer.delay === delay);
            assert.notEqual(index, -1, `expected a ${delay}ms timer`);
            timers.splice(index, 1)[0].callback();
        },
        getSetTimeoutCount: () => setTimeoutCount,
        getStorageListenerStats: () => ({
            size: (windowListeners.get('storage') || new Set()).size,
            addCount: windowAddCount,
            removeCount: windowRemoveCount
        }),
        head,
        html,
        pendingTimerDelays: () => timers.map((timer) => timer.delay),
        storage,
        switcher: context.VOID_Ui.DarkModeSwitcher,
        toggle
    };
}

test('default mode follows prefers-color-scheme and subscribes idempotently', () => {
    const environment = loadThemeEnvironment(true);
    const { body, colorQuery, controlAttributes, html, switcher } = environment;

    switcher.checkColorScheme();
    assert.equal(html.classList.contains('theme-dark'), true);
    assert.equal(body.classList.contains('theme-dark'), true);
    assert.equal(html.style.colorScheme, 'dark');
    assert.equal(controlAttributes.get('data-theme-state'), 'dark');
    assert.equal(controlAttributes.get('aria-label'), '切换至日间模式');
    assert.equal(controlAttributes.has('title'), false);
    assert.equal(colorQuery.listeners.size, 1);
    assert.equal(environment.getStorageListenerStats().size, 1);

    colorQuery.emit(false);
    assert.equal(html.classList.contains('theme-dark'), false);
    assert.equal(body.classList.contains('theme-dark'), false);
    assert.equal(html.style.colorScheme, 'light');
    assert.equal(controlAttributes.get('data-theme-state'), 'light');
    assert.equal(controlAttributes.get('aria-label'), '切换至夜间模式');
    assert.equal(controlAttributes.has('title'), false);

    switcher.checkColorScheme();
    assert.equal(colorQuery.listeners.size, 1);
    assert.equal(colorQuery.addCount, 2);
    assert.equal(colorQuery.removeCount, 1);
    assert.deepEqual(environment.getStorageListenerStats(), {
        size: 1,
        addCount: 2,
        removeCount: 1
    });
});

test('manual toggle persists only mismatches with OS and clears on match', () => {
    // OS starts light
    const lightEnv = loadThemeEnvironment(false);
    lightEnv.switcher.checkColorScheme();
    assert.equal(lightEnv.storage.values.has('void_theme_override'), false);

    lightEnv.switcher.toggleByHand();
    assert.equal(lightEnv.storage.values.get('void_theme_override'), 'dark');
    assert.equal(lightEnv.html.classList.contains('theme-dark'), true);
    assert.equal(lightEnv.controlAttributes.get('data-theme-state'), 'dark');
    assert.equal(lightEnv.controlAttributes.get('aria-label'), '切换至日间模式');
    assert.equal(lightEnv.controlAttributes.has('title'), false);

    lightEnv.switcher.toggleByHand();
    assert.equal(lightEnv.storage.values.has('void_theme_override'), false);
    assert.equal(lightEnv.html.classList.contains('theme-dark'), false);
    assert.equal(lightEnv.controlAttributes.get('data-theme-state'), 'light');
    assert.equal(lightEnv.controlAttributes.get('aria-label'), '切换至夜间模式');
    assert.equal(lightEnv.controlAttributes.has('title'), false);
    assert.equal(lightEnv.getSetTimeoutCount(), 0, 'reduced motion applies toggle synchronously');

    // OS starts dark
    const darkEnv = loadThemeEnvironment(true);
    darkEnv.switcher.checkColorScheme();
    darkEnv.switcher.toggleByHand();
    assert.equal(darkEnv.storage.values.get('void_theme_override'), 'light');
    assert.equal(darkEnv.html.classList.contains('theme-dark'), false);

    darkEnv.switcher.toggleByHand();
    assert.equal(darkEnv.storage.values.has('void_theme_override'), false);
    assert.equal(darkEnv.html.classList.contains('theme-dark'), true);

    darkEnv.colorQuery.emit(false);
    assert.equal(darkEnv.html.classList.contains('theme-dark'), false);
});

test('overnight OS flips keep manual override locked until user toggles back', () => {
    const environment = loadThemeEnvironment(false);
    const { colorQuery, html, storage, switcher } = environment;

    switcher.checkColorScheme();
    switcher.toggleByHand();
    assert.equal(storage.values.get('void_theme_override'), 'dark');

    // Night falls: OS becomes dark while user lock stays 'dark'.
    colorQuery.emit(true);
    assert.equal(storage.values.get('void_theme_override'), 'dark');
    assert.equal(html.classList.contains('theme-dark'), true);

    // Morning arrives: OS returns light while user lock stays 'dark'.
    colorQuery.emit(false);
    assert.equal(storage.values.get('void_theme_override'), 'dark');
    assert.equal(html.classList.contains('theme-dark'), true);

    switcher.toggleByHand();
    assert.equal(storage.values.has('void_theme_override'), false);
    assert.equal(html.classList.contains('theme-dark'), false);
});

test('cross-tab storage events sync theme changes and ignore unrelated keys', () => {
    const environment = loadThemeEnvironment(false);
    const { html, switcher } = environment;

    switcher.checkColorScheme();
    assert.equal(html.classList.contains('theme-dark'), false);

    environment.emitStorage('other_key', 'dark');
    assert.equal(html.classList.contains('theme-dark'), false);

    environment.emitStorage('void_theme_override', 'dark');
    assert.equal(html.classList.contains('theme-dark'), true);

    environment.emitStorage('void_theme_override', null);
    assert.equal(html.classList.contains('theme-dark'), false);

    environment.emitStorage('void_theme_override', 'dark');
    assert.equal(html.classList.contains('theme-dark'), true);

    environment.emitStorage(null, null);
    assert.equal(html.classList.contains('theme-dark'), false);
});

test('storage errors fall back gracefully to in-memory override', () => {
    const environment = loadThemeEnvironment(false, { storageThrows: true });
    const { colorQuery, html, switcher } = environment;

    switcher.checkColorScheme();
    assert.equal(html.classList.contains('theme-dark'), false);

    switcher.toggleByHand();
    assert.equal(html.classList.contains('theme-dark'), true);

    colorQuery.emit(true);
    assert.equal(html.classList.contains('theme-dark'), true);

    colorQuery.emit(false);
    switcher.toggleByHand();
    assert.equal(html.classList.contains('theme-dark'), false);
});

test('animated theme toggle preserves 600ms/1000ms timing and cancels stale timers on rapid clicks', () => {
    const environment = loadThemeEnvironment(true, { manualTimers: true, reducedMotion: false });
    const { html, storage, switcher, toggle } = environment;

    switcher.checkColorScheme();
    switcher.toggleByHand();
    assert.equal(toggle.classList.contains('switching'), true);
    assert.deepEqual(environment.pendingTimerDelays(), [600]);

    // Rapid second click before 600ms cancels the first switchTimer instead of stacking two toggles.
    switcher.toggleByHand();
    assert.deepEqual(environment.pendingTimerDelays(), [600]);

    environment.flushTimer(600);
    assert.equal(storage.values.get('void_theme_override'), 'light');
    assert.equal(html.classList.contains('theme-dark'), false);
    assert.deepEqual(environment.pendingTimerDelays(), [1000]);

    // Clicking again during the 1000ms cleanup window cancels cleanupTimer and toggles back to OS dark (cleared).
    switcher.toggleByHand();
    assert.equal(toggle.classList.contains('switching'), true);
    assert.deepEqual(environment.pendingTimerDelays(), [600]);

    environment.flushTimer(600);
    assert.equal(storage.values.has('void_theme_override'), false);
    assert.equal(html.classList.contains('theme-dark'), true);
    assert.deepEqual(environment.pendingTimerDelays(), [1000]);

    environment.flushTimer(1000);
    assert.equal(toggle.classList.contains('switching'), false);
    assert.deepEqual(environment.pendingTimerDelays(), []);
});

test('first-paint templates use localStorage with try/catch and remove cookie/colorScheme coupling', () => {
    const headTemplate = fs.readFileSync(path.resolve(__dirname, '../../includes/head.php'), 'utf8');
    const headerTemplate = fs.readFileSync(path.resolve(__dirname, '../../includes/header.php'), 'utf8');
    const footerTemplate = fs.readFileSync(path.resolve(__dirname, '../../includes/footer.php'), 'utf8');

    assert.match(headTemplate, /window\.localStorage\.getItem\('void_theme_override'\)/);
    assert.match(headTemplate, /catch\s*\(/);
    assert.doesNotMatch(headTemplate, /void_theme_override=\(/);
    assert.doesNotMatch(headTemplate, /\$setting\['colorScheme'\]/);
    assert.doesNotMatch(headTemplate, /document\.cookie/);
    assert.doesNotMatch(headerTemplate, /void_theme_override/);
    assert.doesNotMatch(headerTemplate, /colorScheme/);
    const toggleNightMatch = footerTemplate.match(/<div id="toggle-night">[\s\S]*?<\/div>/);
    assert.ok(toggleNightMatch, 'footer template should contain #toggle-night container');
    assert.doesNotMatch(toggleNightMatch[0], /data-theme-state=/);
    assert.doesNotMatch(toggleNightMatch[0], /\btitle=/);
});

test('serif toggle injects the local stylesheet into head once and preserves the cookie contract', () => {
    const environment = loadThemeEnvironment(false);
    const item = { classList: new FakeClassList() };

    environment.context.VOID_Ui.toggleSerif(item, true);
    environment.context.VOID_Ui.toggleSerif(item, true);

    assert.equal(environment.head.children.length, 1);
    assert.deepEqual(
        environment.head.children[0],
        {
            tagName: 'LINK',
            id: 'stylesheet_noto',
            rel: 'stylesheet',
            href: 'https://example.test/usr/themes/VOID/assets/fonts/fontsource/noto-serif-sc/5.3.0-r1/wght.css'
        }
    );
    assert.equal(environment.body.classList.contains('serif'), true);
    assert.equal(environment.cookies.get('serif'), '1');

    environment.context.VOID_Ui.toggleSerif(item, false);

    assert.equal(environment.head.children.length, 1);
    assert.equal(environment.body.classList.contains('serif'), false);
    assert.equal(environment.cookies.get('serif'), '0');
});

test('time-based configuration and scheduling are absent from runtime sources', () => {
    const headerSource = readHeaderSource();
    const headTemplate = fs.readFileSync(path.resolve(__dirname, '../../includes/head.php'), 'utf8');
    const advancedSample = fs.readFileSync(path.resolve(__dirname, '../../advanceSetting.sample.json'), 'utf8');

    for (const source of [headerSource, headTemplate, advancedSample]) {
        assert.doesNotMatch(source, /darkModeTime|scheduleTimeChange|isTimeDark/);
    }
});

test('runtime font loading no longer contains Google Fonts or Droid Serif URLs', () => {
    const headerSource = readHeaderSource();
    const headTemplate = fs.readFileSync(path.resolve(__dirname, '../../includes/head.php'), 'utf8');
    const fontVariables = fs.readFileSync(path.resolve(__dirname, '../../assets/parts/_var.scss'), 'utf8');

    for (const source of [headerSource, headTemplate]) {
        assert.doesNotMatch(source, /fonts\.googleapis|fonts\.gstatic|Droid[+]Serif|Droid Serif/);
    }
    assert.match(fontVariables, /\$void-font-default:\s*'Open Sans Variable'/);
    assert.match(fontVariables, /\$void-font-serif:\s*'Noto Serif SC Variable'/);
});
