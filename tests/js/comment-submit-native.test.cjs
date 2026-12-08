const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { readHeaderModule } = require('./helpers/header-source.cjs');
const { readVoidModule } = require('./helpers/void-source.cjs');

const ajaxCommentSource = [readHeaderModule('util'), readVoidModule('comments')].join('\n');

class FakeFormData {
    constructor(form) {
        this.values = form.entries.slice();
    }

    forEach(callback) {
        this.values.forEach(([name, value]) => callback(value, name, this));
    }
}

class FakeField {
    constructor(value = '', required = false) {
        this.value = value;
        this.required = required;
    }

    hasAttribute(name) {
        return name === 'required' && this.required;
    }
}

class FakeForm {
    constructor({ anonymous = false, text = '有效评论' } = {}) {
        this.action = 'http://localhost.test/post/comment';
        this.method = 'post';
        this.connected = true;
        this.listeners = new Map();
        this.button = { disabled: false, textContent: '提交评论' };
        this.fields = {
            '#author': anonymous ? new FakeField('访客', true) : null,
            '#mail': anonymous ? new FakeField('visitor@example.com', true) : null,
            '#url': anonymous ? new FakeField('', false) : null,
            '#textarea': new FakeField(text)
        };
        this.entries = anonymous
            ? [['author', '访客'], ['mail', 'visitor@example.com'], ['url', ''], ['text', text]]
            : [['text', text]];
    }

    addEventListener(name, listener) {
        const listeners = this.listeners.get(name) || [];
        listeners.push(listener);
        this.listeners.set(name, listeners);
    }

    removeEventListener(name, listener) {
        const listeners = this.listeners.get(name) || [];
        this.listeners.set(name, listeners.filter((candidate) => candidate !== listener));
    }

    dispatchSubmit() {
        const event = {
            defaultPrevented: false,
            preventDefault() {
                this.defaultPrevented = true;
            }
        };
        (this.listeners.get('submit') || []).slice().forEach((listener) => listener(event));
        return event;
    }

    getAttribute(name) {
        if (name === 'action') return this.action;
        if (name === 'method') return this.method;
        return null;
    }

    querySelector(selector) {
        if (selector === '#comment-submit-button') return this.button;
        return this.fields[selector] || null;
    }
}

function createDocument(getForm) {
    return {
        documentElement: {
            contains(node) {
                return node.connected !== false;
            }
        },
        getElementById() {
            return null;
        },
        querySelector(selector) {
            if (selector === '#comment-form') return getForm();
            return null;
        },
        querySelectorAll() {
            return [];
        }
    };
}

function loadAjaxComment(options = {}) {
    const timers = [];
    let nextTimerId = 1;
    const window = options.window || {
        clearTimeout(id) {
            const index = timers.findIndex((timer) => timer.id === id);
            if (index !== -1) timers.splice(index, 1);
        },
        setTimeout(callback, delay) {
            const id = nextTimerId++;
            timers.push({ callback, delay, id });
            return id;
        }
    };
    const alerts = [];
    const context = {
        AbortController: 'AbortController' in options ? options.AbortController : AbortController,
        DOMParser: options.DOMParser || class {
            parseFromString() {
                throw new Error('DOMParser fixture missing');
            }
        },
        FormData: options.FormData || FakeFormData,
        URLSearchParams,
        document: options.document || {},
        fetch: options.fetch || (() => Promise.reject(new Error('fetch fixture missing'))),
        window,
        VOID: options.VOID || {
            alert(message) {
                alerts.push(message);
            }
        },
        VOID_AnchorScroller: window.VOID_AnchorScroller,
        VOID_Content: window.VOID_Content || { highlight() {} },
        VOID_Ui: window.VOID_Ui || { checkScrollTop() {}, scrollToWithHeader() {} },
        VOID_Vote: window.VOID_Vote || {}
    };

    window.window = window;
    vm.runInNewContext(ajaxCommentSource, context);
    return {
        ajaxComment: context.AjaxComment,
        alerts,
        context,
        flushTimer(delay) {
            const index = timers.findIndex((timer) => timer.delay === delay);
            assert.notEqual(index, -1, `expected a ${delay}ms timer`);
            timers.splice(index, 1)[0].callback();
        },
        pendingTimerDelays: () => timers.map((timer) => timer.delay)
    };
}

