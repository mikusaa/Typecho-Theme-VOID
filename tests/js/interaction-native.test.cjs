const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { readVoidModule } = require('./helpers/void-source.cjs');

const bootstrapSource = readVoidModule('bootstrap');
const interactionsSource = readVoidModule('interactions');
const runtimeSource = readVoidModule('runtime');

class FakeClassList {
    constructor(element) {
        this.element = element;
    }

    add(...names) {
        const values = new Set(this.element.className.split(/\s+/).filter(Boolean));
        names.forEach((name) => values.add(name));
        this.element.className = Array.from(values).join(' ');
    }

    contains(name) {
        return this.element.className.split(/\s+/).includes(name);
    }

    remove(...names) {
        const removeSet = new Set(names);
        const values = this.element.className.split(/\s+/).filter((item) => item && !removeSet.has(item));
        this.element.className = values.join(' ');
    }

    toggle(name) {
        const values = new Set(this.element.className.split(/\s+/).filter(Boolean));
        if (values.has(name)) {
            values.delete(name);
        } else {
            values.add(name);
        }
        this.element.className = Array.from(values).join(' ');
        return values.has(name);
    }
}

class FakeElement {
    constructor(tagName, text = '') {
        this.attributes = new Map();
        this.children = [];
        this.className = '';
        this.classList = new FakeClassList(this);
        this.listeners = new Map();
        this.parentNode = null;
        this.style = {};
        this.tagName = String(tagName || '').toUpperCase();
        this._textContent = String(text);
    }

    get firstChild() {
        return this.children[0] || null;
    }

    get parentElement() {
        return this.parentNode;
    }

    get textContent() {
        return this._textContent + this.children.map((child) => child.textContent).join('');
    }

    set textContent(value) {
        this.children = [];
        this._textContent = String(value);
    }

    addEventListener(name, listener) {
        const listeners = this.listeners.get(name) || [];
        listeners.push(listener);
        this.listeners.set(name, listeners);
    }

    appendChild(child) {
        child.parentNode = this;
        this.children.push(child);
        return child;
    }

    closest(selector) {
        let current = this;
        while (current) {
            if ((selector === '.clipboard' && current.classList.contains('clipboard'))
                || (selector === 'pre' && current.tagName === 'PRE')) {
                return current;
            }
            current = current.parentNode;
        }
        return null;
    }

    contains(candidate) {
        if (candidate === this) {
            return true;
        }
        return this.children.some((child) => child.contains(candidate));
    }

    getAttribute(name) {
        return this.attributes.has(name) ? this.attributes.get(name) : null;
    }

    insertBefore(child, reference) {
        child.parentNode = this;
        const index = reference ? this.children.indexOf(reference) : -1;
        if (index < 0) {
            this.children.push(child);
        } else {
            this.children.splice(index, 0, child);
        }
        return child;
    }

    querySelector(selector) {
        const match = (element) => (selector === '.value' && element.classList.contains('value'))
            || (selector === '.clipboard' && element.classList.contains('clipboard'))
            || (selector === 'code' && element.tagName === 'CODE');
        for (const child of this.children) {
            if (match(child)) {
                return child;
            }
            const nested = child.querySelector(selector);
            if (nested) {
                return nested;
            }
        }
        return null;
    }

    querySelectorAll(selector) {
        const result = [];
        const match = (element) => selector === 'pre' && element.tagName === 'PRE';
        for (const child of this.children) {
            if (match(child)) {
                result.push(child);
            }
            result.push(...child.querySelectorAll(selector));
        }
        return result;
    }

    removeChild(child) {
        this.children = this.children.filter((candidate) => candidate !== child);
        child.parentNode = null;
        return child;
    }

    setAttribute(name, value) {
        this.attributes.set(name, String(value));
        if (name === 'class') {
            this.className = String(value);
        }
    }
}

