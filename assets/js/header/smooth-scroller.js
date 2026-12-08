VOID_SmoothScroller = {
    target: null,
    SMOOTH: 15,
    raf: null,
    callback: null,

    finish: function (completed) {
        var callback = VOID_SmoothScroller.callback;

        if (VOID_SmoothScroller.raf !== null) {
            cancelAnimationFrame(VOID_SmoothScroller.raf);
        }
        VOID_SmoothScroller.removeEventListener();
        VOID_SmoothScroller.target = null;
        VOID_SmoothScroller.raf = null;
        VOID_SmoothScroller.callback = null;

        if (typeof callback === 'function') {
            callback(completed);
        }
    },

    move: function () {
        if (VOID_SmoothScroller.target === null) return;

        var scrollingElement = document.scrollingElement || document.documentElement;
        var cur = scrollingElement.scrollTop;
        var next;
        var step = Math.ceil(Math.abs(VOID_SmoothScroller.target - cur) / VOID_SmoothScroller.SMOOTH);

        if (Math.abs(VOID_SmoothScroller.target - cur) < 1) {
            scrollingElement.scrollTop = VOID_SmoothScroller.target;
            VOID_SmoothScroller.finish(true);
            return;
        }

        next = cur >= VOID_SmoothScroller.target ? cur - step : cur + step;
        scrollingElement.scrollTop = next;
        if (scrollingElement.scrollTop === cur) {
            VOID_SmoothScroller.finish(true);
            return;
        }
        VOID_SmoothScroller.raf = requestAnimationFrame(VOID_SmoothScroller.move);
    },

    addEventListener: function () {
        window.addEventListener('wheel', VOID_SmoothScroller.stop, { passive: true });
        window.addEventListener('mousedown', VOID_SmoothScroller.stop);
        window.addEventListener('touchstart', VOID_SmoothScroller.stop, { passive: true });
    },

    removeEventListener: function () {
        window.removeEventListener('wheel', VOID_SmoothScroller.stop);
        window.removeEventListener('mousedown', VOID_SmoothScroller.stop);
        window.removeEventListener('touchstart', VOID_SmoothScroller.stop);
    },

    scrollTo: function (target, offset, callback) {
        var scrollingElement = document.scrollingElement || document.documentElement;
        var maxScroll;

        if (target === null) return;
        if (typeof(target) == 'object') {
            target = target.getBoundingClientRect().top + scrollingElement.scrollTop;
        } else if (typeof(target) == 'string') {
            var element = document.querySelector(target);
            if (!element) return;
            target = element.getBoundingClientRect().top + scrollingElement.scrollTop;
        }
        if (typeof(offset) == 'number') {
            target += offset;
        }
        // 若超出顶部或无法到达
        maxScroll = Math.max(0, scrollingElement.scrollHeight - document.documentElement.clientHeight);
        target = Math.max(0, Math.min(target, maxScroll));

        VOID_SmoothScroller.stop();
        VOID_SmoothScroller.target = target;
        VOID_SmoothScroller.callback = callback || null;
        if (VOID_Util.prefersReducedMotion()) {
            scrollingElement.scrollTop = target;
            VOID_SmoothScroller.finish(true);
            return;
        }
        VOID_SmoothScroller.addEventListener();
        VOID_SmoothScroller.move();
    },

    stop: function () {
        if (VOID_SmoothScroller.target === null && VOID_SmoothScroller.raf === null) {
            VOID_SmoothScroller.removeEventListener();
            return;
        }
        VOID_SmoothScroller.finish(false);
    }
};