function responseDocument({ error = '', hasList = true, nodes = [] } = {}) {
    const byId = new Map(nodes.map((node) => [node.id, node]));

    return {
        getElementById(id) {
            return byId.get(id) || null;
        },
        querySelector(selector) {
            if (selector === 'parsererror') return null;
            if (selector === '#comments .comment-list') return hasList ? {} : null;
            if (selector === 'body .container' && error) return { textContent: error };
            return null;
        },
        querySelectorAll(selector) {
            return selector === '#comments [id^="comment-"]' ? nodes : [];
        }
    };
}

function commentNode(id, parent = '') {
    return {
        id: `comment-${id}`,
        style: {},
        getAttribute(name) {
            return name === 'data-comment-parent' ? parent : null;
        },
        matches() {
            return false;
        }
    };
}

function commentList(existing = []) {
    return {
        children: existing.slice(),
        get firstChild() {
            return this.children[0] || null;
        },
        get firstElementChild() {
            return this.firstChild;
        },
        appendChild(node) {
            this.children.push(node);
        },
        insertBefore(node, reference) {
            const index = this.children.indexOf(reference);
            if (index === -1) {
                this.children.push(node);
            } else {
                this.children.splice(index, 0, node);
            }
        }
    };
}

function activateSubmit(ajaxComment, form, generation = 1) {
    const token = { commentIds: [], parentCoid: '', text: form.fields['#textarea'].value };
    ajaxComment.submitForm = form;
    ajaxComment.submitToken = token;
    ajaxComment.submitGeneration = generation;
    return token;
}

function settle() {
    return new Promise((resolve) => setImmediate(resolve));
}

test('anonymous validation covers required identity fields while logged-in comments only require text', () => {
    const anonymous = new FakeForm({ anonymous: true });
    const loggedIn = new FakeForm();
    const { ajaxComment } = loadAjaxComment();

    anonymous.fields['#author'].value = '   ';
    assert.equal(ajaxComment.validateCommentForm(anonymous), ajaxComment.noName);
    anonymous.fields['#author'].value = '访客';
    anonymous.fields['#mail'].value = '';
    assert.equal(ajaxComment.validateCommentForm(anonymous), ajaxComment.noMail);
    for (const invalidMail of ['visitor', 'visitor@example', 'visitor@-example.com', 'visitor@example-.com', 'a b@example.com']) {
        anonymous.fields['#mail'].value = invalidMail;
        assert.equal(ajaxComment.validateCommentForm(anonymous), ajaxComment.invalidMail, invalidMail);
    }
    for (const validMail of ['visitor@foo-bar.com', 'visitor@example.photography', 'visitor@mail.example.co.uk', 'visitor@example.xn--p1ai']) {
        anonymous.fields['#mail'].value = validMail;
        assert.notEqual(ajaxComment.validateCommentForm(anonymous), ajaxComment.invalidMail, validMail);
    }
    anonymous.fields['#mail'].value = 'visitor@example.com';
    anonymous.fields['#url'].required = true;
    assert.equal(ajaxComment.validateCommentForm(anonymous), ajaxComment.noUrl);
    anonymous.fields['#url'].required = false;
    anonymous.fields['#textarea'].value = '\n\t ';
    assert.equal(ajaxComment.validateCommentForm(anonymous), ajaxComment.noContent);

    assert.equal(ajaxComment.validateCommentForm(loggedIn), '');
    loggedIn.fields['#textarea'].value = '';
    assert.equal(ajaxComment.validateCommentForm(loggedIn), ajaxComment.noContent);
});

test('FormData is appended into URLSearchParams without losing duplicates or special characters', () => {
    const form = new FakeForm();
    const { ajaxComment } = loadAjaxComment();

    form.entries = [
        ['text', '中文\n& + = % ? / : ::aru::'],
        ['duplicate', 'first'],
        ['duplicate', 'second'],
        ['empty', '']
    ];
    const body = ajaxComment.buildSubmitBody(form);

    assert.deepEqual(Array.from(body.entries()), form.entries);
    assert.equal(body.getAll('duplicate').length, 2);
    assert.equal(body.get('text'), '中文\n& + = % ? / : ::aru::');
    assert.match(body.toString(), /duplicate=first&duplicate=second/);
    assert.match(body.toString(), /%26\+%2B\+%3D\+%25\+%3F/);
});

