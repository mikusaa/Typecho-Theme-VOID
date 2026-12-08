var VOID_PhotoSets = {
    root: null,
    generation: 0,
    imageBindings: [],
    setBindings: [],
    resizeHandler: null,
    resizeRaf: null,
    dragThreshold: 6,

    classifyLayout: function (count) {
        if (count === 2) {
            return 'pair';
        }
        return count >= 3 ? 'strip' : 'single';
    },

    resolveDimensions: function (figure, image) {
        var width = parseFloat(figure.getAttribute('data-void-image-width'));
        var height = parseFloat(figure.getAttribute('data-void-image-height'));

        if (width > 0 && height > 0) {
            return { width: width, height: height, source: 'semantic' };
        }

        if (image && image.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
            return {
                width: parseFloat(image.naturalWidth),
                height: parseFloat(image.naturalHeight),
                source: 'natural'
            };
        }

        return null;
    },

    hydrateFigure: function (figure) {
        var self = this;
        var image = VOID_Content.getFigureImage(figure);
        var dimensions;
        var binding;
        var generation = this.generation;

        if (!image) {
            return;
        }

        dimensions = this.resolveDimensions(figure, image);
        if (dimensions) {
            if (dimensions.source === 'semantic'
                && figure.style.getPropertyValue('--void-image-ratio')
                && image.getAttribute('width')
                && image.getAttribute('height')) {
                return;
            }
            VOID_Content.applyFigureSize(figure, dimensions.width, dimensions.height);
            return;
        }

        binding = {
            image: image,
            onLoad: function () {
                var naturalDimensions;

                if (generation !== self.generation || !self.root) {
                    return;
                }
                if (!self.root.contains(figure)) {
                    return;
                }

                naturalDimensions = self.resolveDimensions(figure, image);
                if (naturalDimensions) {
                    VOID_Content.applyFigureSize(figure, naturalDimensions.width, naturalDimensions.height);
                    image.removeEventListener('load', binding.onLoad);
                }
            }
        };

        image.addEventListener('load', binding.onLoad);
        this.imageBindings.push(binding);
    },

    closestImageItem: function (target, set) {
        var item = target && target.closest ? target.closest('[data-void-image-item]') : null;
        return item && item !== set && set.contains(item) ? item : null;
    },

    closestImageLink: function (target, set) {
        var link = target && target.closest ? target.closest('[data-void-image-zoom]') : null;
        return link && link !== set && set.contains(link) ? link : null;
    },

    ensureItemVisible: function (set, item) {
        var setRect = set.getBoundingClientRect();
        var itemRect = item.getBoundingClientRect();
        var nextLeft = null;
        var behavior = VOID_Util.prefersReducedMotion() ? 'auto' : 'smooth';

        if (itemRect.left < setRect.left) {
            nextLeft = Math.max(0, set.scrollLeft - (setRect.left - itemRect.left) - 20);
        } else if (itemRect.right > setRect.right) {
            nextLeft = Math.max(0, set.scrollLeft + itemRect.right - setRect.right + 20);
        }

        if (null === nextLeft) {
            return;
        }

        if (typeof set.scrollTo === 'function') {
            try {
                set.scrollTo({ left: nextLeft, behavior: behavior });
                return;
            } catch (error) {
                // Older engines only accept numeric scroll coordinates.
            }
        }
        set.scrollLeft = nextLeft;
    },

    getScrollPadding: function (set) {
        var style = window.getComputedStyle(set);
        var padding = style ? parseFloat(style.paddingLeft) : NaN;

        return padding >= 0 && isFinite(padding) ? padding : 20;
    },

    createStripControls: function (set) {
        var parent = set && set.parentNode;
        var frame;
        var controls;
        var previousButton;
        var nextButton;
        var createButton = function (className, attribute, label, iconClass) {
            var button = document.createElement('button');
            var icon = document.createElement('i');

            button.className = 'void-photo-strip-control ' + className;
            button.setAttribute('type', 'button');
            button.setAttribute(attribute, '');
            button.setAttribute('aria-label', label);
            icon.className = iconClass;
            icon.setAttribute('aria-hidden', 'true');
            button.appendChild(icon);
            return button;
        };

        if (!parent) {
            return null;
        }

        frame = document.createElement('div');
        frame.className = 'void-photo-strip-frame';
        frame.setAttribute('data-void-photo-strip-frame', '');
        controls = document.createElement('div');
        controls.className = 'void-photo-strip-controls';
        previousButton = createButton(
            'void-photo-strip-control--prev',
            'data-void-photo-prev',
            '滚动到上一张图片',
            'voidicon-left'
        );
        nextButton = createButton(
            'void-photo-strip-control--next',
            'data-void-photo-next',
            '滚动到下一张图片',
            'voidicon-right'
        );

        parent.insertBefore(frame, set);
        frame.appendChild(controls);
        controls.appendChild(previousButton);
        controls.appendChild(nextButton);
        frame.appendChild(set);

        return {
            controls: controls,
            frame: frame,
            nextButton: nextButton,
            previousButton: previousButton
        };
    },

    updateStripControls: function (records) {
        var list = Array.isArray(records) ? records : (records ? [records] : []);
        var updates = [];
        var index;
        var record;
        var set;
        var maxScroll;
        var scrollLeft;
        var hasOverflow;
        var hidePrev;
        var hideNext;
        var stateKey;

        for (index = 0; index < list.length; index++) {
            record = list[index];
            set = record && record.set;
            if (!set || !record.previousButton || !record.nextButton) {
                continue;
            }
            maxScroll = Math.max(0, (parseFloat(set.scrollWidth) || 0) - (parseFloat(set.clientWidth) || 0));
            scrollLeft = Math.max(0, parseFloat(set.scrollLeft) || 0);
            hasOverflow = maxScroll > 1;
            hidePrev = !hasOverflow || scrollLeft <= 1;
            hideNext = !hasOverflow || scrollLeft >= maxScroll - 1;
            stateKey = (hasOverflow ? 4 : 0) | (hidePrev ? 2 : 0) | (hideNext ? 1 : 0);
            if (record.lastStateKey !== stateKey) {
                updates.push({
                    record: record,
                    hasOverflow: hasOverflow,
                    hidePrev: hidePrev,
                    hideNext: hideNext,
                    stateKey: stateKey
                });
            }
        }

        for (index = 0; index < updates.length; index++) {
            record = updates[index].record;
            record.lastStateKey = updates[index].stateKey;
            record.previousButton.hidden = updates[index].hidePrev;
            record.previousButton.disabled = updates[index].hidePrev;
            record.nextButton.hidden = updates[index].hideNext;
            record.nextButton.disabled = updates[index].hideNext;
            record.frame.classList[updates[index].hasOverflow ? 'add' : 'remove']('is-overflowing');
        }
    },

    scheduleStripUpdate: function (record) {
        var self = this;
        var generation = this.generation;

        if (!record || record.updateRaf !== null) {
            return;
        }
        record.updateRaf = window.requestAnimationFrame(function () {
            record.updateRaf = null;
            if (generation === self.generation) {
                self.updateStripControls(record);
            }
        });
    },

    bindResizeHandler: function () {
        var self = this;
        var generation = this.generation;

        if (this.resizeHandler || !this.setBindings.length) {
            return;
        }
        this.resizeHandler = function () {
            if (generation !== self.generation || self.resizeRaf !== null) {
                return;
            }
            self.resizeRaf = window.requestAnimationFrame(function () {
                self.resizeRaf = null;
                if (generation === self.generation) {
                    self.updateStripControls(self.setBindings);
                }
            });
        };
        window.addEventListener('resize', this.resizeHandler);
    },

    scrollToPhoto: function (record, direction) {
        var set = record && record.set;
        var figures;
        var setRect;
        var current;
        var padding;
        var anchor = -1;
        var targetIndex;
        var target;
        var targetRect;
        var targetStart;
        var maxScroll;
        var index;
        var itemRect;
        var itemStart;
        var behavior;

        if (!set || !direction) {
            return;
        }

        current = Math.max(0, parseFloat(set.scrollLeft) || 0);
        maxScroll = Math.max(0, (parseFloat(set.scrollWidth) || 0) - (parseFloat(set.clientWidth) || 0));
        figures = set.querySelectorAll('figure[data-void-image-item]');
        target = current + (direction > 0 ? Math.max(1, (parseFloat(set.clientWidth) || 320) * 0.85) : -Math.max(1, (parseFloat(set.clientWidth) || 320) * 0.85));

        if (figures.length) {
            setRect = set.getBoundingClientRect();
            padding = this.getScrollPadding(set);
            for (index = 0; index < figures.length; index++) {
                itemRect = figures[index].getBoundingClientRect();
                itemStart = itemRect.left - setRect.left + current;
                if (itemStart <= current + padding + 4) {
                    anchor = index;
                } else {
                    break;
                }
            }
            if (anchor < 0) {
                anchor = 0;
            }
            targetIndex = direction > 0
                ? Math.min(figures.length - 1, anchor + 1)
                : Math.max(0, anchor - 1);
            if (targetIndex !== anchor) {
                targetRect = figures[targetIndex].getBoundingClientRect();
                targetStart = targetRect.left - setRect.left + current;
                target = targetStart - padding;
            }
        }

        target = Math.max(0, Math.min(maxScroll, target));
        if (Math.abs(target - current) <= 0.5) {
            this.updateStripControls(record);
            return;
        }

        behavior = VOID_Util.prefersReducedMotion() ? 'auto' : 'smooth';
        if (typeof set.scrollTo === 'function') {
            try {
                set.scrollTo({ left: target, behavior: behavior });
            } catch (error) {
                set.scrollLeft = target;
            }
        } else {
            set.scrollLeft = target;
        }
        this.updateStripControls(record);
    },

    enhanceSet: function (set) {
        var self = this;
        var record;
        var controls;

        if (set.getAttribute('data-void-photo-layout') !== 'strip') {
            return;
        }

        controls = this.createStripControls(set);

        record = {
            set: set,
            frame: controls ? controls.frame : null,
            controls: controls ? controls.controls : null,
            previousButton: controls ? controls.previousButton : null,
            nextButton: controls ? controls.nextButton : null,
            active: false,
            dragging: false,
            captured: false,
            pointerId: null,
            startX: 0,
            startScrollLeft: 0,
            suppressClickUntil: 0,
            updateRaf: null,
            lastStateKey: -1
        };

        record.resetPointer = function (releaseCapture) {
            var pointerId = record.pointerId;
            var shouldRelease = releaseCapture && record.captured
                && typeof set.releasePointerCapture === 'function' && pointerId !== null;

            record.active = false;
            record.dragging = false;
            record.captured = false;
            record.pointerId = null;
            set.classList.remove('is-dragging');

            if (shouldRelease) {
                try {
                    set.releasePointerCapture(pointerId);
                } catch (error) {
                    // Pointer capture may already have been released by the browser.
                }
            }
        };

        record.onPointerDown = function (event) {
            if ((event.pointerType && event.pointerType !== 'mouse') || event.button !== 0) {
                return;
            }

            if (record.active) {
                record.resetPointer(true);
            }

            record.active = true;
            record.dragging = false;
            record.captured = false;
            record.pointerId = event.pointerId;
            record.startX = event.clientX;
            record.startScrollLeft = set.scrollLeft;
        };

        record.onPointerMove = function (event) {
            var delta;

            if (!record.active || (record.pointerId !== null && event.pointerId !== record.pointerId)) {
                return;
            }

            delta = event.clientX - record.startX;
            if (!record.dragging && Math.abs(delta) <= self.dragThreshold) {
                return;
            }

            if (!record.dragging) {
                record.dragging = true;
                set.classList.add('is-dragging');

                if (typeof set.setPointerCapture === 'function' && event.pointerId !== undefined) {
                    try {
                        set.setPointerCapture(event.pointerId);
                        record.captured = true;
                    } catch (error) {
                        record.captured = false;
                    }
                }
            }
            set.scrollLeft = record.startScrollLeft - delta;
            event.preventDefault();
        };

        record.onPointerUp = function (event) {
            var wasDragging;

            if (!record.active || (record.pointerId !== null && event.pointerId !== record.pointerId)) {
                return;
            }

            wasDragging = record.dragging;
            record.resetPointer(true);

            if (wasDragging) {
                record.suppressClickUntil = Date.now() + 400;
            }
        };

        record.onPointerCancel = function (event) {
            if (!record.active || (record.pointerId !== null && event.pointerId !== record.pointerId)) {
                return;
            }

            record.suppressClickUntil = 0;
            record.resetPointer(true);
        };

        record.onPointerLeave = function (event) {
            if (!record.active || record.captured
                || (record.pointerId !== null && event.pointerId !== record.pointerId)) {
                return;
            }

            record.suppressClickUntil = 0;
            record.resetPointer(false);
        };

        record.onLostPointerCapture = function (event) {
            if (!record.active || (record.pointerId !== null && event.pointerId !== record.pointerId)) {
                return;
            }

            record.suppressClickUntil = 0;
            record.resetPointer(false);
        };

        record.onClick = function (event) {
            if (Date.now() > record.suppressClickUntil || !self.closestImageLink(event.target, set)) {
                return;
            }

            record.suppressClickUntil = 0;
            event.preventDefault();
            event.stopImmediatePropagation();
        };

        record.onFocusIn = function (event) {
            var item = self.closestImageItem(event.target, set);
            if (item) {
                self.ensureItemVisible(set, item);
            }
        };

        record.onDragStart = function (event) {
            event.preventDefault();
        };

        record.onLayoutChange = function () {
            self.scheduleStripUpdate(record);
        };

        record.onPreviousClick = function (event) {
            event.preventDefault();
            self.scrollToPhoto(record, -1);
        };

        record.onNextClick = function (event) {
            event.preventDefault();
            self.scrollToPhoto(record, 1);
        };

        set.addEventListener('pointerdown', record.onPointerDown);
        set.addEventListener('pointermove', record.onPointerMove);
        set.addEventListener('pointerup', record.onPointerUp);
        set.addEventListener('pointercancel', record.onPointerCancel);
        set.addEventListener('pointerleave', record.onPointerLeave);
        set.addEventListener('lostpointercapture', record.onLostPointerCapture);
        set.addEventListener('click', record.onClick, true);
        set.addEventListener('focusin', record.onFocusIn);
        set.addEventListener('dragstart', record.onDragStart);
        set.addEventListener('scroll', record.onLayoutChange, { passive: true });
        set.addEventListener('load', record.onLayoutChange, true);
        if (record.previousButton) {
            record.previousButton.addEventListener('click', record.onPreviousClick);
            record.nextButton.addEventListener('click', record.onNextClick);
        }
        this.setBindings.push(record);
    },

    init: function (root) {
        var figures;
        var sets;
        var index;

        this.destroy();
        this.generation++;
        this.root = root || document.getElementById('pjax-container') || document;
        if (!this.root) {
            return;
        }

        figures = this.root.querySelectorAll('figure[data-void-image-item]');
        for (index = 0; index < figures.length; index++) {
            this.hydrateFigure(figures[index]);
        }

        sets = this.root.querySelectorAll('[data-void-photo-set]');
        for (index = 0; index < sets.length; index++) {
            this.enhanceSet(sets[index]);
        }
        this.updateStripControls(this.setBindings);
        this.bindResizeHandler();
    },

    destroy: function () {
        var index;
        var record;

        this.generation++;

        if (this.resizeHandler) {
            window.removeEventListener('resize', this.resizeHandler);
        }
        if (this.resizeRaf !== null) {
            window.cancelAnimationFrame(this.resizeRaf);
        }
        this.resizeHandler = null;
        this.resizeRaf = null;

        for (index = 0; index < this.imageBindings.length; index++) {
            record = this.imageBindings[index];
            record.image.removeEventListener('load', record.onLoad);
        }

        for (index = 0; index < this.setBindings.length; index++) {
            record = this.setBindings[index];
            if (record.updateRaf !== null) {
                window.cancelAnimationFrame(record.updateRaf);
                record.updateRaf = null;
            }
            record.resetPointer(true);
            record.set.removeEventListener('pointerdown', record.onPointerDown);
            record.set.removeEventListener('pointermove', record.onPointerMove);
            record.set.removeEventListener('pointerup', record.onPointerUp);
            record.set.removeEventListener('pointercancel', record.onPointerCancel);
            record.set.removeEventListener('pointerleave', record.onPointerLeave);
            record.set.removeEventListener('lostpointercapture', record.onLostPointerCapture);
            record.set.removeEventListener('click', record.onClick, true);
            record.set.removeEventListener('focusin', record.onFocusIn);
            record.set.removeEventListener('dragstart', record.onDragStart);
            record.set.removeEventListener('scroll', record.onLayoutChange, { passive: true });
            record.set.removeEventListener('load', record.onLayoutChange, true);
            if (record.previousButton) {
                record.previousButton.removeEventListener('click', record.onPreviousClick);
                record.nextButton.removeEventListener('click', record.onNextClick);
            }
            if (record.frame && record.frame.parentNode) {
                record.frame.parentNode.insertBefore(record.set, record.frame);
                record.frame.parentNode.removeChild(record.frame);
            }
        }

        this.imageBindings = [];
        this.setBindings = [];
        this.root = null;
    },

    __test: {
        classifyLayout: function (count) {
            return VOID_PhotoSets.classifyLayout(count);
        },
        shouldStartDrag: function (startX, currentX) {
            return Math.abs(currentX - startX) > VOID_PhotoSets.dragThreshold;
        }
    }
};
