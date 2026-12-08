var VOID_PhotoSwipe = {
    root: null,
    lightbox: null,
    handlers: null,
    sourceLink: null,
    isDestroying: false,
    generation: 0,
    openGeneration: 0,

    hasLazyAssets: function () {
        return !!(typeof VOID_Util !== 'undefined' && VOID_Util
            && typeof VOID_Util.getLazyAsset === 'function'
            && VOID_Util.getLazyAsset('photoswipeJs'));
    },

    getSafeAreaElement: function () {
        var element = window.pswp && window.pswp.element;

        if (!element) {
            element = document.querySelector('.void-photoswipe');
        }
        return element || null;
    },

    parseSafeAreaInset: function (style, side) {
        var value = style
            ? parseFloat(style.getPropertyValue('--void-pswp-safe-' + side))
            : NaN;
        return Number.isFinite(value) && value >= 0 ? value : 0;
    },

    getSafeAreaInset: function (side) {
        var element = this.getSafeAreaElement();

        if (!element) {
            return 0;
        }
        return this.parseSafeAreaInset(window.getComputedStyle(element), side);
    },

    getPadding: function (viewportSize) {
        var isMobile = viewportSize && viewportSize.x <= 600;
        var verticalPadding = isMobile ? 16 : 24;
        var horizontalPadding = isMobile ? 12 : 24;
        var element = this.getSafeAreaElement();
        var style = element ? window.getComputedStyle(element) : null;

        return {
            top: Math.max(verticalPadding, this.parseSafeAreaInset(style, 'top')),
            right: Math.max(horizontalPadding, this.parseSafeAreaInset(style, 'right')),
            bottom: Math.max(verticalPadding, this.parseSafeAreaInset(style, 'bottom')),
            left: Math.max(horizontalPadding, this.parseSafeAreaInset(style, 'left'))
        };
    },

    findLink: function (target) {
        var link = target && target.closest ? target.closest('[data-void-image-zoom]') : null;
        return link && (!this.root || this.root.contains(link)) ? link : null;
    },

    getGroupElement: function (link) {
        var gallerySet = link.closest('[data-void-gallery-set]');
        var article;

        if (gallerySet && (!this.root || this.root.contains(gallerySet))) {
            return gallerySet;
        }

        article = link.closest('article');
        if (article && (!this.root || this.root.contains(article))) {
            return article;
        }
        return link;
    },

    getGroupLinks: function (link) {
        var group = this.getGroupElement(link);

        if (!group || group === link) {
            return [link];
        }
        return Array.prototype.slice.call(group.querySelectorAll('a[data-void-image-zoom]'));
    },

    getSourceImage: function (link) {
        return link ? link.querySelector('img[data-void-image-content]') : null;
    },

    getImageFigure: function (link) {
        var figure = link.closest('[data-void-image-item]');
        return figure && (!this.root || this.root.contains(figure)) ? figure : null;
    },

    parseDimension: function (value) {
        var dimension = parseInt(value, 10);
        return isFinite(dimension) && dimension > 0 ? dimension : 0;
    },

    resolveDisplayDimensions: function (link, image) {
        var figure = this.getImageFigure(link);
        var width = figure ? this.parseDimension(figure.getAttribute('data-void-image-width')) : 0;
        var height = figure ? this.parseDimension(figure.getAttribute('data-void-image-height')) : 0;

        if (!width || !height) {
            width = this.parseDimension(image && image.getAttribute('width'));
            height = this.parseDimension(image && image.getAttribute('height'));
        }
        return width && height ? { width: width, height: height } : null;
    },

    resolveNaturalDimensions: function (image) {
        var width = this.parseDimension(image && image.naturalWidth);
        var height = this.parseDimension(image && image.naturalHeight);

        return width && height ? { width: width, height: height } : null;
    },

    resolveDimensions: function (link, image) {
        return this.resolveNaturalDimensions(image)
            || this.resolveDisplayDimensions(link, image);
    },

    applyDimensions: function (itemData, dimensions) {
        if (!itemData || !dimensions) {
            return;
        }
        itemData.width = dimensions.width;
        itemData.height = dimensions.height;
        itemData.w = dimensions.width;
        itemData.h = dimensions.height;
    },

    syncLoadedDimensions: function (event) {
        var content = event && event.content;
        var slide = event && event.slide;
        var contentChanged;
        var slideChanged;
        var dimensions;

        if (!content || event.isError) {
            return false;
        }

        dimensions = this.resolveNaturalDimensions(content.element);
        if (!dimensions) {
            return false;
        }

        contentChanged = content.width !== dimensions.width
            || content.height !== dimensions.height;
        slide = slide || content.slide;
        slideChanged = !!(slide && (slide.width !== dimensions.width
            || slide.height !== dimensions.height));
        this.applyDimensions(content.data, dimensions);
        if (slide) {
            this.applyDimensions(slide.data, dimensions);
        }
        if (!contentChanged && !slideChanged) {
            return true;
        }

        content.width = dimensions.width;
        content.height = dimensions.height;

        if (!slide) {
            return true;
        }

        slide.width = dimensions.width;
        slide.height = dimensions.height;
        slide.currentResolution = 0;
        if (typeof slide.calculateSize === 'function') {
            slide.calculateSize();
        }
        if (slide.isActive && typeof slide.zoomAndPanToInitial === 'function') {
            slide.zoomAndPanToInitial();
        }
        if (typeof slide.updateContentSize === 'function') {
            slide.updateContentSize(true);
        }
        if (slide.isActive && typeof slide.applyCurrentZoomPan === 'function') {
            slide.applyCurrentZoomPan();
        }
        return true;
    },

    getPreviewSource: function (image) {
        return (image && (image.currentSrc || image.getAttribute('src'))) || '';
    },

    isHiddenNode: function (node) {
        var hidden = node && node.closest ? node.closest('[hidden]') : null;

        if (hidden && (!this.root || this.root.contains(hidden))) {
            return true;
        }
        return !!(node && node.hidden);
    },

    isCroppedThumbnail: function (image, width, height) {
        var style = image ? window.getComputedStyle(image) : null;
        var rect;
        var sourceRatio;
        var thumbnailRatio;

        if (style && style.objectFit === 'cover') {
            return true;
        }
        rect = image ? image.getBoundingClientRect() : null;
        if (!rect || !isFinite(rect.width) || !isFinite(rect.height)
            || rect.width <= 0 || rect.height <= 0) {
            return false;
        }

        sourceRatio = width / height;
        thumbnailRatio = rect.width / rect.height;
        return Math.abs(thumbnailRatio - sourceRatio) / sourceRatio > 0.01;
    },

    getItemData: function (link, options) {
        var image = this.getSourceImage(link);
        var dimensions = this.resolveDimensions(link, image);
        var source = link && (link.href || link.getAttribute('href'));
        var previewSource;
        var skipLayoutMeasurement;
        var itemData;

        if (!image || !dimensions || !source) {
            return null;
        }

        previewSource = this.getPreviewSource(image);
        if (previewSource && image.complete && image.naturalWidth === 0) {
            return null;
        }

        skipLayoutMeasurement = !!(options && options.skipLayoutMeasurement) || this.isHiddenNode(link);
        itemData = {
            src: source,
            width: dimensions.width,
            height: dimensions.height,
            w: dimensions.width,
            h: dimensions.height,
            alt: image.getAttribute('alt') || '',
            element: link,
            thumbCropped: skipLayoutMeasurement
                ? false
                : this.isCroppedThumbnail(image, dimensions.width, dimensions.height)
        };
        if (previewSource) {
            itemData.msrc = previewSource;
        }
        return itemData;
    },

    getDataSource: function (link, precomputedItem) {
        var links = this.getGroupLinks(link);
        var items = [];
        var index = -1;
        var linkIndex;

        for (linkIndex = 0; linkIndex < links.length; linkIndex++) {
            var currentLink = links[linkIndex];
            var itemData = currentLink === link && precomputedItem
                ? precomputedItem
                : this.getItemData(currentLink);
            if (!itemData) {
                continue;
            }
            if (currentLink === link) {
                index = items.length;
            }
            items.push(itemData);
        }

        return index >= 0 ? { items: items, index: index } : null;
    },

    canActivateLink: function (link, event) {
        var target;

        if ((!this.lightbox && !this.hasLazyAssets()) || !link || !VOID_Util.isPrimaryClick(event)
            || link.hasAttribute('download')) {
            return false;
        }

        target = (link.getAttribute('target') || '').toLowerCase();
        if (target === '_blank' || !link.getAttribute('href')) {
            return false;
        }
        if (this.root && !this.root.contains(link)) {
            return false;
        }
        return true;
    },

    canActivate: function (link, event) {
        return this.canActivateLink(link, event) && !!this.getItemData(link);
    },

    getInitialPoint: function (event) {
        if (!event || (!event.clientX && !event.clientY)) {
            return null;
        }
        return { x: event.clientX, y: event.clientY };
    },

    open: function (link, event, precomputedItem) {
        var dataSource = this.getDataSource(link, precomputedItem);
        var opened;

        if (!dataSource || !this.lightbox) {
            return false;
        }

        opened = this.lightbox.loadAndOpen(
            dataSource.index,
            dataSource.items,
            this.getInitialPoint(event)
        );
        if (opened) {
            this.sourceLink = link;
        }
        return opened;
    },

    restoreSourceFocus: function () {
        var sourceLink = this.sourceLink;

        this.sourceLink = null;
        if (this.isDestroying || !sourceLink || !this.root || !this.root.contains(sourceLink)) {
            return;
        }

        VOID_Util.focusWithoutScroll(sourceLink);
    },

    isViewerControlTarget: function (target, viewer) {
        var control;

        if (!target || !viewer || !viewer.contains(target)) {
            return false;
        }

        control = target.closest
            ? target.closest('button, a, input, select, textarea, [contenteditable="true"]')
            : null;
        if (control && control !== viewer && viewer.contains(control)) {
            return true;
        }
        return !!target.isContentEditable;
    },

    handleKeydown: function (event) {
        var originalEvent = event && event.originalEvent;
        var pswp = this.lightbox && this.lightbox.pswp;
        var key = originalEvent && originalEvent.key;

        if (!originalEvent || !pswp
            || (key !== ' ' && key !== 'Spacebar' && key !== 'Enter')
            || originalEvent.ctrlKey || originalEvent.metaKey
            || originalEvent.altKey || originalEvent.shiftKey
            || this.isViewerControlTarget(originalEvent.target, pswp.element)) {
            return false;
        }

        event.preventDefault();
        originalEvent.preventDefault();
        pswp.close();
        return true;
    },

    getOptions: function () {
        return {
            pswpModule: window.PhotoSwipe,
            mainClass: 'void-photoswipe',
            bgOpacity: 1,
            paddingFn: function (viewportSize) {
                return VOID_PhotoSwipe.getPadding(viewportSize);
            },
            returnFocus: false,
            closeTitle: '关闭图片预览',
            zoomTitle: '切换图片缩放',
            arrowPrevTitle: '上一张图片',
            arrowNextTitle: '下一张图片',
            errorMsg: '图片加载失败'
        };
    },

    ensureLightbox: function () {
        var self = this;

        if (this.lightbox) {
            return this.lightbox;
        }
        if (typeof window.PhotoSwipe !== 'function'
            || typeof window.PhotoSwipeLightbox !== 'function') {
            return null;
        }

        this.lightbox = new window.PhotoSwipeLightbox(this.getOptions());
        this.lightbox.on('destroy', function () {
            self.restoreSourceFocus();
        });
        this.lightbox.on('keydown', function (event) {
            self.handleKeydown(event);
        });
        this.lightbox.on('loadComplete', function (event) {
            self.syncLoadedDimensions(event);
        });
        this.lightbox.on('contentAppendImage', function (event) {
            self.syncLoadedDimensions(event);
        });
        this.lightbox.init();
        return this.lightbox;
    },

    init: function (root) {
        var self = this;

        this.destroy();
        this.generation += 1;
        this.openGeneration += 1;
        this.root = root || document.getElementById('pjax-container') || document;
        if (!this.root || !this.root.querySelector('a[data-void-image-zoom]')) {
            return;
        }
        if (!this.ensureLightbox() && !this.hasLazyAssets()) {
            return;
        }

        this.handlers = {
            click: function (event) {
                var link = self.findLink(event.target);
                var itemData;
                var generation;
                var openGeneration;
                var point;

                if (!self.canActivateLink(link, event)) {
                    return;
                }
                itemData = self.getItemData(link);
                if (!itemData) {
                    return;
                }
                if (self.lightbox) {
                    if (self.open(link, event, itemData)) {
                        event.preventDefault();
                    }
                    return;
                }

                event.preventDefault();
                generation = self.generation;
                openGeneration = ++self.openGeneration;
                point = self.getInitialPoint(event);
                Promise.all([
                    VOID_Util.loadStylesheet(VOID_Util.getLazyAsset('photoswipeCss')),
                    VOID_Util.loadScript(VOID_Util.getLazyAsset('photoswipeJs'))
                ]).then(function () {
                    if (generation !== self.generation
                        || openGeneration !== self.openGeneration
                        || !self.root
                        || !self.root.contains(link)) {
                        return;
                    }
                    if (self.ensureLightbox()) {
                        self.open(
                            link,
                            point ? { clientX: point.x, clientY: point.y } : null,
                            itemData
                        );
                    }
                }, function (err) {
                    var fallbackHref = link.href || link.getAttribute('href');
                    console.error('PhotoSwipe failed to load:', err);
                    if (generation === self.generation
                        && openGeneration === self.openGeneration
                        && fallbackHref
                        && window.location
                        && typeof window.location.assign === 'function') {
                        window.location.assign(fallbackHref);
                    }
                });
            }
        };
        this.root.addEventListener('click', this.handlers.click, false);
    },

    destroy: function () {
        this.generation += 1;
        this.openGeneration += 1;
        if (this.root && this.handlers) {
            this.root.removeEventListener('click', this.handlers.click, false);
        }
        if (this.lightbox) {
            this.isDestroying = true;
            this.lightbox.destroy();
            this.isDestroying = false;
        }

        this.root = null;
        this.lightbox = null;
        this.handlers = null;
        this.sourceLink = null;
        this.isDestroying = false;
    },

    __test: {
        getGroupElement: function (link) {
            return VOID_PhotoSwipe.getGroupElement(link);
        },
        getDataSource: function (link) {
            return VOID_PhotoSwipe.getDataSource(link);
        },
        getItemData: function (link) {
            return VOID_PhotoSwipe.getItemData(link);
        },
        syncLoadedDimensions: function (event) {
            return VOID_PhotoSwipe.syncLoadedDimensions(event);
        },
        getPadding: function (viewportSize) {
            return VOID_PhotoSwipe.getPadding(viewportSize);
        },
        handleKeydown: function (event) {
            return VOID_PhotoSwipe.handleKeydown(event);
        },
        getOptions: function () {
            return VOID_PhotoSwipe.getOptions();
        }
    }
};
var VOID_RewardDialog = {
    root: null,
    trigger: null,
    dialog: null,
    imageButton: null,
    isOpen: false,
    restoreFocusOnClose: true,
    handlers: null,

    canActivate: function (event) {
        if (!VOID_Util.isPrimaryClick(event)) {
            return false;
        }
        return !!(this.trigger && !this.trigger.hasAttribute('download') && this.trigger.getAttribute('href'));
    },

    open: function () {
        if (this.isOpen || !this.dialog || !this.trigger) {
            return false;
        }

        try {
            this.dialog.showModal();
        } catch (error) {
            return false;
        }

        this.isOpen = true;
        this.restoreFocusOnClose = true;
        VOID_DialogScrollLock.lock('reward');
        VOID_Util.focusWithoutScroll(this.imageButton);
        return true;
    },

    finishClose: function () {
        if (!this.isOpen) {
            return;
        }

        this.isOpen = false;
        VOID_DialogScrollLock.unlock('reward');
        if (this.restoreFocusOnClose) {
            VOID_Util.focusWithoutScroll(this.trigger);
        }
    },

    close: function (restoreFocus) {
        if (!this.isOpen) {
            return;
        }

        this.restoreFocusOnClose = restoreFocus !== false;
        if (this.dialog && this.dialog.open) {
            try {
                this.dialog.close();
            } catch (error) {
                this.dialog.removeAttribute('open');
            }
        }
        this.finishClose();
    },

    init: function (root) {
        var self = this;

        this.destroy();
        this.root = root || document.getElementById('pjax-container') || document;
        if (!this.root) {
            return;
        }

        this.trigger = this.root.querySelector('[data-void-reward-link]');
        this.dialog = this.root.querySelector('dialog[data-void-reward-dialog]');
        if (!this.trigger || !this.dialog || typeof this.dialog.showModal !== 'function') {
            this.trigger = null;
            this.dialog = null;
            return;
        }

        this.imageButton = this.dialog.querySelector('[data-void-reward-close]');
        if (!this.imageButton) {
            this.trigger = null;
            this.dialog = null;
            return;
        }

        this.handlers = {
            triggerClick: function (event) {
                if (self.canActivate(event) && self.open()) {
                    event.preventDefault();
                }
            },
            imageClick: function () {
                self.close(true);
            },
            dialogClick: function (event) {
                if (event.target === self.dialog
                    || (self.imageButton && !self.imageButton.contains(event.target))) {
                    self.close(true);
                }
            },
            cancel: function (event) {
                event.preventDefault();
                self.close(true);
            },
            close: function () {
                self.finishClose();
            }
        };

        this.trigger.addEventListener('click', this.handlers.triggerClick);
        this.imageButton.addEventListener('click', this.handlers.imageClick);
        this.dialog.addEventListener('click', this.handlers.dialogClick);
        this.dialog.addEventListener('cancel', this.handlers.cancel);
        this.dialog.addEventListener('close', this.handlers.close);
    },

    destroy: function () {
        if (this.isOpen) {
            this.close(false);
        } else {
            VOID_DialogScrollLock.unlock('reward');
        }

        if (this.handlers) {
            if (this.trigger) {
                this.trigger.removeEventListener('click', this.handlers.triggerClick);
            }
            if (this.imageButton) {
                this.imageButton.removeEventListener('click', this.handlers.imageClick);
            }
            if (this.dialog) {
                this.dialog.removeEventListener('click', this.handlers.dialogClick);
                this.dialog.removeEventListener('cancel', this.handlers.cancel);
                this.dialog.removeEventListener('close', this.handlers.close);
            }
        }

        this.root = null;
        this.trigger = null;
        this.dialog = null;
        this.imageButton = null;
        this.handlers = null;
        this.restoreFocusOnClose = true;
    }
};
