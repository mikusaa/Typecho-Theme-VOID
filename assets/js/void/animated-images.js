var VOID_AnimatedImages = {
    root: null,
    generation: 0,
    entries: [],
    viewportObserver: null,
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

    isLightboxOnly: function (figure) {
        var photoSet;
        var layout;
        var count;

        if (!figure || typeof figure.closest !== 'function') {
            return false;
        }
        if (figure.closest('[data-void-gallery]')) {
            return true;
        }

        photoSet = figure.closest('[data-void-photo-set]');
        if (!photoSet) {
            return false;
        }

        layout = photoSet.getAttribute('data-void-photo-layout');
        if (layout === 'single') {
            return false;
        }
        count = parseInt(photoSet.getAttribute('data-void-photo-count'), 10);
        return layout === 'grid' || layout === 'rows' || count > 1;
    },

    clearLoadingTimer: function (entry) {
        if (entry.loadingTimer !== null) {
            window.clearTimeout(entry.loadingTimer);
            entry.loadingTimer = null;
        }
    },

    cancelLoader: function (entry) {
        if (entry.loader) {
            entry.loader.onload = null;
            entry.loader.onerror = null;
            entry.loader = null;
        }
    },

    setState: function (entry, state, errorMessage) {
        var figure = entry.figure;
        var link = entry.link;
        var status = entry.status;

        entry.state = state;
        figure.setAttribute('data-void-animated-state', state);

        if (entry.mode === 'inline' && link) {
            if (state === 'playing') {
                link.setAttribute('aria-label', '暂停动图');
                link.setAttribute('aria-pressed', 'true');
            } else if (state === 'loading') {
                link.setAttribute('aria-label', '正在加载动图，点击取消');
                link.setAttribute('aria-pressed', 'true');
            } else if (state === 'error') {
                link.setAttribute('aria-label', '动图加载失败，点击重试');
                link.setAttribute('aria-pressed', 'false');
            } else {
                link.setAttribute('aria-label', '播放动图');
                link.setAttribute('aria-pressed', 'false');
            }
        }

        if (status) {
            status.textContent = state === 'error' ? (errorMessage || '加载失败，点击重试') : '';
        }
    },

    pauseEntry: function (entry) {
        this.clearLoadingTimer(entry);
        this.cancelLoader(entry);
        entry.playToken += 1;
        if (entry.image && entry.posterSrc) {
            entry.image.setAttribute('src', entry.posterSrc);
        }
        this.setState(entry, 'paused');
    },

    playEntry: function (entry) {
        var self = this;
        var generation = this.generation;
        var token;
        var loader;

        this.clearLoadingTimer(entry);
        this.cancelLoader(entry);
        entry.playToken += 1;
        token = entry.playToken;

        if (typeof window.Image !== 'function') {
            entry.image.setAttribute('src', entry.animatedSrc);
            this.setState(entry, 'playing');
            return;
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

        loader = new window.Image();
        entry.loader = loader;
        loader.onload = function () {
            if (generation !== self.generation || token !== entry.playToken) {
                return;
            }
            entry.loader = null;
            self.clearLoadingTimer(entry);
            entry.image.setAttribute('src', entry.animatedSrc);
            self.setState(entry, 'playing');
        };
        loader.onerror = function () {
            if (generation !== self.generation || token !== entry.playToken) {
                return;
            }
            entry.loader = null;
            self.clearLoadingTimer(entry);
            if (entry.posterSrc) {
                entry.image.setAttribute('src', entry.posterSrc);
            }
            self.setState(entry, 'error');
        };
        loader.src = entry.animatedSrc;
    },

    toggleEntry: function (entry) {
        if (entry.state === 'playing' || entry.state === 'loading') {
            this.pauseEntry(entry);
            return;
        }
        this.playEntry(entry);
    },

    listen: function (entry, target, type, handler) {
        target.addEventListener(type, handler);
        entry.listeners.push({
            target: target,
            type: type,
            handler: handler
        });
    },

    clearOverlayNodes: function (link) {
        var existing;
        var index;

        if (!link || typeof link.querySelectorAll !== 'function') {
            return;
        }
        existing = link.querySelectorAll('.void-animated-toggle, .void-animated-badge');
        for (index = 0; index < existing.length; index++) {
            if (existing[index].parentNode === link) {
                link.removeChild(existing[index]);
            }
        }
    },

    mountEntry: function (entry) {
        var self = this;
        var figure = entry.figure;
        var link = entry.link;
        var badge;
        var toggle;
        var playSpan;
        var pauseSpan;
        var loadingSpan;
        var status;

        this.clearOverlayNodes(link);
        figure.setAttribute('data-void-animated-mode', entry.mode);

        badge = document.createElement('span');
        badge.className = 'void-animated-badge';
        badge.setAttribute('aria-hidden', 'true');
        badge.textContent = 'GIF';
        entry.badge = badge;

        if (entry.mode === 'lightbox') {
            figure.removeAttribute('data-void-animated-state');
            link.appendChild(badge);
            return;
        }

        entry.hadZoomAttr = link.hasAttribute('data-void-image-zoom');
        if (entry.hadZoomAttr) {
            link.removeAttribute('data-void-image-zoom');
        }
        link.setAttribute('role', 'button');

        toggle = document.createElement('span');
        toggle.className = 'void-animated-toggle';
        toggle.setAttribute('aria-hidden', 'true');

        playSpan = document.createElement('span');
        playSpan.className = 'void-animated-icon void-animated-icon--play';
        playSpan.appendChild(this.createIcon('play'));

        pauseSpan = document.createElement('span');
        pauseSpan.className = 'void-animated-icon void-animated-icon--pause';
        pauseSpan.appendChild(this.createIcon('pause'));

        loadingSpan = document.createElement('span');
        loadingSpan.className = 'void-animated-icon void-animated-icon--loading';
        loadingSpan.appendChild(this.createIcon('loading'));

        status = document.createElement('span');
        status.className = 'void-animated-status';
        status.setAttribute('aria-live', 'polite');

        toggle.appendChild(playSpan);
        toggle.appendChild(pauseSpan);
        toggle.appendChild(loadingSpan);
        toggle.appendChild(status);
        link.appendChild(toggle);
        link.appendChild(badge);

        entry.toggle = toggle;
        entry.status = status;
        this.setState(entry, 'paused');

        this.listen(entry, link, 'click', function (event) {
            if (typeof VOID_Util !== 'undefined' && VOID_Util
                && typeof VOID_Util.isPrimaryClick === 'function'
                && !VOID_Util.isPrimaryClick(event)) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            self.toggleEntry(entry);
        });

        this.listen(entry, link, 'keydown', function (event) {
            var key = event && event.key;
            if (key === ' ' || key === 'Spacebar') {
                event.preventDefault();
                self.toggleEntry(entry);
            }
        });
    },

    findEntryByFigure: function (figure) {
        var index;

        for (index = 0; index < this.entries.length; index++) {
            if (this.entries[index].figure === figure) {
                return this.entries[index];
            }
        }
        return null;
    },

    bindViewportObserver: function () {
        var self = this;
        var generation = this.generation;
        var index;
        var entry;

        if (!this.entries.length || typeof window.IntersectionObserver !== 'function') {
            return;
        }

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
                matched = self.findEntryByFigure(record.target);
                if (matched && matched.mode === 'inline'
                    && (matched.state === 'playing' || matched.state === 'loading')) {
                    self.pauseEntry(matched);
                }
            }
        }, {
            threshold: 0
        });

        for (index = 0; index < this.entries.length; index++) {
            entry = this.entries[index];
            if (entry.mode === 'inline') {
                this.viewportObserver.observe(entry.figure);
            }
        }
    },

    init: function (root) {
        var figures;
        var index;
        var figure;
        var link;
        var image;
        var animatedSrc;
        var posterSrc;
        var entry;

        this.destroy();
        this.generation += 1;
        this.root = root || document.getElementById('pjax-container') || document;
        if (!this.root || typeof this.root.querySelectorAll !== 'function') {
            return;
        }

        figures = this.root.querySelectorAll('figure[data-void-animated-image]');
        for (index = 0; index < figures.length; index++) {
            figure = figures[index];
            link = figure.querySelector('a.void-image-link');
            image = link ? link.querySelector('img[data-void-animated-src]') : null;
            if (!link || !image) {
                continue;
            }

            animatedSrc = String(image.getAttribute('data-void-animated-src') || '').trim();
            posterSrc = String(
                image.getAttribute('data-void-poster-src')
                || image.getAttribute('src')
                || image.getAttribute('data-src')
                || ''
            ).trim();
            if (!animatedSrc || !posterSrc || animatedSrc === posterSrc) {
                continue;
            }

            entry = {
                figure: figure,
                link: link,
                image: image,
                animatedSrc: animatedSrc,
                posterSrc: posterSrc,
                mode: this.isLightboxOnly(figure) ? 'lightbox' : 'inline',
                hadZoomAttr: false,
                toggle: null,
                badge: null,
                status: null,
                state: 'paused',
                playToken: 0,
                loadingTimer: null,
                loader: null,
                listeners: []
            };

            this.mountEntry(entry);
            this.entries.push(entry);
        }

        this.bindViewportObserver();
    },

    destroy: function () {
        var index;
        var listenerIndex;
        var entry;
        var listener;

        this.generation += 1;

        if (this.viewportObserver) {
            this.viewportObserver.disconnect();
            this.viewportObserver = null;
        }

        for (index = 0; index < this.entries.length; index++) {
            entry = this.entries[index];
            this.clearLoadingTimer(entry);
            this.cancelLoader(entry);
            entry.playToken += 1;

            for (listenerIndex = 0; listenerIndex < entry.listeners.length; listenerIndex++) {
                listener = entry.listeners[listenerIndex];
                listener.target.removeEventListener(listener.type, listener.handler);
            }

            if (entry.mode === 'inline') {
                if (entry.image && entry.posterSrc) {
                    entry.image.setAttribute('src', entry.posterSrc);
                }
                if (entry.link) {
                    entry.link.removeAttribute('role');
                    entry.link.removeAttribute('aria-label');
                    entry.link.removeAttribute('aria-pressed');
                    if (entry.hadZoomAttr) {
                        entry.link.setAttribute('data-void-image-zoom', '');
                    }
                }
            }

            if (entry.toggle && entry.toggle.parentNode) {
                entry.toggle.parentNode.removeChild(entry.toggle);
            }
            if (entry.badge && entry.badge.parentNode) {
                entry.badge.parentNode.removeChild(entry.badge);
            }
            if (entry.figure) {
                entry.figure.removeAttribute('data-void-animated-mode');
                entry.figure.removeAttribute('data-void-animated-state');
            }
        }

        this.entries = [];
        this.root = null;
    },

    __test: {
        isLightboxOnly: function (figure) {
            return VOID_AnimatedImages.isLightboxOnly(figure);
        }
    }
};
