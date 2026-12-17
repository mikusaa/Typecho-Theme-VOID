var VOID_VideoPlayers = {
    root: null,
    generation: 0,
    entries: [],
    preloadObserver: null,
    viewportObserver: null,
    preloadMargin: '240px 0px',
    loadingDelayMs: 150,

    createSvgElement: function (tag, attrs) {
        var ns = 'http://www.w3.org/2000/svg';
        var el = typeof document.createElementNS === 'function'
            ? document.createElementNS(ns, tag)
            : document.createElement(tag);
        var key;

        if (attrs) {
            for (key in attrs) {
                if (Object.prototype.hasOwnProperty.call(attrs, key)) {
                    el.setAttribute(key, String(attrs[key]));
                }
            }
        }
        return el;
    },

    createIcon: function (kind) {
        var svg = this.createSvgElement('svg', {
            viewBox: '0 0 24 24',
            fill: 'none',
            'aria-hidden': 'true'
        });

        if (kind === 'play') {
            svg.appendChild(this.createSvgElement('polygon', {
                points: '6.5,4.5 19.5,12 6.5,19.5',
                fill: 'currentColor',
                stroke: 'currentColor',
                'stroke-width': '1.5',
                'stroke-linejoin': 'round'
            }));
        } else if (kind === 'pause') {
            svg.appendChild(this.createSvgElement('rect', {
                x: '6.5',
                y: '5.5',
                width: '3.5',
                height: '13',
                rx: '0.8',
                fill: 'currentColor'
            }));
            svg.appendChild(this.createSvgElement('rect', {
                x: '14',
                y: '5.5',
                width: '3.5',
                height: '13',
                rx: '0.8',
                fill: 'currentColor'
            }));
        } else if (kind === 'loading') {
            svg.appendChild(this.createSvgElement('circle', {
                cx: '12',
                cy: '12',
                r: '8',
                stroke: 'currentColor',
                'stroke-width': '2.2',
                'stroke-linecap': 'round',
                'stroke-opacity': '0.28'
            }));
            svg.appendChild(this.createSvgElement('path', {
                d: 'M12 4a8 8 0 0 1 8 8',
                stroke: 'currentColor',
                'stroke-width': '2.2',
                'stroke-linecap': 'round'
            }));
        }

        return svg;
    },

    isSoloParagraphChild: function (video) {
        var parent = video && video.parentNode;
        var child;

        if (!parent || String(parent.tagName || '').toLowerCase() !== 'p' || !parent.parentNode) {
            return false;
        }

        child = parent.firstChild;
        while (child) {
            if (child !== video) {
                if (child.nodeType === 1) {
                    return false;
                }
                if (child.nodeType === 3 && String(child.nodeValue || '').trim() !== '') {
                    return false;
                }
            }
            child = child.nextSibling;
        }

        return true;
    },

    isGifLikeVideo: function (video, mode) {
        if (mode !== 'gif' || !video) {
            return false;
        }
        return Boolean((video.muted || video.hasAttribute('muted'))
            && (video.loop || video.hasAttribute('loop')));
    },

    appendFirstFrameFragment: function (url) {
        var value = String(url || '').trim();

        if (!value || value.indexOf('#') !== -1) {
            return value;
        }
        if (/^(?:blob|data):/i.test(value)) {
            return value;
        }
        return value + '#t=0.001';
    },

    hasPoster: function (video) {
        var poster = video ? video.getAttribute('poster') : '';
        return Boolean(poster && String(poster).trim() !== '');
    },

    applyInitialRatio: function (container, video) {
        var width;
        var height;

        if (!container || !video) {
            return;
        }

        width = parseFloat(video.getAttribute('width'));
        height = parseFloat(video.getAttribute('height'));
        if (width > 0 && height > 0 && isFinite(width) && isFinite(height)) {
            container.style.setProperty('--void-video-ratio', String(width / height));
        }
    },

    syncVideoDimensions: function (entry) {
        var video = entry.video;
        var container = entry.container;

        if (!container || !video) {
            return;
        }

        if (video.videoWidth > 0 && video.videoHeight > 0) {
            container.style.setProperty('--void-video-ratio', String(video.videoWidth / video.videoHeight));
        }
        if (video.readyState >= 2 || this.hasPoster(video)) {
            container.setAttribute('data-void-video-ready', 'true');
        }
    },

    setState: function (entry, state, errorMessage) {
        var container = entry.container;
        var button = entry.button;
        var status = entry.status;

        entry.state = state;
        if (!container || !button) {
            return;
        }

        container.setAttribute('data-void-video-state', state);
        if (state === 'playing') {
            button.setAttribute('aria-label', '暂停视频');
            button.setAttribute('aria-pressed', 'true');
        } else if (state === 'loading') {
            button.setAttribute('aria-label', '正在加载视频，点击取消');
            button.setAttribute('aria-pressed', 'true');
        } else if (state === 'error') {
            button.setAttribute('aria-label', '视频加载失败，点击重试');
            button.setAttribute('aria-pressed', 'false');
        } else {
            button.setAttribute('aria-label', '播放视频');
            button.setAttribute('aria-pressed', 'false');
        }

        if (status) {
            status.textContent = state === 'error' ? (errorMessage || '加载失败，点击重试') : '';
        }
    },

    activateNativeControls: function (entry) {
        if (entry.mode !== 'controls' || entry.controlsActivated) {
            return;
        }

        entry.controlsActivated = true;
        entry.video.controls = true;
        entry.video.setAttribute('controls', '');
        if (entry.container) {
            entry.container.setAttribute('data-void-video-controls-active', 'true');
        }
    },

    clearLoadingTimer: function (entry) {
        if (entry.loadingTimer !== null) {
            window.clearTimeout(entry.loadingTimer);
            entry.loadingTimer = null;
        }
    },

    warmPosterFrame: function (entry) {
        var video = entry.video;
        var rawSrc;
        var nextSrc;
        var source;

        if (entry.warmed || entry.userTriggered) {
            return;
        }

        entry.warmed = true;
        if (this.hasPoster(video)) {
            if (entry.container) {
                entry.container.setAttribute('data-void-video-ready', 'true');
            }
            return;
        }

        rawSrc = video.getAttribute('src');
        if (rawSrc && String(rawSrc).trim() !== '') {
            nextSrc = this.appendFirstFrameFragment(rawSrc);
            if (nextSrc !== rawSrc) {
                video.setAttribute('src', nextSrc);
            }
        } else {
            source = video.querySelector('source[src]');
            if (source) {
                rawSrc = source.getAttribute('src');
                nextSrc = this.appendFirstFrameFragment(rawSrc);
                if (nextSrc !== rawSrc) {
                    source.setAttribute('src', nextSrc);
                }
            }
        }

        if (video.preload !== 'auto') {
            video.preload = 'metadata';
            video.setAttribute('preload', 'metadata');
            if (typeof video.load === 'function' && !(video.readyState >= 1)) {
                video.load();
            }
        }
    },

    pauseEntry: function (entry) {
        this.clearLoadingTimer(entry);
        entry.playToken += 1;
        if (typeof entry.video.pause === 'function') {
            entry.video.pause();
        }
        this.setState(entry, 'paused');
    },

    playEntry: function (entry) {
        var self = this;
        var video = entry.video;
        var generation = this.generation;
        var token;
        var wasError = entry.state === 'error';
        var playPromise;

        entry.userTriggered = true;
        this.clearLoadingTimer(entry);
        entry.playToken += 1;
        token = entry.playToken;

        video.preload = 'auto';
        video.setAttribute('preload', 'auto');
        if (wasError && typeof video.load === 'function') {
            video.load();
        }

        entry.loadingTimer = window.setTimeout(function () {
            entry.loadingTimer = null;
            if (generation !== self.generation || token !== entry.playToken) {
                return;
            }
            if (entry.state !== 'playing') {
                self.setState(entry, 'loading');
            }
        }, this.loadingDelayMs);

        if (typeof video.play !== 'function') {
            this.clearLoadingTimer(entry);
            if (entry.mode === 'controls') {
                this.activateNativeControls(entry);
            }
            this.setState(entry, 'playing');
            return;
        }

        try {
            playPromise = video.play();
        } catch (err) {
            this.clearLoadingTimer(entry);
            if (err && err.name === 'AbortError') {
                this.setState(entry, 'paused');
            } else {
                this.setState(entry, 'error');
            }
            return;
        }

        if (playPromise && typeof playPromise.then === 'function') {
            playPromise.then(function () {
                if (generation !== self.generation || token !== entry.playToken) {
                    if (typeof video.pause === 'function') {
                        video.pause();
                    }
                    return;
                }
                self.clearLoadingTimer(entry);
                if (entry.mode === 'controls') {
                    self.activateNativeControls(entry);
                }
                self.setState(entry, 'playing');
            }, function (err) {
                if (generation !== self.generation || token !== entry.playToken) {
                    return;
                }
                self.clearLoadingTimer(entry);
                if (err && err.name === 'AbortError') {
                    self.setState(entry, 'paused');
                } else {
                    self.setState(entry, 'error');
                }
            });
        }
    },

    toggleEntry: function (entry) {
        if (entry.mode === 'controls' && entry.controlsActivated) {
            return;
        }
        if (entry.state === 'playing' || entry.state === 'loading' || !entry.video.paused) {
            this.pauseEntry(entry);
            return;
        }
        this.playEntry(entry);
    },

    mountPlayer: function (entry) {
        var self = this;
        var video = entry.video;
        var parent = video.parentNode;
        var container;
        var button;
        var badge = null;
        var playSpan;
        var pauseSpan;
        var loadingSpan;
        var status;
        var existingOverlay;
        var index;

        video.controls = false;
        video.removeAttribute('controls');
        video.setAttribute('playsinline', '');
        video.playsInline = true;

        if (parent && typeof parent.getAttribute === 'function'
            && parent.getAttribute('data-void-video-player')) {
            container = parent;
            container.setAttribute('data-void-video-player', entry.mode);
            container.removeAttribute('data-void-video-controls-active');
            existingOverlay = container.querySelectorAll('.void-video-toggle, .void-video-badge');
            for (index = 0; index < existingOverlay.length; index++) {
                if (existingOverlay[index].parentNode === container) {
                    container.removeChild(existingOverlay[index]);
                }
            }
        } else {
            container = document.createElement('div');
            container.className = 'void-video-player';
            container.setAttribute('data-void-video-player', entry.mode);
            if (this.isSoloParagraphChild(video)) {
                parent.parentNode.replaceChild(container, parent);
            } else if (parent) {
                parent.insertBefore(container, video);
            }
            container.appendChild(video);
        }

        button = document.createElement('button');
        button.type = 'button';
        button.className = 'void-video-toggle';

        playSpan = document.createElement('span');
        playSpan.className = 'void-video-icon void-video-icon--play';
        playSpan.appendChild(this.createIcon('play'));

        pauseSpan = document.createElement('span');
        pauseSpan.className = 'void-video-icon void-video-icon--pause';
        pauseSpan.appendChild(this.createIcon('pause'));

        loadingSpan = document.createElement('span');
        loadingSpan.className = 'void-video-icon void-video-icon--loading';
        loadingSpan.appendChild(this.createIcon('loading'));

        status = document.createElement('span');
        status.className = 'void-video-status';
        status.setAttribute('aria-live', 'polite');

        button.appendChild(playSpan);
        button.appendChild(pauseSpan);
        button.appendChild(loadingSpan);
        button.appendChild(status);
        container.appendChild(button);

        if (this.isGifLikeVideo(video, entry.mode)) {
            badge = document.createElement('span');
            badge.className = 'void-video-badge';
            badge.setAttribute('aria-hidden', 'true');
            badge.textContent = 'GIF';
            container.appendChild(badge);
        }

        entry.container = container;
        entry.button = button;
        entry.badge = badge;
        entry.status = status;

        this.applyInitialRatio(container, video);
        this.syncVideoDimensions(entry);
        this.setState(entry, video.paused === false ? 'playing' : 'paused');

        this.listen(entry, button, 'click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            self.toggleEntry(entry);
        });
        this.listen(entry, video, 'click', function (event) {
            if (entry.mode === 'controls' && entry.controlsActivated) {
                return;
            }
            event.preventDefault();
            self.toggleEntry(entry);
        });
        this.listen(entry, video, 'playing', function () {
            self.clearLoadingTimer(entry);
            self.syncVideoDimensions(entry);
            if (entry.mode === 'controls') {
                self.activateNativeControls(entry);
            }
            self.setState(entry, 'playing');
        });
        this.listen(entry, video, 'pause', function () {
            if (entry.mode === 'controls' && entry.controlsActivated) {
                return;
            }
            if (entry.state === 'playing' || entry.state === 'loading') {
                self.clearLoadingTimer(entry);
                self.setState(entry, 'paused');
            }
        });
        this.listen(entry, video, 'ended', function () {
            if (entry.mode === 'controls' && entry.controlsActivated) {
                return;
            }
            if (!video.loop) {
                self.clearLoadingTimer(entry);
                self.setState(entry, 'paused');
            }
        });
        this.listen(entry, video, 'error', function () {
            self.clearLoadingTimer(entry);
            if (entry.userTriggered && !(entry.mode === 'controls' && entry.controlsActivated)) {
                self.setState(entry, 'error');
            }
        });
    },

    listen: function (entry, target, type, handler) {
        target.addEventListener(type, handler);
        entry.listeners.push({
            target: target,
            type: type,
            handler: handler
        });
    },

    findEntryByTarget: function (target) {
        var index;

        for (index = 0; index < this.entries.length; index++) {
            if (this.entries[index].observeTarget === target
                || this.entries[index].container === target
                || this.entries[index].video === target) {
                return this.entries[index];
            }
        }
        return null;
    },

    bindObservers: function () {
        var self = this;
        var generation = this.generation;
        var index;
        var entry;

        if (!this.entries.length) {
            return;
        }

        if (typeof window.IntersectionObserver !== 'function') {
            for (index = 0; index < this.entries.length; index++) {
                this.warmPosterFrame(this.entries[index]);
            }
            return;
        }

        this.preloadObserver = new window.IntersectionObserver(function (records) {
            var recordIndex;
            var record;
            var matched;

            if (generation !== self.generation || !self.root) {
                return;
            }

            for (recordIndex = 0; recordIndex < records.length; recordIndex++) {
                record = records[recordIndex];
                if (!record.isIntersecting) {
                    continue;
                }
                matched = self.findEntryByTarget(record.target);
                if (matched) {
                    self.warmPosterFrame(matched);
                }
                if (self.preloadObserver) {
                    self.preloadObserver.unobserve(record.target);
                }
            }
        }, {
            rootMargin: this.preloadMargin,
            threshold: 0
        });

        this.viewportObserver = new window.IntersectionObserver(function (records) {
            var recordIndex;
            var record;
            var matched;

            if (generation !== self.generation || !self.root) {
                return;
            }

            for (recordIndex = 0; recordIndex < records.length; recordIndex++) {
                record = records[recordIndex];
                if (record.isIntersecting) {
                    continue;
                }
                matched = self.findEntryByTarget(record.target);
                if (matched && matched.mode === 'gif'
                    && (matched.state === 'playing' || matched.state === 'loading' || matched.video.paused === false)) {
                    self.pauseEntry(matched);
                }
            }
        }, {
            threshold: 0
        });

        for (index = 0; index < this.entries.length; index++) {
            entry = this.entries[index];
            if (!this.hasPoster(entry.video)) {
                this.preloadObserver.observe(entry.observeTarget);
            } else {
                entry.warmed = true;
            }
            if (entry.mode === 'gif') {
                this.viewportObserver.observe(entry.observeTarget);
            }
        }
    },

    init: function (root) {
        var self = this;
        var videos;
        var index;
        var video;
        var mode;
        var entry;

        this.destroy();
        this.generation += 1;
        this.root = root || document.getElementById('pjax-container') || document;
        if (!this.root || typeof this.root.querySelectorAll !== 'function') {
            return;
        }

        videos = this.root.querySelectorAll('video[data-void-video]');
        for (index = 0; index < videos.length; index++) {
            video = videos[index];
            mode = video.getAttribute('data-void-video');
            if (mode !== 'gif' && mode !== 'controls') {
                continue;
            }

            entry = {
                video: video,
                mode: mode,
                container: null,
                button: null,
                badge: null,
                status: null,
                observeTarget: video,
                controlsActivated: false,
                state: 'paused',
                warmed: false,
                userTriggered: false,
                playToken: 0,
                loadingTimer: null,
                listeners: []
            };

            this.mountPlayer(entry);
            entry.observeTarget = entry.container;

            this.listen(entry, video, 'loadedmetadata', function (targetEntry) {
                return function () {
                    self.syncVideoDimensions(targetEntry);
                };
            }(entry));
            this.listen(entry, video, 'loadeddata', function (targetEntry) {
                return function () {
                    self.syncVideoDimensions(targetEntry);
                };
            }(entry));

            this.entries.push(entry);
        }

        this.bindObservers();
    },

    destroy: function () {
        var index;
        var listenerIndex;
        var entry;
        var listener;

        this.generation += 1;

        if (this.preloadObserver) {
            this.preloadObserver.disconnect();
            this.preloadObserver = null;
        }
        if (this.viewportObserver) {
            this.viewportObserver.disconnect();
            this.viewportObserver = null;
        }

        for (index = 0; index < this.entries.length; index++) {
            entry = this.entries[index];
            this.clearLoadingTimer(entry);
            entry.playToken += 1;
            for (listenerIndex = 0; listenerIndex < entry.listeners.length; listenerIndex++) {
                listener = entry.listeners[listenerIndex];
                listener.target.removeEventListener(listener.type, listener.handler);
            }
            if (entry.video && entry.video.paused === false && typeof entry.video.pause === 'function') {
                entry.video.pause();
            }
            if (entry.button && entry.button.parentNode) {
                entry.button.parentNode.removeChild(entry.button);
            }
            if (entry.badge && entry.badge.parentNode) {
                entry.badge.parentNode.removeChild(entry.badge);
            }
            if (entry.container) {
                entry.container.removeAttribute('data-void-video-controls-active');
            }
            if (entry.video) {
                entry.video.controls = true;
                entry.video.setAttribute('controls', '');
            }
        }

        this.entries = [];
        this.root = null;
    },

    __test: {
        appendFirstFrameFragment: function (url) {
            return VOID_VideoPlayers.appendFirstFrameFragment(url);
        },
        isGifLikeVideo: function (video, mode) {
            return VOID_VideoPlayers.isGifLikeVideo(video, mode);
        },
        isSoloParagraphChild: function (video) {
            return VOID_VideoPlayers.isSoloParagraphChild(video);
        }
    }
};