test('submit binds once, sends the verified URL-encoded contract, and blocks duplicates', async () => {
    const form = new FakeForm();
    const calls = [];
    let resolveFetch;
    const document = createDocument(() => form);
    const fetch = (url, options) => {
        calls.push({ options, url });
        return new Promise((resolve) => {
            resolveFetch = resolve;
        });
    };
    const { ajaxComment } = loadAjaxComment({ document, fetch });
    const applied = [];

    ajaxComment.applySubmitResponse = (...args) => {
        applied.push(args);
        ajaxComment.err(form);
    };
    ajaxComment.bindSubmit();
    ajaxComment.bindSubmit();
    assert.equal(form.listeners.get('submit').length, 1);

    assert.equal(form.dispatchSubmit().defaultPrevented, true);
    form.dispatchSubmit();
    assert.equal(calls.length, 1);
    assert.equal(form.button.disabled, true);
    assert.equal(form.button.textContent, '提交中');
    assert.equal(calls[0].url, form.action);
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(calls[0].options.credentials, 'same-origin');
    assert.equal(
        calls[0].options.headers['Content-Type'],
        'application/x-www-form-urlencoded;charset=UTF-8'
    );
    assert.equal(calls[0].options.headers['X-Requested-With'], 'XMLHttpRequest');
    assert.equal(calls[0].options.body.get('text'), '有效评论');

    resolveFetch({ ok: true, text: () => Promise.resolve('<html>ok</html>'), url: form.action });
    await settle();
    assert.equal(applied.length, 1);
    assert.equal(form.button.disabled, false);
    assert.equal(form.button.textContent, '提交评论');
    assert.equal(ajaxComment.submitToken, null);
});

test('HTTP error HTML is reduced to safe text and always restores the button', () => {
    const form = new FakeForm();
    const document = createDocument(() => form);
    const { ajaxComment, alerts } = loadAjaxComment({ document });
    const token = activateSubmit(ajaxComment, form);
    const parsed = responseDocument({ error: '  必须填写用户名  \n  邮箱地址不合法  ' });

    ajaxComment.parseCommentResponse = () => parsed;
    form.button.disabled = true;
    form.button.textContent = '提交中';
    ajaxComment.applySubmitResponse(
        { ok: false, url: form.action },
        '<error>',
        form,
        token,
        1
    );

    assert.equal(alerts[0], '提交失败！请重试。\n必须填写用户名\n邮箱地址不合法');
    assert.equal(form.button.disabled, false);
    assert.equal(form.button.textContent, '提交评论');
});

test('missing comment lists and missing new comments fail without reloading', () => {
    const form = new FakeForm();
    const document = createDocument(() => form);
    const window = { location: { reload: () => assert.fail('malformed HTML must not reload') } };
    const { ajaxComment, alerts } = loadAjaxComment({ document, window });

    let token = activateSubmit(ajaxComment, form, 1);
    ajaxComment.parseCommentResponse = () => responseDocument({ hasList: false });
    ajaxComment.applySubmitResponse({ ok: true, url: form.action }, '<html>', form, token, 1);
    assert.equal(alerts.length, 1);

    token = activateSubmit(ajaxComment, form, 2);
    ajaxComment.parseCommentResponse = () => responseDocument({ hasList: true });
    ajaxComment.applySubmitResponse({ ok: true, url: form.action }, '<html>', form, token, 2);
    assert.equal(alerts.length, 2);
    assert.equal(form.button.disabled, false);
});

test('a successful page without a new response ID is not mistaken for a submitted comment', () => {
    const form = new FakeForm();
    const document = createDocument(() => form);
    const { ajaxComment, alerts } = loadAjaxComment({ document });
    const oldComment = commentNode(41);
    const parsed = responseDocument({ nodes: [oldComment] });
    const token = activateSubmit(ajaxComment, form, 1);

    token.commentIds = ['comment-41'];
    ajaxComment.parseCommentResponse = () => parsed;
    ajaxComment.applySubmitResponse({ ok: true, url: form.action }, '', form, token, 1);

    assert.deepEqual(alerts, ['提交失败！请重试。']);
    assert.equal(ajaxComment.newID, '');
    assert.equal(form.button.disabled, false);
});

