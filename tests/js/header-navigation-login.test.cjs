const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { readHeaderSource } = require('./helpers/header-source.cjs');

class FakeClassList {
    constructor(initial = []) {
        this.values = new Set(initial);
    }

    add(name) {
        this.values.add(name);
    }

    contains(name) {
        return this.values.has(name);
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

function createElement(options = {}) {
    const listeners = new Map();
    const queries = new Map();
    const element = {
        attributes: new Map(Object.entries(options.attributes || {})),
        blurred: false,
        classList: new FakeClassList(options.classes),
        focused: false,
        hidden: options.hidden === true,
        isConnected: true,
        style: {},
        textContent: options.textContent || '',
        value: options.value || '',
        addEventListener(name, listener) {
            const current = listeners.get(name) || new Set();
            current.add(listener);
            listeners.set(name, current);
        },
        contains(target) {
            if (target === element) return true;
            return Array.from(queries.values()).some((items) => items.includes(target));
        },
        dispatch(name, event) {
            Array.from(listeners.get(name) || []).forEach((listener) => listener(event));
        },
        blur() {
            this.blurred = true;
            this.focused = false;
        },
        focus() {
            this.focused = true;
            this.blurred = false;
        },
        getAttribute(name) {
            return this.attributes.has(name) ? this.attributes.get(name) : null;
        },
        getBoundingClientRect() {
            return { height: options.height || 0 };
        },
        listenerCount(name) {
            return (listeners.get(name) || new Set()).size;
        },
        querySelector(selector) {
            return (queries.get(selector) || [])[0] || null;
        },
        querySelectorAll(selector) {
            return queries.get(selector) || [];
        },
        removeEventListener(name, listener) {
            if (listeners.has(name)) listeners.get(name).delete(listener);
        },
        setAttribute(name, value) {
            this.attributes.set(name, String(value));
        },
        setQuery(selector, items) {
            queries.set(selector, items);
        }
    };
    return element;
}

function loadHeaderEnvironment() {
    const body = createElement({ attributes: { fontsize: '3' } });
    const form = createElement({ attributes: { action: '/old-login' } });
    const goTop = createElement();
    const header = createElement();
    const loginPanel = createElement({ classes: ['show'] });
    const lazyWrap = createElement({ height: 370 });
    const nav = createElement();
    const referer = createElement();
    const searchForm = createElement();
    const searchInput = createElement();
    const settingPanel = createElement({ hidden: true });
    const toggle = createElement();
    const year = createElement({ classes: ['shrink'] });
    const archiveToggle = createElement({ attributes: { 'data-num': '4', 'data-year': '2026' }, textContent: '+' });
    const alerts = [];
    const fetchCalls = [];
    const documentListeners = new Map();
    const timers = [];
    let nextTimerId = 1;
    let reloadCount = 0;

    loginPanel.setQuery('input[name=referer]', [referer]);
    searchForm.setQuery('input', [searchInput]);
    header.setQuery('.mobile-search-form.opened', [searchForm]);

    const selectors = new Map([
        ['body', [body]],
        ['form#loggin-form', [form]],
        ['#go-top', [goTop]],
        ['header', [header]],
        ['body>header', [header]],
        ['#login-panel', [loginPanel]],
        ['#login-panel input[name=referer]', [referer]],
        ['#loggin-form', [form]],
        ['.lazy-wrap', [lazyWrap]],
        ['#nav-mobile', [nav]],
        ['.mobile-search', [searchForm]],
        ['.mobile-search-form', [searchForm]],
        ['.mobile-search-form input', [searchInput]],
        ['#setting-panel', [settingPanel]],
        ['.toggle', [toggle]],
        ['.font-indicator', []],
        ['.TOC', []]
    ]);

    function itemsFor(selector) {
        if (typeof selector === 'string') {
            const items = selectors.get(selector.replace('.opened', '')) || [];
            return selector.includes('.opened')
                ? items.filter((item) => item.classList.contains('opened'))
                : items;
        }
        return selector ? [selector] : [];
    }

    const document = {
        activeElement: null,
        body,
        cookie: '',
        documentElement: createElement(),
        addEventListener(name, listener) {
            const current = documentListeners.get(name) || new Set();
            current.add(listener);
            documentListeners.set(name, current);
        },
        createElement() {
            return createElement();
        },
        getElementById(id) {
            const byId = {
                'go-top': goTop,
                'login-panel': loginPanel,
                'loggin-form': form,
                'nav-mobile': nav,
                'setting-panel': settingPanel,
                'year-2026': year
            };
            return byId[id] || null;
        },
        head: { appendChild() {} },
        querySelector(selector) {
            return itemsFor(selector)[0] || null;
        },
        querySelectorAll: itemsFor,
        removeEventListener(name, listener) {
            if (documentListeners.has(name)) documentListeners.get(name).delete(listener);
        },
        scrollingElement: { scrollTop: 240 }
    };
    document.documentElement.clientHeight = 844;
    const location = {
        href: 'https://example.test/archives/245.html',
        reload() {
            reloadCount += 1;
        }
    };
    const window = {
        fetch(url, options) {
            let rejectRequest;
            let resolveRequest;
            const promise = new Promise((resolve, reject) => {
                rejectRequest = reject;
                resolveRequest = resolve;
            });
            const call = {
                options,
                promise,
                reject: rejectRequest,
                resolveText(text, ok = true) {
                    resolveRequest({
                        ok,
                        text() {
                            return Promise.resolve(text);
                        }
                    });
                },
                url
            };
            fetchCalls.push(call);
            return promise;
        },
        innerHeight: 844,
        innerWidth: 390,
        location,
        getComputedStyle(element) {
            return element === lazyWrap
                ? {
                    borderBottomWidth: '0px',
                    borderTopWidth: '0px',
                    paddingBottom: '0px',
                    paddingTop: '50px'
                }
                : {};
        },
        setTimeout(callback, delay) {
            const id = nextTimerId++;
            timers.push({ callback, delay, id });
            return id;
        },
        clearTimeout(id) {
            const timer = timers.find((candidate) => candidate.id === id);
            if (timer) timers.splice(timers.indexOf(timer), 1);
        }
    };
    window.window = window;

    const context = {
        Image: function Image() {},
        VOID: {
            alert(message) {
                alerts.push(message);
            }
        },
        VOIDConfig: { indexStyle: 1 },
        clearTimeout: window.clearTimeout,
        console,
        document,
        location,
        setTimeout: window.setTimeout,
        tocbot: { destroy() {} },
        window
    };

    vm.runInNewContext(
        readHeaderSource(),
        context
    );

    return {
        archiveToggle,
        alerts,
        body,
        context,
        document,
        documentListenerCount(name) {
            return (documentListeners.get(name) || new Set()).size;
        },
        fetchCalls,
        flushTimer(delay) {
            const timer = timers.find((candidate) => candidate.delay === delay);
            assert.ok(timer, `expected a ${delay}ms timer`);
            timers.splice(timers.indexOf(timer), 1);
            timer.callback();
        },
        form,
        goTop,
        header,
        pendingTimerDelays: () => timers.map((timer) => timer.delay),
        lazyWrap,
        loginPanel,
        nav,
        referer,
        reloadCount: () => reloadCount,
        searchForm,
        searchInput,
        setBanner(nextBanner) {
            selectors.set('.lazy-wrap', nextBanner ? [nextBanner] : []);
        },
        settingPanel,
        toggle,
        year
    };
}

test('mobile search focuses on open and blurs active input on close', () => {
    const environment = loadHeaderEnvironment();

    environment.context.VOID_Ui.toggleSearch();
    assert.equal(environment.searchForm.classList.contains('opened'), true);
    assert.equal(environment.searchInput.focused, true);

    environment.document.activeElement = environment.searchInput;
    environment.context.VOID_Ui.toggleSearch();
    assert.equal(environment.searchForm.classList.contains('opened'), false);
    assert.equal(environment.searchInput.focused, false);
    assert.equal(environment.searchInput.blurred, true);
});

test('scroll state toggles the return control and pull-up header at their existing thresholds', () => {
    const environment = loadHeaderEnvironment();

    environment.document.scrollingElement.scrollTop = 321;
    environment.context.VOID_Ui.checkHeader();
    assert.equal(environment.header.classList.contains('pull-up'), true);

    environment.document.scrollingElement.scrollTop = 320;
    environment.context.VOID_Ui.checkHeader();
    assert.equal(environment.header.classList.contains('pull-up'), false);

    environment.document.scrollingElement.scrollTop = 845;
    environment.context.VOID_Ui.checkGoTop();
    assert.equal(environment.goTop.classList.contains('show'), true);
    environment.document.scrollingElement.scrollTop = 844;
    environment.context.VOID_Ui.checkGoTop();
    assert.equal(environment.goTop.classList.contains('show'), false);

    environment.header.classList.add('pull-up');
    environment.setBanner(null);
    environment.document.scrollingElement.scrollTop = 900;
    environment.context.VOID_Ui.checkHeader();
    assert.equal(environment.header.classList.contains('pull-up'), false);

    environment.header.classList.add('pull-up');
    environment.context.VOID_Ui.updateScrollState();
    assert.equal(environment.header.classList.contains('pull-up'), false);
    assert.equal(environment.goTop.classList.contains('show'), true);
});

test('syncPageShell reconciles header banner classes, scroll state, and Headroom across page transitions', () => {
    const environment = loadHeaderEnvironment();
    const headroomEvents = [];

    environment.context.VOIDConfig.headerMode = 0;
    environment.context.VOID_Ui.headroomInstance = {
        pin() {
            headroomEvents.push('pin');
            environment.header.classList.remove('headroom--unpinned');
            environment.header.classList.add('headroom--pinned');
        },
        top() {
            headroomEvents.push('top');
            environment.header.classList.add('headroom--top');
            environment.header.classList.remove('headroom--not-top');
        },
        notTop() {
            headroomEvents.push('notTop');
            environment.header.classList.add('headroom--not-top');
            environment.header.classList.remove('headroom--top');
        }
    };

    // Simulate landing on a no-banner page at top after scrolling down on a previous page.
    environment.header.classList.add('pull-up');
    environment.header.classList.add('headroom--unpinned');
    environment.header.classList.add('headroom--not-top');
    environment.goTop.classList.add('show');
    environment.lazyWrap.classList.add('no-banner');
    environment.document.scrollingElement.scrollTop = 0;

    environment.context.VOID_Ui.syncPageShell();

    assert.equal(environment.header.classList.contains('force-dark'), true);
    assert.equal(environment.header.classList.contains('no-banner'), true);
    assert.equal(environment.header.classList.contains('pull-up'), false);
    assert.equal(environment.goTop.classList.contains('show'), false);
    assert.equal(environment.header.classList.contains('headroom--unpinned'), false);
    assert.equal(environment.header.classList.contains('headroom--pinned'), true);
    assert.equal(environment.header.classList.contains('headroom--top'), true);
    assert.deepEqual(headroomEvents, ['pin', 'top']);

    // Simulate transitioning to a large-cover page (no .lazy-wrap) at a restored scroll offset.
    headroomEvents.length = 0;
    environment.header.classList.add('pull-up');
    environment.header.classList.add('headroom--unpinned');
    environment.setBanner(null);
    environment.document.scrollingElement.scrollTop = 900;

    environment.context.VOID_Ui.syncPageShell();

    assert.equal(environment.header.classList.contains('force-dark'), false);
    assert.equal(environment.header.classList.contains('no-banner'), false);
    assert.equal(environment.header.classList.contains('pull-up'), false);
    assert.equal(environment.goTop.classList.contains('show'), true);
    assert.equal(environment.header.classList.contains('headroom--not-top'), true);
    assert.deepEqual(headroomEvents, ['pin', 'notTop']);

    // Simulate headerMode == 2: still syncs no-banner classes and go-top, skips pull-up.
    environment.context.VOIDConfig.headerMode = 2;
    environment.context.VOID_Ui.headroomInstance = null;
    environment.setBanner(environment.lazyWrap);
    environment.lazyWrap.classList.add('no-banner');
    environment.header.classList.add('pull-up');
    environment.document.scrollingElement.scrollTop = 0;

    environment.context.VOID_Ui.syncPageShell();

    assert.equal(environment.header.classList.contains('force-dark'), true);
    assert.equal(environment.header.classList.contains('no-banner'), true);
    assert.equal(environment.header.classList.contains('pull-up'), true);
    assert.equal(environment.goTop.classList.contains('show'), false);
});

test('mobile navigation preserves modal scroll lock and reset cleanup', () => {
    const environment = loadHeaderEnvironment();

    environment.body.classList.add('sidebar-show');
    environment.context.VOID_Ui.toggleNav(environment.toggle);

    assert.equal(environment.toggle.classList.contains('pushed'), true);
    assert.equal(environment.header.classList.contains('opened'), true);
    assert.equal(environment.body.classList.contains('modal-open'), true);
    assert.equal(environment.body.classList.contains('sidebar-show'), false);
    assert.equal(environment.body.style.top, '-240px');

    environment.context.VOID_Ui.reset();

    assert.equal(environment.toggle.classList.contains('pushed'), false);
    assert.equal(environment.header.classList.contains('opened'), false);
    assert.equal(environment.body.classList.contains('modal-open'), false);
    assert.equal(environment.body.style.top, '');
    assert.equal(environment.document.scrollingElement.scrollTop, 240);
});

test('setting panel keeps its delayed open and close transition contract', () => {
    const environment = loadHeaderEnvironment();

    environment.context.VOID_Ui.toggleSettingPanel();
    assert.equal(environment.settingPanel.hidden, false);
    assert.equal(environment.loginPanel.classList.contains('show'), false);
    assert.equal(environment.body.classList.contains('setting-panel-show'), false);

    environment.flushTimer(50);
    assert.equal(environment.body.classList.contains('setting-panel-show'), true);

    environment.context.VOID_Ui.toggleSettingPanel();
    assert.equal(environment.body.classList.contains('setting-panel-show'), false);
    assert.equal(environment.settingPanel.hidden, false);

    environment.flushTimer(300);
    assert.equal(environment.settingPanel.hidden, true);
});

test('closeSettingPanel exits early when already closed without scheduling timers', () => {
    const environment = loadHeaderEnvironment();

    assert.equal(environment.settingPanel.hidden, true);
    assert.equal(environment.context.VOID_Ui.settingPanelActive, false);
    assert.equal(environment.context.VOID_Ui.settingPanelTimer, null);

    environment.context.VOID_Ui.closeSettingPanel();
    assert.deepEqual(environment.pendingTimerDelays(), []);
    assert.equal(environment.context.VOID_Ui.settingPanelTimer, null);
});

test('scrollHandler coalesces scroll work into one rAF, reads before writes, and cancels on unbind', () => {
    const environment = loadHeaderEnvironment();
    const frames = new Map();
    const canceled = [];
    const ops = [];
    let nextFrame = 1;

    environment.context.window.requestAnimationFrame = (callback) => {
        const id = nextFrame++;
        frames.set(id, callback);
        return id;
    };
    environment.context.window.cancelAnimationFrame = (id) => {
        canceled.push(id);
        frames.delete(id);
    };

    const origGetContentHeight = environment.context.VOID_Util.getContentHeight;
    environment.context.VOID_Util.getContentHeight = (el) => {
        ops.push('read:banner');
        return origGetContentHeight(el);
    };
    const origGoTopToggle = environment.goTop.classList.toggle.bind(environment.goTop.classList);
    environment.goTop.classList.toggle = (name, force) => {
        ops.push('write:goTop');
        return origGoTopToggle(name, force);
    };
    const origHeaderToggle = environment.header.classList.toggle.bind(environment.header.classList);
    environment.header.classList.toggle = (name, force) => {
        ops.push('write:header');
        return origHeaderToggle(name, force);
    };

    environment.document.scrollingElement.scrollTop = 900;
    environment.context.VOID_Ui.scrollHandler();
    environment.context.VOID_Ui.scrollHandler();
    assert.equal(frames.size, 1);
    assert.deepEqual(ops, []);

    const [frameId, frameCb] = Array.from(frames.entries())[0];
    frames.delete(frameId);
    frameCb();
    assert.deepEqual(ops, ['read:banner', 'write:goTop', 'write:header']);
    assert.equal(environment.goTop.classList.contains('show'), true);
    assert.equal(environment.header.classList.contains('pull-up'), true);

    environment.context.VOID_Ui.scrollHandler();
    assert.equal(frames.size, 1);
    environment.context.VOID_Ui.unbindGlobalEvents();
    assert.equal(canceled.length, 1);
    assert.equal(frames.size, 0);
    assert.equal(environment.context.VOID_Ui.scrollRaf, null);
});

test('bindDismissEvents skips VOID_Util.clickIn when no dismissible overlay is open', () => {
    const environment = loadHeaderEnvironment();
    let clickInCalls = 0;
    const originalClickIn = environment.context.VOID_Util.clickIn;

    environment.context.VOID_Util.clickIn = (...args) => {
        clickInCalls += 1;
        return originalClickIn(...args);
    };

    environment.context.VOID_Ui.bindDismissEvents();
    environment.body.dispatch('click', {
        preventDefault() {},
        stopPropagation() {},
        target: createElement()
    });
    assert.equal(clickInCalls, 0);
});

test('login action refresh accepts a trimmed non-empty response', async () => {
    const environment = loadHeaderEnvironment();

    environment.loginPanel.classList.remove('show');
    environment.form.classList.add('need-refresh');
    environment.context.VOID_Ui.toggleLoginForm();

    assert.equal(environment.fetchCalls.length, 1);
    assert.equal(environment.fetchCalls[0].options.method, 'POST');
    assert.equal(environment.fetchCalls[0].url, environment.context.window.location.href);
    assert.equal(environment.fetchCalls[0].options.body, 'void_action=getLoginAction');
    assert.equal(environment.fetchCalls[0].options.credentials, 'same-origin');
    assert.equal(environment.referer.value, environment.context.window.location.href);

    const actionRequest = environment.context.VOID_Ui.loginActionRequest;
    environment.fetchCalls[0].resolveText('  /admin/login.php  ');
    await actionRequest;
    assert.equal(environment.form.getAttribute('action'), '/admin/login.php');
    assert.equal(environment.form.classList.contains('need-refresh'), false);
});

test('empty login action keeps the old action stale for a later retry', async () => {
    const environment = loadHeaderEnvironment();

    environment.loginPanel.classList.remove('show');
    environment.form.classList.add('need-refresh');
    environment.context.VOID_Ui.toggleLoginForm();
    const actionRequest = environment.context.VOID_Ui.loginActionRequest;
    environment.fetchCalls[0].resolveText('  ');
    await actionRequest;

    assert.equal(environment.form.getAttribute('action'), '/old-login');
    assert.equal(environment.form.classList.contains('need-refresh'), true);
});

test('login action failure warns and reloads after the existing delay', async () => {
    const environment = loadHeaderEnvironment();

    environment.loginPanel.classList.remove('show');
    environment.form.classList.add('need-refresh');
    environment.context.VOID_Ui.toggleLoginForm();
    const actionRequest = environment.context.VOID_Ui.loginActionRequest;
    environment.fetchCalls[0].reject(new Error('network'));
    await actionRequest;

    assert.deepEqual(environment.alerts, ['请求登陆参数错误。请在刷新后尝试登陆。']);
    assert.equal(environment.reloadCount(), 0);

    environment.flushTimer(1000);
    assert.equal(environment.reloadCount(), 1);
});

test('login action HTTP errors use the same warning and reload fallback', async () => {
    const environment = loadHeaderEnvironment();

    environment.loginPanel.classList.remove('show');
    environment.form.classList.add('need-refresh');
    environment.context.VOID_Ui.toggleLoginForm();
    const actionRequest = environment.context.VOID_Ui.loginActionRequest;
    environment.fetchCalls[0].resolveText('unavailable', false);
    await actionRequest;

    assert.deepEqual(environment.alerts, ['请求登陆参数错误。请在刷新后尝试登陆。']);
    environment.flushTimer(1000);
    assert.equal(environment.reloadCount(), 1);
});

test('PJAX invalidation ignores stale login work and fetches the new action', async () => {
    const environment = loadHeaderEnvironment();

    environment.loginPanel.classList.remove('show');
    environment.form.classList.add('need-refresh');
    environment.context.VOID_Ui.toggleLoginForm();
    assert.equal(environment.fetchCalls.length, 1);

    const staleRequest = environment.context.VOID_Ui.loginActionRequest;
    environment.context.VOID_Ui.invalidateLoginAction();
    environment.context.window.location.href = 'https://example.test/archives/246.html';
    environment.fetchCalls[0].resolveText('/stale-login');
    await staleRequest;

    assert.equal(environment.form.getAttribute('action'), '/old-login');
    assert.equal(environment.form.classList.contains('need-refresh'), true);

    environment.context.VOID_Ui.toggleLoginForm();
    environment.context.VOID_Ui.toggleLoginForm();
    assert.equal(environment.fetchCalls.length, 2);
    assert.equal(environment.fetchCalls[1].url, 'https://example.test/archives/246.html');
});

test('a successful login action refresh clears its deadline', async () => {
    const environment = loadHeaderEnvironment();

    environment.loginPanel.classList.remove('show');
    environment.form.classList.add('need-refresh');
    environment.context.VOID_Ui.toggleLoginForm();
    assert.deepEqual(environment.pendingTimerDelays(), [8000]);

    const actionRequest = environment.context.VOID_Ui.loginActionRequest;
    environment.fetchCalls[0].resolveText('/admin/login.php');
    await actionRequest;
    assert.deepEqual(environment.pendingTimerDelays(), []);
    assert.equal(environment.context.VOID_Ui.loginActionTimer, null);
});

test('a hung login action refresh times out without reloading and can be retried', async () => {
    const environment = loadHeaderEnvironment();

    environment.context.window.AbortController = AbortController;
    environment.loginPanel.classList.remove('show');
    environment.form.classList.add('need-refresh');
    environment.context.VOID_Ui.toggleLoginForm();
    const staleRequest = environment.context.VOID_Ui.loginActionRequest;

    environment.flushTimer(8000);
    assert.deepEqual(environment.alerts, ['请求登录参数超时，请重新打开登录面板再试。']);
    assert.equal(environment.fetchCalls[0].options.signal.aborted, true);
    assert.equal(environment.context.VOID_Ui.loginActionRequest, null);
    assert.equal(environment.form.classList.contains('need-refresh'), true);
    assert.deepEqual(environment.pendingTimerDelays(), []);

    // A response that still arrives later belongs to the abandoned request.
    environment.fetchCalls[0].resolveText('/stale-login');
    await staleRequest;
    assert.equal(environment.form.getAttribute('action'), '/old-login');
    assert.equal(environment.reloadCount(), 0);
    assert.equal(environment.alerts.length, 1);

    environment.context.VOID_Ui.toggleLoginForm();
    environment.context.VOID_Ui.toggleLoginForm();
    assert.equal(environment.fetchCalls.length, 2);
    const retry = environment.context.VOID_Ui.loginActionRequest;
    environment.fetchCalls[1].resolveText('/admin/login.php');
    await retry;
    assert.equal(environment.form.getAttribute('action'), '/admin/login.php');
    assert.equal(environment.form.classList.contains('need-refresh'), false);
});

test('PJAX invalidation clears the login action deadline silently', () => {
    const environment = loadHeaderEnvironment();

    environment.loginPanel.classList.remove('show');
    environment.form.classList.add('need-refresh');
    environment.context.VOID_Ui.toggleLoginForm();
    environment.context.VOID_Ui.invalidateLoginAction();

    assert.deepEqual(environment.pendingTimerDelays(), []);
    assert.deepEqual(environment.alerts, []);
});

test('current-generation AbortError releases login action without alerting or reloading', async () => {
    const environment = loadHeaderEnvironment();
    const abortError = new Error('aborted');
    abortError.name = 'AbortError';

    environment.loginPanel.classList.remove('show');
    environment.form.classList.add('need-refresh');
    environment.context.VOID_Ui.toggleLoginForm();

    const actionRequest = environment.context.VOID_Ui.loginActionRequest;
    environment.fetchCalls[0].reject(abortError);
    await actionRequest;

    assert.equal(environment.context.VOID_Ui.loginActionRequest, null);
    assert.equal(environment.context.VOID_Ui.loginActionTimer, null);
    assert.equal(environment.context.VOID_Ui.loginActionController, null);
    assert.deepEqual(environment.pendingTimerDelays(), []);
    assert.deepEqual(environment.alerts, []);
    assert.equal(environment.reloadCount(), 0);
});

test('throttle clears pending trailing timers on atleast execution and updates previous in timer callback', () => {
    const environment = loadHeaderEnvironment();
    let now = 1000;
    let calls = 0;

    environment.context.Date = { now: () => now };
    const throttled = environment.context.VOID_Util.throttle(() => {
        calls += 1;
    }, 100, 200);

    throttled();
    assert.equal(calls, 0);
    assert.deepEqual(environment.pendingTimerDelays(), [100]);

    // Crossing atleast runs immediately and clears the pending trailing timer.
    now = 1250;
    throttled();
    assert.equal(calls, 1);
    assert.deepEqual(environment.pendingTimerDelays(), []);

    // Trailing timer execution updates previous so the next call does not immediately double-fire.
    now = 1300;
    throttled();
    assert.deepEqual(environment.pendingTimerDelays(), [100]);
    now = 1400;
    environment.flushTimer(100);
    assert.equal(calls, 2);

    now = 1480;
    throttled();
    assert.equal(calls, 2, 'previous updated at 1400 prevents immediate firing at 1480');
    assert.deepEqual(environment.pendingTimerDelays(), [100]);
});

test('TOC, click containment, archive toggles, and global listeners use native state', () => {
    const environment = loadHeaderEnvironment();
    const child = environment.searchInput;

    environment.context.TOC.open();
    assert.equal(environment.body.classList.contains('sidebar-show'), true);
    environment.context.TOC.toggle();
    assert.equal(environment.body.classList.contains('sidebar-show'), false);
    assert.equal(environment.context.VOID_Util.clickIn({ target: child }, '.mobile-search-form'), true);
    assert.equal(environment.context.VOID_Util.clickIn({ target: child }, '#setting-panel'), false);

    environment.context.VOID_Ui.toggleArchive(environment.archiveToggle);
    assert.equal(environment.archiveToggle.textContent, '-');
    assert.equal(environment.year.classList.contains('shrink'), false);
    assert.equal(environment.year.style.maxHeight, '196px');
    environment.context.VOID_Ui.toggleArchive(environment.archiveToggle);
    assert.equal(environment.archiveToggle.textContent, '+');
    assert.equal(environment.year.style.maxHeight, '0');

    environment.context.VOID_Ui.adjustTextsize(true);
    assert.equal(environment.body.getAttribute('fontsize'), '4');
    assert.match(environment.document.cookie, /^textsize=4;/);

    assert.equal(environment.documentListenerCount('scroll'), 1);
    environment.context.VOID_Ui.bindGlobalEvents();
    environment.context.VOID_Ui.bindGlobalEvents();
    assert.equal(environment.documentListenerCount('scroll'), 1);
    environment.context.VOID_Ui.unbindGlobalEvents();
    assert.equal(environment.documentListenerCount('scroll'), 0);
    assert.equal(environment.context.VOID_Ui.globalEventsBound, false);

    environment.context.VOID_Ui.bindDismissEvents();
    environment.context.VOID_Ui.bindDismissEvents();
    assert.equal(environment.body.listenerCount('click'), 1);
    environment.searchForm.classList.add('opened');
    const event = {
        prevented: false,
        stopped: false,
        preventDefault() { this.prevented = true; },
        stopPropagation() { this.stopped = true; },
        target: createElement()
    };
    environment.body.dispatch('click', event);
    assert.equal(environment.searchForm.classList.contains('opened'), false);
    assert.equal(event.prevented, true);
    assert.equal(event.stopped, true);
});

test('Headroom initialization and destruction own one instance per header', () => {
    const environment = loadHeaderEnvironment();
    const instances = [];

    environment.context.VOIDConfig.headerMode = 0;
    environment.context.Headroom = function (element, options) {
        const instance = {
            destroyCount: 0,
            element,
            initCount: 0,
            options,
            destroy() {
                this.destroyCount += 1;
            },
            init() {
                this.initCount += 1;
            }
        };
        instances.push(instance);
        return instance;
    };

    environment.context.VOID_Ui.headroom();
    environment.context.VOID_Ui.headroom();
    assert.equal(instances.length, 1);
    assert.equal(instances[0].element, environment.header);
    assert.equal(instances[0].options.offset, 60);
    assert.equal(instances[0].initCount, 1);

    environment.context.VOID_Ui.destroyHeadroom();
    environment.context.VOID_Ui.destroyHeadroom();
    assert.equal(instances[0].destroyCount, 1);
    assert.equal(environment.context.VOID_Ui.headroomInstance, null);

    environment.context.VOID_Ui.headroom();
    assert.equal(instances.length, 2);
    assert.equal(instances[1].initCount, 1);
});

test('stage 6 removes jQuery from the frontend build boundary', () => {
    const headerSource = readHeaderSource();
    const bannerTemplate = fs.readFileSync(path.resolve(__dirname, '../../includes/banner.php'), 'utf8');
    const footerTemplate = fs.readFileSync(path.resolve(__dirname, '../../includes/footer.php'), 'utf8');
    const headerStyles = fs.readFileSync(path.resolve(__dirname, '../../assets/parts/_header.scss'), 'utf8');
    const gulpfile = fs.readFileSync(path.resolve(__dirname, '../../gulpfile.js'), 'utf8');
    const jQueryReference = /\$\s*\(|\$\s*\.|\bjQuery\b/;

    assert.doesNotMatch(headerSource, jQueryReference);
    assert.doesNotMatch(headerSource, /\bResizeSensor\b/);
    assert.match(headerSource, /new Masonry\(this\.container,/);
    assert.doesNotMatch(gulpfile, /ResizeSensor/);
    assert.equal(fs.existsSync(path.resolve(__dirname, '../../assets/libs/header/ResizeSensor')), false);
    assert.doesNotMatch(gulpfile, /assets\/libs\/header\/jquery\/jquery\.min\.js/);
    assert.equal(fs.existsSync(path.resolve(__dirname, '../../assets/libs/header/jquery/jquery.min.js')), false);
    assert.equal(fs.existsSync(path.resolve(__dirname, '../../assets/libs/header/masonry/masonry.min.js')), true);
    assert.doesNotMatch(bannerTemplate, jQueryReference);
    assert.doesNotMatch(footerTemplate, jQueryReference);
    assert.match(headerStyles, /transition: opacity 0\.2s[^;]+visibility 0s linear 0\.2s/);
    assert.match(headerStyles, /#nav-mobile\{[\s\S]*?display: block;/);
    assert.match(headerStyles, /header\.opened \+ #nav-mobile/);
    assert.match(headerStyles, /prefers-reduced-motion: reduce/);
});
