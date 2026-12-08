VOID_Util = {
    throttle: function (fn, delay, atleast) {
        var timer = null;
        var previous = null;

        return function () {
            var now = Date.now();

            if (!previous) previous = now;

            if (now - previous > atleast) {
                clearTimeout(timer);
                timer = null;
                fn();
                // 重置上一次开始时间为本次结束时间
                previous = now;
            } else {
                clearTimeout(timer);
                timer = setTimeout(function () {
                    timer = null;
                    previous = Date.now();
                    fn();
                }, delay);
            }
        };
    },

    clickIn: function (e, el) {
        var element = typeof el === 'string' ? document.querySelector(el) : el;

        if (!element || !e) return false;
        return element === e.target || element.contains(e.target);
    },

    getContentHeight: function (element) {
        var height;
        var style;

        if (!element || typeof element.getBoundingClientRect !== 'function') return 0;
        height = element.getBoundingClientRect().height || 0;
        if (typeof window.getComputedStyle !== 'function') return height;
        style = window.getComputedStyle(element);
        return Math.max(0, height
            - (parseFloat(style.paddingTop) || 0)
            - (parseFloat(style.paddingBottom) || 0)
            - (parseFloat(style.borderTopWidth) || 0)
            - (parseFloat(style.borderBottomWidth) || 0));
    },

    getHashTarget: function (hash) {
        if (typeof(hash) != 'string' || hash == '' || hash == '#') return null;
        var id = hash.charAt(0) == '#' ? hash.slice(1) : hash;
        if (id == '') return null;
        try {
            id = decodeURIComponent(id);
        } catch (err) {
            console.log(err);
        }
        return document.getElementById(id);
    },

    setCookie: function (name, value, time) {
        if (time > 0) {
            document.cookie = name + '=' + escape(value) + ';max-age=' + String(time) + ';path=/';
        } else {
            // session
            document.cookie = name + '=' + escape(value) + ';path=/';
        }
    },

    removeCookie: function (name) {
        document.cookie = name + '=;max-age=0;path=/';
    },

    getCookie: function (name) {
        var reg = new RegExp('(^| )' + name + '=([^;]*)(;|$)');
        var arr = document.cookie.match(reg);
        if (arr)
            return unescape(arr[2]);
        else
            return null;
    },

    prefersReducedMotion: function () {
        return !!(window.matchMedia
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    },

    focusWithoutScroll: function (element) {
        if (!element || typeof element.focus !== 'function') {
            return;
        }
        element.focus({ preventScroll: true });
    },

    isPrimaryClick: function (event) {
        return !!(event
            && !event.defaultPrevented
            && (typeof event.button !== 'number' || event.button === 0)
            && !event.metaKey
            && !event.ctrlKey
            && !event.shiftKey
            && !event.altKey);
    }
};