test('successful parsed responses insert DESC/ASC roots and replies through the native helpers', () => {
    const form = new FakeForm();
    const currentDocument = createDocument(() => form);
    currentDocument.importNode = (node) => node;
    const { ajaxComment, alerts } = loadAjaxComment({ document: currentDocument });
    const existing = commentNode(10);
    const list = commentList([existing]);
    let finished = 0;
    let revealed = 0;
    let reply;

    ajaxComment.finish = () => { finished += 1; };
    ajaxComment.revealComment = () => { revealed += 1; };
    ajaxComment.ensureCommentList = () => list;
    ajaxComment.isNewestCommentPage = () => true;

    let fresh = commentNode(42);
    let parsed = responseDocument({ nodes: [existing, fresh] });
    let token = activateSubmit(ajaxComment, form, 1);
    ajaxComment.parseCommentResponse = () => parsed;
    ajaxComment.getCommentsOrder = () => 'DESC';
    ajaxComment.applySubmitResponse({ ok: true, url: `${form.action}#comment-42` }, '', form, token, 1);
    assert.deepEqual(list.children.map((node) => node.id), ['comment-42', 'comment-10']);

    fresh = commentNode(43);
    parsed = responseDocument({ nodes: [existing, fresh] });
    token = activateSubmit(ajaxComment, form, 2);
    ajaxComment.parentID = 'comment-10';
    ajaxComment.parseCommentResponse = () => parsed;
    ajaxComment.getCommentsOrder = () => 'ASC';
    ajaxComment.applySubmitResponse({ ok: true, url: `${form.action}#comment-43` }, '', form, token, 2);
    assert.deepEqual(list.children.map((node) => node.id), ['comment-42', 'comment-10', 'comment-43']);

    fresh = commentNode(44, '10');
    parsed = responseDocument({ nodes: [existing, fresh] });
    token = activateSubmit(ajaxComment, form, 3);
    token.parentCoid = '10';
    ajaxComment.parseCommentResponse = () => parsed;
    ajaxComment.parentID = '';
    ajaxComment.insertReplyComment = (node) => {
        reply = node;
        return true;
    };
    ajaxComment.applySubmitResponse({ ok: true, url: `${form.action}#comment-44` }, '', form, token, 3);
    assert.equal(reply.id, 'comment-44');
    assert.equal(reply.getAttribute('data-comment-parent'), '10');
    assert.equal(finished, 3);
    assert.equal(revealed, 3);
    assert.deepEqual(alerts, ['评论成功！', '评论成功！', '评论成功！']);
});

test('successful responses only reset the composer when its submitted context is unchanged', () => {
    const form = new FakeForm({ text: '提交内容' });
    const document = createDocument(() => form);
    const VOID = { alert() {}, initEmoteContent() {} };
    const { ajaxComment } = loadAjaxComment({ document, VOID });
    let currentParentCoid = '10';
    let cancelCount = 0;

    ajaxComment.getCurrentReplyCoid = () => currentParentCoid;
    ajaxComment.cancelActiveReply = () => { cancelCount += 1; };
    ajaxComment.bindClick = () => {};
    ajaxComment.applyThreadPanels = () => {};

    ajaxComment.finish(form, { parentCoid: '10', text: '提交内容' });
    assert.equal(form.fields['#textarea'].value, '');
    assert.equal(cancelCount, 1);

    form.fields['#textarea'].value = '新的草稿';
    currentParentCoid = '10';
    ajaxComment.finish(form, { parentCoid: '10', text: '提交内容' });
    assert.equal(form.fields['#textarea'].value, '新的草稿');
    assert.equal(cancelCount, 1);

    currentParentCoid = '20';
    ajaxComment.finish(form, { parentCoid: '10', text: '提交内容' });
    assert.equal(form.fields['#textarea'].value, '新的草稿');
    assert.equal(cancelCount, 1);

    currentParentCoid = '20';
    ajaxComment.finish(form, { parentCoid: '', text: '新的草稿' });
    assert.equal(form.fields['#textarea'].value, '新的草稿');
    assert.equal(cancelCount, 1);
});

