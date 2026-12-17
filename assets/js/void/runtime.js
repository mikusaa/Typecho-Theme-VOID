var VOID = {
    pjaxLifecycleBound: false,
    pjaxLifecycleHandlers: null,
    pjaxAbortRestorePending: false,
    emotePicker: null,
    emoteContentObserver: null,
    emoteGeneration: 0,
    emoteContentGeneration: 0,
    typographyGeneration: 0,

    safeRunPangu: function (root) {
        try {
            VOID_Content.pangu(root);
        } catch (err) {
            console.error('Pangu init failed:', err);
        }
    },

    cancelScheduledTypography: function () {
        this.typographyGeneration += 1;
    },

    isTypographyReady: function () {
        if (typeof document.querySelectorAll !== 'function'
            || typeof window.getComputedStyle !== 'function') {
            return true;
        }

        var enteringContent = document.querySelectorAll('.float-up');
        for (var index = 0; index < enteringContent.length; index++) {
            if (parseFloat(window.getComputedStyle(enteringContent[index]).opacity) === 0) {
                return false;
            }
        }

        return true;
    },

    scheduleTypography: function (panguRoot) {
        var generation = ++this.typographyGeneration;
        var container = VOID_Content.getMathContainer();
        var mathJaxLoadPromise = VOID_Content.prepareMath(container);
        var visibilityChecksRemaining = 120;
        var scheduleFrame = typeof window.requestAnimationFrame === 'function'
            ? window.requestAnimationFrame.bind(window)
            : function (callback) {
                window.setTimeout(callback, 34);
            };
        var run = function () {
            if (generation !== VOID.typographyGeneration) {
                return;
            }

            VOID.safeRunPangu(panguRoot);
            VOID_Content.bigfoot();
            VOID_Content.math(container, generation, mathJaxLoadPromise);
            VOID_Content.hyphenate();
        };
        var runWhenVisible = function () {
            if (generation !== VOID.typographyGeneration) {
                return;
            }

            if (VOID.isTypographyReady() || visibilityChecksRemaining <= 0) {
                run();
                return;
            }

            visibilityChecksRemaining -= 1;
            scheduleFrame(runWhenVisible);
        };

        scheduleFrame(function () {
            scheduleFrame(runWhenVisible);
        });
    },

    resolvePjaxOptions: function (args) {
        var index;
        var event = args && args[0];
        var originalEvent = event && event.originalEvent ? event.originalEvent : event;
        var detail = originalEvent && originalEvent.detail;

        if (detail && detail.options && typeof detail.options === 'object') {
            return detail.options;
        }

        for (index = detail && detail.args && typeof detail.args.length === 'number'
            ? detail.args.length - 1 : -1; index >= 0; index--) {
            if (detail.args[index]
                && typeof detail.args[index] === 'object'
                && detail.args[index].container) {
                return detail.args[index];
            }
        }

        for (index = args ? args.length - 1 : -1; index >= 0; index--) {
            if (args[index] && typeof args[index] === 'object' && args[index].container) {
                return args[index];
            }
        }

        return null;
    },

    bindPjaxLifecycle: function () {
        if (!VOIDConfig.PJAX || this.pjaxLifecycleBound) {
            return;
        }

        this.pjaxLifecycleHandlers = {
            send: function () {
                var options = VOID.resolvePjaxOptions(arguments);

                if (VOID.isMainPjaxRequest(options)) {
                    // 新的主导航会立即重新销毁页面，被取代的请求无需先恢复旧 DOM。
                    VOID.pjaxAbortRestorePending = false;
                }

                if (AjaxComment.isCommentPjaxRequest(options)) {
                    AjaxComment.cancelSubmit();
                    VOID.destroyEmotes();
                    AjaxComment.setCommentPageLoading(true);
                    return;
                }

                if (VOID.isMainPjaxRequest(options)) {
                    AjaxComment.cancelSubmit();
                    VOID.beforePjax();
                }
            },
            beforeReplace: function () {
                var options = VOID.resolvePjaxOptions(arguments);

                if (AjaxComment.isCommentPjaxRequest(options)) {
                    VOID.destroyEmotes();
                    AjaxComment.beforePjaxReplace();
                    return;
                }

                if (VOID.isMainPjaxRequest(options)) {
                    AjaxComment.beforePjaxReplace();
                    VOID.beforePjaxReplace();
                }
            },
            complete: function () {
                var options = VOID.resolvePjaxOptions(arguments);

                if (AjaxComment.isCommentPjaxRequest(options)) {
                    AjaxComment.afterPagePjax(options);
                    return;
                }

                if (VOID.isMainPjaxRequest(options)) {
                    VOID.afterPjax(options);
                }
            },
            abort: function () {
                var options = VOID.resolvePjaxOptions(arguments);

                if (!VOID.isMainPjaxRequest(options)) {
                    return;
                }

                // VoidPjax 在同一调用中先派发 abort、再派发替代请求的 send；
                // 延到微任务判断，只有替代请求不是主导航时才恢复旧页面。
                VOID.pjaxAbortRestorePending = true;
                Promise.resolve().then(function () {
                    if (!VOID.pjaxAbortRestorePending) {
                        return;
                    }
                    VOID.pjaxAbortRestorePending = false;
                    VOID.afterPjax();
                });
            },
            end: function () {
                var options = VOID.resolvePjaxOptions(arguments);

                if (AjaxComment.isCommentPjaxRequest(options)) {
                    AjaxComment.endPagePjax();
                    return;
                }

                if (VOID.isMainPjaxRequest(options)) {
                    VOID.endPjax();
                }
            }
        };

        document.addEventListener('pjax:send', this.pjaxLifecycleHandlers.send);
        document.addEventListener('pjax:beforeReplace', this.pjaxLifecycleHandlers.beforeReplace);
        document.addEventListener('pjax:complete', this.pjaxLifecycleHandlers.complete);
        document.addEventListener('pjax:abort', this.pjaxLifecycleHandlers.abort);
        document.addEventListener('pjax:end', this.pjaxLifecycleHandlers.end);
        this.pjaxLifecycleBound = true;
    },

    unbindPjaxLifecycle: function () {
        var handlers = this.pjaxLifecycleHandlers;

        if (!handlers) {
            this.pjaxLifecycleBound = false;
            return;
        }

        document.removeEventListener('pjax:send', handlers.send);
        document.removeEventListener('pjax:beforeReplace', handlers.beforeReplace);
        document.removeEventListener('pjax:complete', handlers.complete);
        document.removeEventListener('pjax:abort', handlers.abort);
        document.removeEventListener('pjax:end', handlers.end);
        this.pjaxLifecycleHandlers = null;
        this.pjaxLifecycleBound = false;
        this.pjaxAbortRestorePending = false;
    },

    initPageContent: function (options) {
        var isPjax = !!(options && options.isPjax);
        var container = document.getElementById('pjax-container');
        var scope = container || document;

        VOID_Content.parseBoardThumbs();
        VOID_Gallery.init();
        VOID_PhotoSets.init();
        VOID_PhotoSwipe.init();
        VOID_VideoPlayers.init(scope);
        VOID_AnimatedImages.init(scope);
        VOID_RewardDialog.init();

        if (typeof VOID_CardCover !== 'undefined') {
            VOID_CardCover.init(container);
        }
        VOID_Ui.MasonryCtrler.init();
        VOID_Ui.lazyload();

        VOID_Content.countWords();
        VOID_Content.parseDetails();
        VOID_Content.parseTables(scope);
        VOID_Content.parseTOC();
        if (typeof VOID_ControllerPanel !== 'undefined') {
            if (isPjax) {
                VOID_ControllerPanel.refresh();
            } else {
                VOID_ControllerPanel.init();
            }
        }
        VOID_Content.highlight();
        VOID_Content.parseUrl();
        VOID.scheduleTypography(isPjax ? scope : undefined);
        if (isPjax) {
            loadClipboard();
        }

        VOID_Vote.reload();
        VOID.initEmotes();
        AjaxComment.init();
        VOID_Ui.checkScrollTop();
        VOID_Ui.syncPageShell();
    },

    // 初始化单页应用
    init: function () {
        /* 初始化 UI */
        VOID_Ui.DarkModeSwitcher.checkColorScheme();
        VOID_Ui.headroom();
        this.initPageContent({ isPjax: false });
        VOID_Ui.bindDismissEvents();
    },

    needsAnimatedEmotes: function (scope) {
        return !!(scope && typeof scope.querySelector === 'function'
            && scope.querySelector('.biaoqing--bangumi[data-animated-src]'));
    },

    ensureEmoteAssets: function (needCss) {
        var hasUtil = typeof VOID_Util !== 'undefined' && VOID_Util;
        var jsUrl = hasUtil ? VOID_Util.getLazyAsset('emotePickerJs') : '';
        var cssUrl = needCss && hasUtil ? VOID_Util.getLazyAsset('emotePickerCss') : '';
        var tasks = [];

        if (!window.VoidEmotes && !jsUrl) {
            return Promise.resolve(null);
        }
        if (cssUrl) {
            tasks.push(VOID_Util.loadStylesheet(cssUrl));
        }
        if (!window.VoidEmotes) {
            tasks.push(VOID_Util.loadScript(jsUrl));
        }
        if (tasks.length === 0) {
            return Promise.resolve(window.VoidEmotes || null);
        }
        return Promise.all(tasks).then(function () {
            return window.VoidEmotes || null;
        });
    },

    initEmotes: function () {
        var self = this;
        var container = document.getElementById('void-comment-emotes');
        var target = document.getElementById('textarea');
        var scope = document.getElementById('pjax-container') || document;
        var needsPicker = !!(container && target);
        var needsAnimated = this.needsAnimatedEmotes(scope);
        var pickerGeneration;
        var contentGeneration;
        var cssUrl;

        if (this.emotePicker && typeof this.emotePicker.destroy === 'function') {
            this.emotePicker.destroy();
        }
        if (this.emoteContentObserver && typeof this.emoteContentObserver.destroy === 'function') {
            this.emoteContentObserver.destroy();
        }
        this.emotePicker = null;
        this.emoteContentObserver = null;
        pickerGeneration = ++this.emoteGeneration;
        contentGeneration = ++this.emoteContentGeneration;

        if (!needsPicker && !needsAnimated) {
            return;
        }

        if (window.VoidEmotes) {
            if (needsPicker) {
                cssUrl = typeof VOID_Util !== 'undefined' && VOID_Util
                    ? VOID_Util.getLazyAsset('emotePickerCss')
                    : '';
                if (cssUrl) {
                    VOID_Util.loadStylesheet(cssUrl).catch(function (err) {
                        console.error('Emote stylesheet failed to load:', err);
                    });
                }
                this.emotePicker = window.VoidEmotes.mount({
                    container: container,
                    target: target,
                    mode: 'inline'
                });
            }
            if (needsAnimated) {
                this.emoteContentObserver = window.VoidEmotes.observeContent(scope);
            }
            return;
        }

        if (typeof VOID_Util === 'undefined' || !VOID_Util || !VOID_Util.getLazyAsset('emotePickerJs')) {
            return;
        }

        this.ensureEmoteAssets(needsPicker).then(function (emotes) {
            if (!emotes) {
                return;
            }
            if (pickerGeneration === self.emoteGeneration
                && needsPicker
                && container.isConnected !== false
                && target.isConnected !== false) {
                self.emotePicker = emotes.mount({
                    container: container,
                    target: target,
                    mode: 'inline'
                });
            }
            if (contentGeneration === self.emoteContentGeneration
                && needsAnimated
                && (scope === document || scope.isConnected !== false)) {
                self.emoteContentObserver = emotes.observeContent(scope);
            }
        }, function (err) {
            console.error('Emotes failed to load:', err);
        });
    },

    initEmoteContent: function () {
        var self = this;
        var scope = document.getElementById('pjax-container') || document;
        var contentGeneration;

        if (this.emoteContentObserver && typeof this.emoteContentObserver.destroy === 'function') {
            this.emoteContentObserver.destroy();
        }
        this.emoteContentObserver = null;
        contentGeneration = ++this.emoteContentGeneration;

        if (window.VoidEmotes) {
            this.emoteContentObserver = window.VoidEmotes.observeContent(scope);
            return;
        }

        if (!this.needsAnimatedEmotes(scope)
            || typeof VOID_Util === 'undefined'
            || !VOID_Util
            || !VOID_Util.getLazyAsset('emotePickerJs')) {
            return;
        }

        this.ensureEmoteAssets(false).then(function (emotes) {
            if (!emotes
                || contentGeneration !== self.emoteContentGeneration
                || (scope !== document && scope.isConnected === false)) {
                return;
            }
            self.emoteContentObserver = emotes.observeContent(scope);
        }, function (err) {
            console.error('Emotes failed to load:', err);
        });
    },

    destroyEmotes: function () {
        this.emoteGeneration += 1;
        this.emoteContentGeneration += 1;
        if (this.emotePicker && typeof this.emotePicker.destroy === 'function') {
            this.emotePicker.destroy();
        }
        if (this.emoteContentObserver && typeof this.emoteContentObserver.destroy === 'function') {
            this.emoteContentObserver.destroy();
        }
        this.emotePicker = null;
        this.emoteContentObserver = null;
    },

    isMainPjaxRequest: function (options) {
        return !options || options.container === '#pjax-container';
    },

    // PJAX 开始前
    beforePjax: function () {
        VOID.cancelScheduledTypography();
        if (typeof VOID_AnchorScroller !== 'undefined') {
            VOID_AnchorScroller.stop();
        }
        NProgress.start();
        VOID_RewardDialog.destroy();
        VOID_PhotoSwipe.destroy();
        VOID_Gallery.suspend();
        VOID_PhotoSets.destroy();
        VOID_VideoPlayers.destroy();
        VOID_AnimatedImages.destroy();
        VOID_Content.destroyBigfoot();
        VOID.destroyEmotes();
        VOID_Ui.reset();
    },

    beforePjaxReplace: function () {
        VOID_Content.clearMath(VOID_Content.getMathContainer());
        if (typeof VOID_GalleryLazyload !== 'undefined'
            && typeof VOID_GalleryLazyload.destroy === 'function') {
            VOID_GalleryLazyload.destroy();
        }
        VOID_Ui.invalidateLoginAction();
        VOID_Ui.MasonryCtrler.destroy();
    },

    // PJAX 结束后
    afterPjax: function () {
        NProgress.done();
        VOID_Ui.invalidateLoginAction();
        this.initPageContent({ isPjax: true });
    },

    endPjax: function () {
        if (!document.querySelector('.TOC')) {
            TOC.close();
        }
    },

    alert: function (content, time) {
        var id = new Date().getTime();
        var message = document.createElement('div');
        var messages;
        var messageHeight;
        var tops = [];
        var index;
        message.className = 'msg';
        message.id = 'msg' + id;
        message.textContent = content == null ? '' : String(content);
        document.body.insertBefore(message, document.body.firstChild);
        messages = document.querySelectorAll('.msg');
        messageHeight = message.offsetHeight;
        for (index = 0; index < messages.length; index++) {
            tops.push(messages[index] !== message ? messages[index].getBoundingClientRect().top : null);
        }
        for (index = 0; index < messages.length; index++) {
            if (tops[index] !== null) {
                messages[index].style.top = tops[index] + messageHeight + 20 + 'px';
            }
        }
        message.classList.add('show');
        var t = time;
        if (typeof (t) != 'number') {
            t = 2500;
        }
        setTimeout(function () {
            message.classList.add('hide');
            setTimeout(function () {
                message.remove();
            }, 1000);
        }, t);
    },

    startSearch: function (item) {
        item = typeof item === 'string' ? document.querySelector(item) : item;
        if (!item) {
            return;
        }

        var c = item.value;
        item.value = '';
        item.blur();
        if (!c || c == '') {
            item.setAttribute('placeholder', '你还没有输入任何信息');
            return;
        }
        var t = VOIDConfig.searchBase + encodeURIComponent(c);
        if (VOIDConfig.PJAX && window.VoidPjax && typeof window.VoidPjax.visit === 'function') {
            window.VoidPjax.visit({
                url: t,
                container: '#pjax-container',
                fragment: '#pjax-container',
                timeout: 8000
            });
        } else {
            window.open(t, '_self');
        }
    },

    enterSearch: function (item, event) {
        event = event || window.event;
        if (event && (event.key === 'Enter' || event.keyCode == 13)) {
            VOID.startSearch(item);
        }
    }
};