function createVoteButton({ id = '42', table = 'content', type = 'up', comment = false } = {}) {
    const button = new FakeElement('a');
    const value = new FakeElement('span', '7');
    button.className = comment ? 'vote-button comment-vote' : 'vote-button';
    button.setAttribute('data-item-id', id);
    button.setAttribute('data-table', table);
    button.setAttribute('data-type', type);
    value.className = 'value';
    button.appendChild(value);
    return { button, value };
}

function loadVote(options = {}) {
    const start = interactionsSource.indexOf('var VOID_Vote = {');
    const end = interactionsSource.indexOf('\n\nvar Share = {', start);
    const alerts = [];
    const cookieWrites = [];
    const cookies = new Map(Object.entries(options.cookies || {}));
    const buttons = options.buttons || [];
    const comments = options.comments || new Map();
    const fetchCalls = [];
    const timers = [];
    let nextTimerId = 1;
    const fetchImpl = options.fetchImpl || (() => Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ code: 200 })
    }));
    const cookieReads = [];
    const context = vm.createContext({
        JSON,
        Promise,
        VOID: {
            alert(message) {
                alerts.push(message);
            }
        },
        VOIDConfig: { votePath: 'https://blog.example.test/action/void?' },
        VOID_Util: {
            getCookie(name) {
                cookieReads.push(name);
                return cookies.has(name) ? cookies.get(name) : null;
            },
            setCookie(name, value, lifetime) {
                cookies.set(name, value);
                cookieWrites.push({ lifetime, name, value });
            }
        },
        document: {
            getElementById(id) {
                return comments.get(id) || null;
            },
            querySelectorAll(selector) {
                return selector === '.vote-button' ? buttons : [];
            }
        },
        window: {
            AbortController: options.AbortController,
            clearTimeout(id) {
                const index = timers.findIndex((timer) => timer.id === id);
                if (index !== -1) timers.splice(index, 1);
            },
            fetch(url, request) {
                fetchCalls.push({ request, url });
                return fetchImpl(url, request);
            },
            setTimeout(callback, delay) {
                const id = nextTimerId++;
                timers.push({ callback, delay, id });
                return id;
            }
        }
    });

    assert.notEqual(start, -1);
    assert.notEqual(end, -1);
    vm.runInContext(interactionsSource.slice(start, end), context);
    return {
        alerts,
        cookieReads,
        cookieWrites,
        cookies,
        fetchCalls,
        flushTimer(delay) {
            const index = timers.findIndex((timer) => timer.delay === delay);
            assert.notEqual(index, -1, `expected a ${delay}ms timer`);
            timers.splice(index, 1)[0].callback();
        },
        pendingTimerDelays: () => timers.map((timer) => timer.delay),
        vote: context.VOID_Vote
    };
}