test('before-replace teardown releases anti-spam and submit resources together', () => {
    const { ajaxComment } = loadAjaxComment();
    const calls = [];

    ajaxComment.destroyAntiSpamToken = () => calls.push('antiSpam');
    ajaxComment.unbindSubmit = () => calls.push('submit');
    ajaxComment.beforePjaxReplace();

    assert.deepEqual(calls, ['antiSpam', 'submit']);
});

test('a root comment submitted from a stale page reports the configured ASC/DESC destination', () => {
    const form = new FakeForm();
    const document = createDocument(() => form);
    const { ajaxComment, alerts } = loadAjaxComment({ document });
    const fresh = commentNode(45);
    const parsed = responseDocument({ nodes: [fresh] });
    let finished = 0;

    ajaxComment.parseCommentResponse = () => parsed;
    ajaxComment.isNewestCommentPage = () => false;
    ajaxComment.finish = () => { finished += 1; };

    let token = activateSubmit(ajaxComment, form, 1);
    ajaxComment.getCommentsOrder = () => 'ASC';
    ajaxComment.applySubmitResponse({ ok: true, url: `${form.action}#comment-45` }, '', form, token, 1);
    token = activateSubmit(ajaxComment, form, 2);
    ajaxComment.getCommentsOrder = () => 'DESC';
    ajaxComment.applySubmitResponse({ ok: true, url: `${form.action}#comment-45` }, '', form, token, 2);

    assert.deepEqual(alerts, [
        '评论成功！请前往评论最后一页查看。',
        '评论成功！请回到评论第一页查看。'
    ]);
    assert.equal(finished, 2);
});

test('DOMParser failures and network failures restore state without writing response DOM', async () => {
    for (const mode of ['parser', 'network']) {
        const form = new FakeForm();
        const document = createDocument(() => form);
        const fetch = mode === 'network'
            ? () => Promise.reject(new Error('offline'))
            : () => Promise.resolve({
                ok: true,
                text: () => Promise.resolve('<not-a-comment-response>'),
                url: form.action
            });
        const { ajaxComment, alerts } = loadAjaxComment({ document, fetch });

        ajaxComment.bindSubmit();
        form.dispatchSubmit();
        await settle();
        assert.deepEqual(alerts, ['提交失败！请重试。']);
        assert.equal(form.button.disabled, false);
        assert.equal(form.button.textContent, '提交评论');
        assert.equal(ajaxComment.submitToken, null);
    }
});

test('replaced forms abort pending work and stale responses cannot update the new DOM', async () => {
    const oldForm = new FakeForm();
    const newForm = new FakeForm({ text: '新页面评论' });
    let currentForm = oldForm;
    let resolveFetch;
    const calls = [];
    const document = createDocument(() => currentForm);
    const fetch = (url, options) => {
        calls.push({ options, url });
        return new Promise((resolve) => {
            resolveFetch = resolve;
        });
    };
    const { ajaxComment } = loadAjaxComment({ document, fetch });
    let applied = 0;

    ajaxComment.applySubmitResponse = () => { applied += 1; };
    ajaxComment.bindSubmit();
    oldForm.dispatchSubmit();
    assert.equal(oldForm.button.disabled, true);

    oldForm.connected = false;
    currentForm = newForm;
    ajaxComment.bindSubmit();
    assert.equal(calls[0].options.signal.aborted, true);
    assert.equal(oldForm.button.disabled, false);
    assert.equal((oldForm.listeners.get('submit') || []).length, 0);
    assert.equal((newForm.listeners.get('submit') || []).length, 1);

    resolveFetch({ ok: true, text: () => Promise.resolve('<html>stale</html>'), url: oldForm.action });
    await settle();
    assert.equal(applied, 0);
    assert.equal(newForm.button.disabled, false);
});

