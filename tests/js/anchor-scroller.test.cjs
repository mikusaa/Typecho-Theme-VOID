const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { readHeaderModule } = require('./helpers/header-source.cjs');
const { readVoidSource } = require('./helpers/void-source.cjs');

// VOID_AnchorScroller delegates smooth movement to VOID_SmoothScroller.
const scrollerSource = [
    readHeaderModule('util'),
    readHeaderModule('smooth-scroller'),
    readHeaderModule('anchor-scroller')
].join('\n');
const voidSource = readVoidSource();

test('TOC links enable delayed-layout stabilization', () => {
    assert.match(
        voidSource,
        /var href = this\.getAttribute\('href'\);[\s\S]*scrollToWithHeader\(href, 0, \{\s*behavior: 'smooth',\s*stabilize: true\s*\}\)/
    );
    assert.match(voidSource, /item\.addEventListener\('click', function \(event\)/);
});

function createEnvironment(options = {}) {
    const listeners = new Map();
    const listenerOptions = new Map();
    const frames = new Map();
    const timers = new Map();
    const observers = [];
    const classes = new Set();
    let clock = 0;
    let nextFrame = 1;
    let nextTimer = 1;
    let targetDocumentTop = 1000;

    const documentElement = {
        classList: {
            toggle(name, active) {
                if (active) classes.add(name);
                else classes.delete(name);
            }
        },
        clientHeight: 800,
        getBoundingClientRect() {
            return { height: 5000 };
        },
        scrollHeight: 5000,
        scrollTop: 0
    };
    const target = {
        isConnected: true,
        getBoundingClientRect() {
            return { top: targetDocumentTop - documentElement.scrollTop };
        }
    };
    const main = {};
    const header = {};
    const document = {
        documentElement,
        scrollingElement: documentElement,
        getElementById(id) {
            return id === 'pjax-container' ? main : null;
        },
        querySelector(selector) {
            if (selector === '#target') return target;
            if (selector === 'body>header') return header;
            return null;
        }
    };

    class FakeResizeObserver {
        constructor(callback) {
            this.callback = callback;
            this.observed = [];
            this.disconnected = false;
            observers.push(this);
        }

        observe(node) {
            this.observed.push(node);
        }

        disconnect() {
            this.disconnected = true;
        }
    }

    const window = {
        ResizeObserver: options.withoutResizeObserver ? undefined : FakeResizeObserver,
        addEventListener(name, listener, eventOptions) {
            const current = listeners.get(name) || [];
            if (!current.includes(listener)) current.push(listener);
            listeners.set(name, current);
            listenerOptions.set(name, eventOptions);
        },
        cancelAnimationFrame(id) {
            frames.delete(id);
        },
        clearTimeout(id) {
            timers.delete(id);
        },
        matchMedia() {
            return { matches: !!options.reducedMotion };
        },
        performance: {
            now() {
                return clock;
            }
        },
        removeEventListener(name, listener) {
            const current = listeners.get(name) || [];
            listeners.set(name, current.filter((candidate) => candidate !== listener));
        },
        requestAnimationFrame(callback) {
            const id = nextFrame++;
            frames.set(id, callback);
            return id;
        },
        scrollTo(_x, y) {
            documentElement.scrollTop = y;
        },
        setTimeout(callback) {
            const id = nextTimer++;
            timers.set(id, callback);
            return id;
        }
    };
    window.window = window;
    const context = {
        Date,
        VOID_Ui: {
            getHeaderOffset() {
                return 60;
            }
        },
        cancelAnimationFrame: window.cancelAnimationFrame,
        console,
        document,
        requestAnimationFrame: window.requestAnimationFrame,
        window
    };

    vm.runInNewContext(scrollerSource, context);

    return {
        classes,
        context,
        dispatch(name, event = { type: name }) {
            (listeners.get(name) || []).slice().forEach((listener) => listener(event));
        },
        flushFrame(nextClock) {
            clock = nextClock;
            const callbacks = Array.from(frames.values());
            frames.clear();
            callbacks.forEach((callback) => callback(clock));
        },
        listenerCount(name) {
            return (listeners.get(name) || []).length;
        },
        listenerOption(name) {
            return listenerOptions.get(name);
        },
        pendingFrameCount() {
            return frames.size;
        },
        observers,
        setTargetDocumentTop(value) {
            targetDocumentTop = value;
        },
        target,
        documentElement
    };
}

test('anchor positioning compensates delayed layout shifts until user input', () => {
    const fixture = createEnvironment();
    const scroller = fixture.context.VOID_AnchorScroller;

    assert.equal(scroller.start('#target', 0, { behavior: 'auto', stabilize: true }), true);
    assert.equal(fixture.documentElement.scrollTop, 940);
    assert.equal(fixture.classes.has('void-anchor-scrolling'), true);
    assert.equal(fixture.listenerCount('wheel'), 1);
    assert.deepEqual(fixture.observers[0].observed, [{}, {}]);

    fixture.setTargetDocumentTop(1200);
    fixture.flushFrame(16);
    assert.equal(fixture.documentElement.scrollTop, 1140);

    fixture.flushFrame(800);
    fixture.setTargetDocumentTop(1350);
    fixture.observers[0].callback();
    fixture.flushFrame(1000);
    assert.equal(fixture.documentElement.scrollTop, 1290);

    const wheelEvent = { defaultPrevented: false, type: 'wheel' };
    fixture.dispatch('wheel', wheelEvent);
    assert.equal(wheelEvent.defaultPrevented, false);
    assert.equal(scroller.task, null);
    assert.equal(fixture.listenerCount('wheel'), 0);
    assert.equal(fixture.classes.has('void-anchor-scrolling'), false);
    assert.equal(fixture.observers[0].disconnected, true);
});

test('new anchor requests replace old work without accumulating listeners', () => {
    const fixture = createEnvironment();
    const scroller = fixture.context.VOID_AnchorScroller;

    scroller.start('#target', 0, { behavior: 'auto', stabilize: true });
    const firstObserver = fixture.observers[0];
    scroller.start('#target', 0, { behavior: 'auto', stabilize: true });

    assert.equal(firstObserver.disconnected, true);
    assert.equal(fixture.listenerCount('wheel'), 1);
    assert.equal(fixture.listenerCount('touchstart'), 1);
    assert.equal(fixture.listenerCount('pointerdown'), 1);
    assert.equal(fixture.listenerCount('keydown'), 1);

    fixture.target.isConnected = false;
    fixture.flushFrame(16);
    assert.equal(scroller.task, null);
    assert.equal(fixture.listenerCount('keydown'), 0);
});

test('reduced motion turns requested smooth positioning into an immediate move', () => {
    const fixture = createEnvironment({ reducedMotion: true });
    const scroller = fixture.context.VOID_AnchorScroller;

    scroller.start('#target', 0, { behavior: 'smooth' });

    assert.equal(fixture.documentElement.scrollTop, 940);
    assert.equal(fixture.context.VOID_SmoothScroller.target, null);
    assert.equal(scroller.task, null);
});

test('scroll-key cancellation does not consume the keyboard event', () => {
    const fixture = createEnvironment();
    const scroller = fixture.context.VOID_AnchorScroller;
    const keyEvent = {
        defaultPrevented: false,
        key: 'PageDown',
        preventDefault() {
            this.defaultPrevented = true;
        },
        type: 'keydown'
    };

    scroller.start('#target', 0, { behavior: 'auto', stabilize: true });
    fixture.dispatch('keydown', keyEvent);

    assert.equal(keyEvent.defaultPrevented, false);
    assert.equal(scroller.task, null);
});

test('thread layout locks correct browser anchoring across two rendered frames', () => {
    const fixture = createEnvironment();
    const scroller = fixture.context.VOID_AnchorScroller;

    fixture.documentElement.scrollTop = 400;
    scroller.preserveElement(fixture.target, () => {});
    assert.equal(fixture.classes.has('void-anchor-scrolling'), true);

    fixture.documentElement.scrollTop += 12;
    fixture.flushFrame(16);
    assert.equal(fixture.documentElement.scrollTop, 400);
    assert.equal(fixture.classes.has('void-anchor-scrolling'), true);

    fixture.documentElement.scrollTop += 6;
    fixture.flushFrame(32);
    assert.equal(fixture.documentElement.scrollTop, 400);
    assert.equal(fixture.classes.has('void-anchor-scrolling'), false);
});

test('shrinking content keeps the clicked control in view instead of stranding it above', () => {
    const fixture = createEnvironment();
    const scroller = fixture.context.VOID_AnchorScroller;
    const page = fixture.documentElement;
    let footerDocumentTop = 2500;
    const footer = {
        isConnected: true,
        getBoundingClientRect() {
            const top = footerDocumentTop - page.scrollTop;
            return { top, bottom: top + 30 };
        }
    };

    // 父评论在视口上方，用户在长线程底部点击分页。
    page.scrollTop = 2100;
    scroller.preserveElement(fixture.target, () => {
        footerDocumentTop = 1150;
    }, { keepVisible: footer });
    assert.equal(footer.getBoundingClientRect().top, 400);

    fixture.flushFrame(16);
    fixture.flushFrame(32);
    assert.equal(footer.getBoundingClientRect().top, 400);
});

test('growing content keeps the original anchor when the control stays visible', () => {
    const fixture = createEnvironment();
    const scroller = fixture.context.VOID_AnchorScroller;
    const page = fixture.documentElement;
    let footerDocumentTop = 1150;
    const footer = {
        isConnected: true,
        getBoundingClientRect() {
            const top = footerDocumentTop - page.scrollTop;
            return { top, bottom: top + 30 };
        }
    };

    page.scrollTop = 900;
    scroller.preserveElement(fixture.target, () => {
        footerDocumentTop = 2500;
    }, { keepVisible: footer });
    assert.equal(page.scrollTop, 900);
    assert.equal(fixture.target.getBoundingClientRect().top, 100);
});

test('smooth scroller clamps to scrollHeight, stops when stuck at boundary, and uses passive listeners', () => {
    const fixture = createEnvironment();
    const smooth = fixture.context.VOID_SmoothScroller;
    const results = [];

    // Short page: scrollHeight < clientHeight must clamp to 0 without looping.
    fixture.documentElement.scrollHeight = 500;
    fixture.documentElement.clientHeight = 800;
    fixture.documentElement.scrollTop = 0;
    smooth.scrollTo(400, 0, (completed) => results.push(completed));
    assert.equal(fixture.documentElement.scrollTop, 0);
    assert.equal(smooth.target, null);
    assert.deepEqual(results, [true]);

    // Real boundary clamp: browser refuses scrollTop past 600 even though scrollHeight says 5000.
    let rawScrollTop = 580;
    Object.defineProperty(fixture.documentElement, 'scrollTop', {
        configurable: true,
        get() {
            return rawScrollTop;
        },
        set(value) {
            rawScrollTop = Math.min(600, Math.max(0, value));
        }
    });
    fixture.documentElement.scrollHeight = 5000;
    smooth.scrollTo(1200, 0, (completed) => results.push(completed));
    assert.equal(fixture.listenerOption('wheel').passive, true);
    assert.equal(fixture.listenerOption('touchstart').passive, true);
    assert.equal(fixture.listenerCount('test'), 0, 'IE11 passive probe must be removed');
    fixture.flushFrame(16);
    assert.equal(rawScrollTop, 600);
    assert.equal(smooth.target, null, 'stuck scrollTop must terminate animation');
    assert.equal(fixture.pendingFrameCount(), 0);
    assert.deepEqual(results, [true, true]);
});

test('smooth scroller jumps immediately under prefers-reduced-motion', () => {
    const fixture = createEnvironment({ reducedMotion: true });
    const smooth = fixture.context.VOID_SmoothScroller;
    const results = [];

    smooth.scrollTo(1000, -60, (completed) => results.push(completed));

    assert.equal(fixture.documentElement.scrollTop, 940);
    assert.equal(smooth.target, null);
    assert.equal(fixture.pendingFrameCount(), 0);
    assert.equal(fixture.listenerCount('wheel'), 0);
    assert.deepEqual(results, [true]);
});

test('synchronous anchor start skips interaction bindings and align measures target rect once', () => {
    const fixture = createEnvironment();
    const scroller = fixture.context.VOID_AnchorScroller;
    let rectCalls = 0;
    let toggleCalls = 0;
    const origRect = fixture.target.getBoundingClientRect.bind(fixture.target);
    fixture.target.getBoundingClientRect = () => {
        rectCalls += 1;
        return origRect();
    };
    const origToggle = fixture.documentElement.classList.toggle.bind(fixture.documentElement.classList);
    fixture.documentElement.classList.toggle = (name, active) => {
        toggleCalls += 1;
        return origToggle(name, active);
    };

    // Numeric target completes synchronously without binding listeners or toggling lock class (other than stop()).
    toggleCalls = 0;
    assert.equal(scroller.start(200), true);
    assert.equal(fixture.documentElement.scrollTop, 200);
    assert.equal(fixture.listenerCount('wheel'), 0);
    assert.equal(toggleCalls, 1); // only from initial stop()

    // Non-stabilized auto alignment measures rect once and never binds interaction listeners.
    rectCalls = 0;
    toggleCalls = 0;
    assert.equal(scroller.start('#target', 0, { behavior: 'auto', stabilize: false }), true);
    assert.equal(rectCalls, 1);
    assert.equal(fixture.listenerCount('wheel'), 0);
    assert.equal(toggleCalls, 1); // only from initial stop()
});