function createBottomEnvironment(options = {}) {
    const body = new FakeElement('body');
    const pre = new FakeElement('pre');
    const code = new FakeElement('code', 'const answer = 42;');
    const uptime = options.withoutUptime ? null : new FakeElement('button');
    const readyListeners = [];
    const intervals = [];
    const timeouts = [];
    let nextTimeoutId = 1;
    const alerts = [];
    const clipboardWrites = [];
    const document = {
        body,
        hidden: false,
        readyState: 'loading',
        addEventListener(name, listener, listenerOptions) {
            readyListeners.push({ listener, name, options: listenerOptions });
        },
        createElement(tagName) {
            const element = new FakeElement(tagName);
            if (String(tagName).toLowerCase() === 'textarea') {
                element.focus = () => { element.focused = true; };
                element.select = () => { element.selected = true; };
                element.setSelectionRange = (startValue, endValue) => {
                    element.selectionRange = [startValue, endValue];
                };
            }
            return element;
        },
        createElementNS(namespace, tagName) {
            const element = new FakeElement(tagName);
            element.namespace = namespace;
            return element;
        },
        execCommand(command) {
            document.execCommandCalls.push(command);
            return options.execCommandResult !== false;
        },
        execCommandCalls: [],
        getElementById(id) {
            return id === 'uptime' ? uptime : null;
        },
        querySelectorAll(selector) {
            return selector === 'pre' ? body.querySelectorAll('pre') : [];
        }
    };
    pre.appendChild(code);
    body.appendChild(pre);
    if (uptime) {
        body.appendChild(uptime);
    }

    let dateParseCalls = 0;
    let currentTime = 'currentTime' in options ? options.currentTime : '2020-01-03T01:02:03Z';
    class FixedDate extends Date {
        constructor(...args) {
            super(...(args.length ? args : [currentTime]));
        }

        static parse(value) {
            dateParseCalls += 1;
            return Date.parse(value);
        }
    }

    const navigator = options.navigator || {
        clipboard: {
            writeText(text) {
                clipboardWrites.push(text);
                return Promise.resolve();
            }
        }
    };
    const calls = [];
    const window = {
        clearTimeout(id) {
            const index = timeouts.findIndex((timer) => timer.id === id);
            if (index >= 0) {
                timeouts.splice(index, 1);
            }
        },
        isSecureContext: options.isSecureContext !== false,
        navigator,
        setInterval(callback, delay) {
            intervals.push({ callback, delay });
            return intervals.length;
        },
        setTimeout(callback, delay) {
            const id = nextTimeoutId;
            nextTimeoutId += 1;
            timeouts.push({ id, callback, delay });
            return id;
        }
    };
    window.window = window;
    const context = vm.createContext({
        Date: FixedDate,
        Error,
        Promise,
        VOID: {
            alert(message) { alerts.push(message); },
            bindPjaxLifecycle() { calls.push('bindPjax'); },
            init() { calls.push('init'); }
        },
        VOIDConfig: {
            PJAX: true,
            buildTime: 'buildTime' in options ? options.buildTime : '2020-01-01T00:00:00Z'
        },
        document,
        navigator,
        window
    });
    vm.runInContext(bootstrapSource, context);

    return {
        alerts,
        body,
        calls,
        clipboardWrites,
        code,
        context,
        dateParseCalls: () => dateParseCalls,
        document,
        intervals,
        pre,
        readyListeners,
        setCurrentTime(value) {
            currentTime = value;
        },
        timeouts,
        uptime
    };
}