function pendingFetch(calls, stage = 'request') {
    return (url, options) => {
        const call = { options, url };
        calls.push(call);
        return new Promise((resolve, reject) => {
            call.resolve = resolve;
            if (options.signal) {
                options.signal.addEventListener('abort', () => {
                    const error = new Error('aborted');
                    error.name = 'AbortError';
                    reject(error);
                });
            }
            if (stage === 'body') {
                resolve({
                    ok: true,
                    text: () => new Promise((finish) => { call.finishBody = finish; }),
                    url
                });
            }
        });
    };
}

test('a settled or cancelled submit clears its deadline', async () => {
    const form = new FakeForm();
    let currentForm = form;
    const calls = [];
    const document = createDocument(() => currentForm);
    const runtime = loadAjaxComment({ document, fetch: pendingFetch(calls) });

    runtime.ajaxComment.applySubmitResponse = () => {};
    runtime.ajaxComment.bindSubmit();
    form.dispatchSubmit();
    assert.deepEqual(runtime.pendingTimerDelays(), [15000]);
    calls[0].resolve({ ok: true, text: () => Promise.resolve(''), url: form.action });
    await settle();
    assert.deepEqual(runtime.pendingTimerDelays(), []);
    assert.equal(runtime.ajaxComment.submitToken, null);

    form.dispatchSubmit();
    assert.deepEqual(runtime.pendingTimerDelays(), [15000]);
    currentForm = new FakeForm();
    runtime.ajaxComment.bindSubmit();
    await settle();
    assert.deepEqual(runtime.pendingTimerDelays(), []);
    assert.deepEqual(runtime.alerts, []);
});

test('a hung submit times out, keeps the draft, and ignores the late response', async () => {
    for (const stage of ['request', 'body']) {
        for (const abortable of [true, false]) {
            const form = new FakeForm({ text: '还没发出去的草稿' });
            const document = createDocument(() => form);
            const calls = [];
            const runtime = loadAjaxComment({
                AbortController: abortable ? AbortController : undefined,
                document,
                fetch: pendingFetch(calls, stage)
            });
            let applied = 0;

            runtime.ajaxComment.applySubmitResponse = () => { applied += 1; };
            runtime.ajaxComment.bindSubmit();
            form.dispatchSubmit();
            await settle();
            assert.equal(form.button.disabled, true);

            runtime.flushTimer(15000);
            assert.deepEqual(runtime.alerts, [
                '等待响应超时，评论可能已提交。请先检查评论列表，确认后再重试。'
            ]);
            assert.equal(form.button.disabled, false);
            assert.equal(form.button.textContent, '提交评论');
            assert.equal(form.fields['#textarea'].value, '还没发出去的草稿');
            assert.equal(runtime.ajaxComment.submitToken, null);
            assert.equal(calls.length, 1, 'a timed-out write is not resent automatically');
            if (abortable) assert.equal(calls[0].options.signal.aborted, true);

            // A manual retry gets its own lock, which the abandoned request cannot release.
            form.dispatchSubmit();
            assert.equal(calls.length, 2);
            const retryToken = runtime.ajaxComment.submitToken;
            assert.ok(retryToken);
            if (stage === 'body') {
                calls[0].finishBody('<html>late</html>');
            } else {
                calls[0].resolve({ ok: true, text: () => Promise.resolve('<html>late</html>'), url: form.action });
            }
            await settle();
            assert.equal(applied, 0);
            assert.equal(runtime.ajaxComment.submitToken, retryToken);
            assert.equal(form.button.disabled, true);
            assert.equal(runtime.alerts.length, 1);
            runtime.ajaxComment.cancelSubmit();
        }
    }
});