test('stage 2B interaction boundaries contain no jQuery calls', () => {
    const jQueryReference = /\$\s*\(|\$\s*\.|\bjQuery\b/;

    assert.doesNotMatch(runtimeSource, jQueryReference);
    assert.doesNotMatch(interactionsSource, jQueryReference);
    assert.doesNotMatch(bootstrapSource, jQueryReference);
    assert.match(interactionsSource, /window\.fetch\(/);
});

test('vote 200 keeps the JSON request, cookie lifetime, count, and duplicate guard', async () => {
    let resolveFetch;
    const response = new Promise((resolve) => { resolveFetch = resolve; });
    const { button, value } = createVoteButton();
    const runtime = loadVote({ fetchImpl: () => response });

    const pending = runtime.vote.vote(button);
    assert.equal(runtime.vote.vote(button), undefined);
    assert.equal(runtime.fetchCalls.length, 1);
    assert.equal(runtime.fetchCalls[0].url, 'https://blog.example.test/action/void?content');
    assert.deepEqual(JSON.parse(JSON.stringify(runtime.fetchCalls[0].request)), {
        body: JSON.stringify({ id: 42, type: 'up' }),
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        method: 'POST'
    });

    resolveFetch({ ok: true, json: () => Promise.resolve({ code: 200 }) });
    await pending;
    assert.equal(button.classList.contains('done'), true);
    assert.equal(value.textContent, '8');
    assert.deepEqual(runtime.cookieWrites, [{
        lifetime: 3600 * 24 * 90,
        name: 'void_vote_content_up',
        value: ',42,'
    }]);

    runtime.vote.vote(button);
    assert.equal(runtime.fetchCalls.length, 1);
    assert.deepEqual(runtime.alerts, ['您已经投过票了~']);
});

test('concurrent votes re-read the shared cookie without clobbering earlier IDs and guard NaN counts', async () => {
    const resolvers = [];
    const first = createVoteButton({ id: '10', table: 'comment', type: 'up', comment: true });
    const second = createVoteButton({ id: '11', table: 'comment', type: 'up', comment: true });
    second.value.textContent = 'not-a-number';
    const runtime = loadVote({
        fetchImpl: () => new Promise((resolve) => {
            resolvers.push(resolve);
        })
    });

    const firstVote = runtime.vote.vote(first.button);
    const secondVote = runtime.vote.vote(second.button);
    assert.equal(runtime.fetchCalls.length, 2);

    resolvers[0]({ ok: true, json: () => Promise.resolve({ code: 200 }) });
    await firstVote;
    resolvers[1]({ ok: true, json: () => Promise.resolve({ code: 200 }) });
    await secondVote;

    assert.equal(runtime.cookies.get('void_vote_comment_up'), ',10,11,');
    assert.equal(first.value.textContent, '8');
    assert.equal(second.value.textContent, 'not-a-number');
});

test('vote 302 and 403 preserve their cookie and message contracts', async () => {
    const duplicate = createVoteButton({ id: '7', table: 'comment' });
    const duplicateRuntime = loadVote({
        fetchImpl: () => Promise.resolve({ ok: true, json: () => Promise.resolve({ code: 302 }) })
    });
    await duplicateRuntime.vote.vote(duplicate.button);
    assert.equal(duplicate.button.classList.contains('done'), true);
    assert.equal(duplicate.value.textContent, '7');
    assert.deepEqual(duplicateRuntime.alerts, ['您好像已经投过票了呢～']);
    assert.equal(duplicateRuntime.cookieWrites.length, 1);

    const changed = createVoteButton({ id: '8', table: 'comment', type: 'down' });
    const changedRuntime = loadVote({
        fetchImpl: () => Promise.resolve({ ok: true, json: () => Promise.resolve({ code: 403 }) })
    });
    await changedRuntime.vote.vote(changed.button);
    assert.equal(changed.button.classList.contains('done'), false);
    assert.deepEqual(changedRuntime.alerts, ['暂不支持更改投票哦～']);
    assert.equal(changedRuntime.cookieWrites.length, 0);
});

test('vote reports HTTP, malformed JSON, and network failures without recording a vote', async () => {
    const cases = [
        () => Promise.resolve({ ok: false, json: () => Promise.resolve({ code: 200 }) }),
        () => Promise.resolve({ ok: true, json: () => Promise.reject(new SyntaxError('bad json')) }),
        () => Promise.reject(new Error('offline'))
    ];

    for (const fetchImpl of cases) {
        const { button } = createVoteButton();
        const runtime = loadVote({ fetchImpl });
        await runtime.vote.vote(button);
        assert.equal(button.classList.contains('done'), false);
        assert.equal(runtime.cookieWrites.length, 0);
        assert.deepEqual(runtime.alerts, ['投票失败 o(╥﹏╥)o，请稍后重试']);
    }
});

test('a settled vote clears its deadline', async () => {
    const { button } = createVoteButton();
    const runtime = loadVote();

    const pending = runtime.vote.vote(button);
    assert.deepEqual(runtime.pendingTimerDelays(), [10000]);
    await pending;
    assert.deepEqual(runtime.pendingTimerDelays(), []);
    assert.equal(runtime.vote.pendingItems.has(button), false);
});

test('a hung vote request or JSON body times out, unlocks the button, and ignores the late result', async () => {
    for (const stage of ['request', 'body']) {
        const responses = [];
        const { button, value } = createVoteButton();
        const runtime = loadVote({
            AbortController,
            fetchImpl: () => new Promise((resolve, reject) => {
                responses.push({ reject, resolve });
            })
        });

        const stale = runtime.vote.vote(button);
        let finishBody;
        if (stage === 'body') {
            responses[0].resolve({
                ok: true,
                json: () => new Promise((resolve) => { finishBody = resolve; })
            });
            await new Promise((resolve) => setImmediate(resolve));
            assert.equal(typeof finishBody, 'function');
        }
        runtime.flushTimer(10000);
        assert.deepEqual(runtime.alerts, ['投票等待超时，结果尚未确认，请刷新页面后再操作。']);
        assert.equal(runtime.fetchCalls[0].request.signal.aborted, true);
        assert.equal(runtime.vote.pendingItems.has(button), false);

        // The button is usable again before the abandoned request settles.
        const retry = runtime.vote.vote(button);
        assert.equal(runtime.fetchCalls.length, 2);

        if (stage === 'body') {
            finishBody({ code: 200 });
        } else {
            responses[0].resolve({ ok: true, json: () => Promise.resolve({ code: 200 }) });
        }
        await stale;
        assert.equal(value.textContent, '7');
        assert.equal(button.classList.contains('done'), false);
        assert.equal(runtime.cookieWrites.length, 0);
        assert.equal(runtime.alerts.length, 1);
        assert.equal(runtime.vote.pendingItems.has(button), true);

        responses[1].resolve({ ok: true, json: () => Promise.resolve({ code: 302 }) });
        await retry;
        assert.equal(button.classList.contains('done'), true);
        assert.equal(runtime.cookieWrites.length, 1);
        assert.deepEqual(runtime.alerts.slice(1), ['您好像已经投过票了呢～']);
        assert.deepEqual(runtime.pendingTimerDelays(), []);
    }
});

test('a vote whose button was replaced records the result without alerting the new page', async () => {
    for (const fetchImpl of [
        () => Promise.resolve({ ok: true, json: () => Promise.resolve({ code: 302 }) }),
        () => Promise.reject(new Error('offline'))
    ]) {
        const { button } = createVoteButton();
        const runtime = loadVote({ fetchImpl });

        const pending = runtime.vote.vote(button);
        button.isConnected = false;
        await pending;
        assert.deepEqual(runtime.alerts, []);
        assert.equal(runtime.vote.pendingItems.has(button), false);
    }
});

test('comment votes reject an opposite local vote and reload and fold use native DOM state', () => {
    const { button } = createVoteButton({ id: '9', table: 'comment', type: 'up', comment: true });
    const comment = new FakeElement('article');
    const trigger = new FakeElement('a');
    const runtime = loadVote({
        buttons: [button],
        comments: new Map([['comment-9', comment]]),
        cookies: {
            void_vote_comment_down: ',9,'
        },
        fetchImpl: () => {
            throw new Error('fetch should not run');
        }
    });

    runtime.vote.vote(button);
    assert.deepEqual(runtime.alerts, ['暂不支持更改投票哦～']);
    assert.equal(runtime.fetchCalls.length, 0);
    runtime.cookies.set('void_vote_comment_up', ',9,');
    runtime.vote.reload();
    assert.equal(button.classList.contains('done'), true);

    runtime.vote.toggleFoldComment(9, trigger);
    assert.equal(comment.classList.contains('fold'), true);
    assert.equal(trigger.textContent, '点击展开');
    runtime.vote.toggleFoldComment(9, trigger);
    assert.equal(comment.classList.contains('fold'), false);
    assert.equal(trigger.textContent, '还是叠上吧');
});

test('VOID_Vote.reload memoizes cookie lookups per name and supports scoped roots', () => {
    const first = createVoteButton({ id: '1', table: 'comment', type: 'up', comment: true });
    const second = createVoteButton({ id: '2', table: 'comment', type: 'up', comment: true });
    const third = createVoteButton({ id: '3', table: 'comment', type: 'down', comment: true });
    const fourth = createVoteButton({ id: '4', table: 'comment', type: 'down', comment: true });
    const outside = createVoteButton({ id: '5', table: 'content', type: 'up' });
    const runtime = loadVote({
        buttons: [outside.button],
        cookies: {
            void_vote_comment_up: ',1,',
            void_vote_comment_down: ',4,',
            void_vote_content_up: ',5,'
        }
    });
    const scopedRoot = {
        querySelectorAll(selector) {
            return selector === '.vote-button'
                ? [first.button, second.button, third.button, fourth.button]
                : [];
        }
    };

    runtime.vote.reload(scopedRoot);

    assert.deepEqual(runtime.cookieReads, ['void_vote_comment_up', 'void_vote_comment_down']);
    assert.equal(first.button.classList.contains('done'), true);
    assert.equal(second.button.classList.contains('done'), false);
    assert.equal(third.button.classList.contains('done'), false);
    assert.equal(fourth.button.classList.contains('done'), true);
    assert.equal(outside.button.classList.contains('done'), false);
});

test('native ready initializes once while runtime and clipboard follow replaced DOM', async () => {
    const runtime = createBottomEnvironment();

    assert.equal(runtime.readyListeners.length, 1);
    assert.equal(runtime.readyListeners[0].name, 'DOMContentLoaded');
    assert.equal(runtime.readyListeners[0].options.once, true);
    assert.equal(runtime.intervals.length, 0);

    runtime.readyListeners[0].listener();
    assert.deepEqual(runtime.calls, ['bindPjax', 'init']);
    assert.equal(runtime.pre.children.filter((item) => item.classList.contains('clipboard')).length, 1);
    assert.equal((runtime.body.listeners.get('click') || []).length, 1);
    assert.equal(runtime.intervals.length, 1);
    assert.equal(runtime.intervals[0].delay, 1000);
    assert.equal(runtime.uptime.textContent, '2 天 1 小时 2 分 3 秒');
    assert.equal(runtime.uptime.getAttribute('title'), '点击切换时间视角（当前：天数）');

    runtime.context.loadClipboard();
    runtime.context.bindClipboard();
    assert.equal(runtime.pre.children.filter((item) => item.classList.contains('clipboard')).length, 1);
    assert.equal((runtime.body.listeners.get('click') || []).length, 1);

    runtime.document.hidden = true;
    runtime.setCurrentTime('2020-01-03T01:02:10Z');
    runtime.intervals[0].callback();
    assert.equal(runtime.uptime.textContent, '2 天 1 小时 2 分 3 秒', 'hidden tab must skip uptime tick');

    runtime.document.hidden = false;
    runtime.intervals[0].callback();
    assert.equal(runtime.uptime.textContent, '2 天 1 小时 2 分 10 秒');
    assert.equal(runtime.dateParseCalls(), 1, 'buildTime must be parsed once');

    const button = runtime.pre.children[0];
    const icon = button.children[0];
    assert.equal(button.tagName, 'BUTTON');
    assert.equal(button.type, 'button');
    assert.equal(button.getAttribute('aria-label'), '复制代码');
    assert.equal(button.getAttribute('title'), '复制代码');
    runtime.body.listeners.get('click')[0]({ target: icon });
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(runtime.clipboardWrites, ['const answer = 42;']);
    assert.deepEqual(runtime.alerts, ['复制成功']);
});

test('bootstrap skips uptime interval when #uptime is missing or buildTime is invalid', () => {
    const noElement = createBottomEnvironment({ withoutUptime: true });
    noElement.readyListeners[0].listener();
    assert.equal(noElement.intervals.length, 0);

    const invalidTime = createBottomEnvironment({ buildTime: 'not-a-date' });
    invalidTime.readyListeners[0].listener();
    assert.equal(invalidTime.intervals.length, 0);
    assert.equal(invalidTime.uptime.textContent, '');
});

test('uptime cycles across four views, honors real calendar years, milestones, and rapid-click easter egg', () => {
    const runtime = createBottomEnvironment({
        buildTime: '2020-02-29T12:00:00Z',
        currentTime: '2025-03-10T16:05:06Z'
    });
    runtime.readyListeners[0].listener();
    const clickHandler = runtime.uptime.listeners.get('click')[0];

    assert.equal(runtime.uptime.textContent, '1836 天 4 小时 5 分 6 秒');

    clickHandler();
    assert.equal(runtime.uptime.textContent, '5 年 10 天 4 小时 5 分 6 秒');
    assert.equal(runtime.uptime.getAttribute('title'), '点击切换时间视角（当前：周年）');

    clickHandler();
    assert.match(runtime.uptime.textContent, /^始于 2020-02-29 · 已走过 158,645,106 秒$/);
    assert.equal(runtime.uptime.getAttribute('title'), '点击切换时间视角（当前：建站日与总秒数）');

    clickHandler();
    assert.match(runtime.uptime.textContent, /^地球已公转 \d+\.\d{7} 圈 · 光走了 \d+\.\d{7} 光年$/);
    assert.equal(runtime.uptime.getAttribute('title'), '点击切换时间视角（当前：宇宙尺度）');

    clickHandler();
    assert.equal(runtime.uptime.textContent, '1836 天 4 小时 5 分 6 秒');

    // Rapid clicks (6 within 2.5s window) trigger temporary easter line without losing current view.
    runtime.setCurrentTime('2025-03-10T16:05:10Z');
    for (let i = 0; i < 6; i += 1) {
        clickHandler();
    }
    assert.equal(runtime.uptime.classList.contains('is-easter'), true);
    assert.equal(runtime.uptime.textContent, '时间不会因为点得快就倒流哦');
    assert.equal(runtime.timeouts.length, 1);

    // Per-second tick must not overwrite active easter line.
    runtime.setCurrentTime('2025-03-10T16:05:11Z');
    runtime.intervals[0].callback();
    assert.equal(runtime.uptime.textContent, '时间不会因为点得快就倒流哦');

    // Timeout restores live runtime on the active view.
    runtime.setCurrentTime('2025-03-10T16:05:13Z');
    runtime.timeouts.shift().callback();
    assert.equal(runtime.uptime.classList.contains('is-easter'), false);
    assert.equal(runtime.uptime.textContent, '5 年 10 天 4 小时 5 分 13 秒');

    // Subsequent rapid-click bursts rotate through the remaining easter lines.
    runtime.setCurrentTime('2025-03-10T16:05:20Z');
    for (let i = 0; i < 6; i += 1) {
        clickHandler();
    }
    assert.equal(runtime.uptime.textContent, '手下留情，这只是行无辜的计时器');
    runtime.timeouts.shift().callback();

    runtime.setCurrentTime('2025-03-10T16:05:30Z');
    for (let i = 0; i < 6; i += 1) {
        clickHandler();
    }
    assert.equal(runtime.uptime.textContent, '慢点慢点，光速都快追不上你这手速啦');
    runtime.timeouts.shift().callback();
});

test('uptime shows anniversary and milestone suffixes only on matching dates and handles sub-year sites', () => {
    const subYear = createBottomEnvironment({
        buildTime: '2025-01-01T12:00:00Z',
        currentTime: '2025-04-11T12:00:00Z'
    });
    subYear.readyListeners[0].listener();
    assert.equal(subYear.uptime.textContent, '100 天 0 小时 0 分 0 秒 · 第 100 天');
    subYear.uptime.listeners.get('click')[0]();
    assert.equal(subYear.uptime.textContent, '不足 1 年 · 100 天 0 小时 0 分 0 秒 · 第 100 天');

    const anniversary = createBottomEnvironment({
        buildTime: '2021-11-24T12:00:00Z',
        currentTime: '2026-11-24T18:00:00Z'
    });
    anniversary.readyListeners[0].listener();
    assert.equal(anniversary.uptime.textContent, '1826 天 6 小时 0 分 0 秒 · 建站 5 周年快乐');
    anniversary.uptime.listeners.get('click')[0]();
    assert.equal(anniversary.uptime.textContent, '5 年 0 天 6 小时 0 分 0 秒 · 建站 5 周年快乐');
});

test('clipboard fallback copies through a temporary textarea and cleans it up', async () => {
    const runtime = createBottomEnvironment({
        isSecureContext: false,
        navigator: {}
    });
    const originalCount = runtime.body.children.length;

    await runtime.context.copyToClipboard('fallback text');

    assert.deepEqual(runtime.document.execCommandCalls, ['copy']);
    assert.equal(runtime.body.children.length, originalCount);
});