test('comment count normalizes server markup without .num so 1 increments to 2 and 0 increments to 1', () => {
    function makeNode(tagName, text = '') {
        return {
            children: [],
            className: '',
            tagName,
            _text: text,
            get firstChild() {
                return this.children[0] || null;
            },
            get textContent() {
                return this.children.length
                    ? this.children.map((child) => child.textContent).join('')
                    : this._text;
            },
            set textContent(value) {
                this.children = [];
                this._text = String(value);
            },
            appendChild(child) {
                this.children.push(child);
                return child;
            },
            removeChild(child) {
                const index = this.children.indexOf(child);
                if (index !== -1) this.children.splice(index, 1);
                return child;
            },
            querySelector(selector) {
                if (selector === '.num') {
                    return this.children.find((child) => child.className === 'num') || null;
                }
                return null;
            }
        };
    }

    for (const [initialText, expectedNum, expectedFull] of [
        ['已有 1 条评论', '2', '已有 2 条评论'],
        ['评论列表', '1', '已有 1 条评论']
    ]) {
        const form = new FakeForm();
        const commentNum = makeNode('SPAN', initialText);
        const document = Object.assign(createDocument(() => form), {
            createElement(tag) {
                return makeNode(tag.toUpperCase());
            },
            createTextNode(text) {
                return { textContent: String(text) };
            },
            querySelector(selector) {
                if (selector === '#comment-form') return form;
                if (selector === '.comment-num') return commentNum;
                if (selector === '.comment-num .num') return commentNum.querySelector('.num');
                return null;
            }
        });
        const VOID = { alert() {}, initEmoteContent() {} };
        const { ajaxComment } = loadAjaxComment({ document, VOID });

        ajaxComment.bindClick = () => {};
        ajaxComment.applyThreadPanels = () => {};
        ajaxComment.finish(form, { parentCoid: '', text: form.fields['#textarea'].value });

        assert.equal(commentNum.querySelector('.num').textContent, expectedNum);
        assert.equal(commentNum.textContent, expectedFull);
    }
});

test('a post-insertion UI error after success does not trigger failSubmit or leak submit lock', async () => {
    const form = new FakeForm();
    const document = createDocument(() => form);
    document.importNode = (node) => node;
    const fresh = commentNode(77);
    const list = commentList([]);
    const errors = [];
    const parsed = responseDocument({ nodes: [fresh] });
    const fetch = () => Promise.resolve({
        ok: true,
        text: () => Promise.resolve('<html>ok</html>'),
        url: `${form.action}#comment-77`
    });
    const runtime = loadAjaxComment({
        document,
        fetch,
        window: {
            VOID_Content: {
                highlight() {
                    throw new Error('highlight failed');
                }
            },
            VOID_Ui: { checkScrollTop() {}, scrollToWithHeader() {} },
            clearTimeout() {},
            setTimeout() { return 1; }
        }
    });
    runtime.context.console = {
        error(message, error) {
            errors.push({ error, message });
        }
    };
    runtime.ajaxComment.parseCommentResponse = () => parsed;
    runtime.ajaxComment.ensureCommentList = () => list;
    runtime.ajaxComment.isNewestCommentPage = () => true;
    runtime.ajaxComment.bindClick = () => {};
    runtime.ajaxComment.applyThreadPanels = () => {};
    runtime.ajaxComment.bindSubmit();

    form.dispatchSubmit();
    await settle();

    assert.deepEqual(runtime.alerts, ['评论成功！']);
    assert.equal(runtime.ajaxComment.submitToken, null);
    assert.equal(runtime.ajaxComment.newID, '');
    assert.equal(form.button.disabled, false);
    assert.equal(errors.length, 1);
});

test('finish passes the inserted comment to VOID_Content.highlight and skips highlight when absent', () => {
    const form = new FakeForm();
    const fresh = commentNode(88);
    const document = createDocument(() => form);
    const highlightArgs = [];
    const runtime = loadAjaxComment({
        document,
        VOID: { alert() {}, initEmoteContent() {} },
        window: {
            VOID_Content: {
                highlight(root) {
                    highlightArgs.push(root);
                }
            },
            VOID_Ui: { checkScrollTop() {}, scrollToWithHeader() {} },
            clearTimeout() {},
            setTimeout() { return 1; }
        }
    });
    runtime.ajaxComment.bindClick = () => {};
    runtime.ajaxComment.applyThreadPanels = () => {};

    runtime.ajaxComment.newID = '';
    runtime.ajaxComment.finish(form, { parentCoid: '', text: '' });
    assert.deepEqual(highlightArgs, [], 'missing newComment must skip highlight');

    runtime.ajaxComment.newID = '88';
    runtime.ajaxComment.finish(form, { parentCoid: '', text: '' }, fresh);
    assert.deepEqual(highlightArgs, [fresh]);
});
