var VOID_PhotoSets = {
    root: null,
    generation: 0,
    imageBindings: [],
    setBindings: [],
    setByFigure: null,
    resizeObserver: null,
    resizeHandler: null,
    layoutRaf: null,
    rafUsesTimeout: false,
    pendingRelayoutAll: false,
    pendingSets: [],
    tallPortraitRatioThreshold: 0.65,
    defaultRatio: 4 / 3,

    hasCaption: function (figures) {
        var index;
        var caption;
        var text;

        if (!figures || !figures.length) {
            return false;
        }

        for (index = 0; index < figures.length; index++) {
            caption = figures[index].querySelector('figcaption');
            if (!caption) {
                continue;
            }
            text = (caption.textContent || '').trim();
            if (text !== '' || caption.querySelector('img')) {
                return true;
            }
        }

        return false;
    },

    classifyLayout: function (count, options) {
        var opts = options || {};

        if (!(count > 1)) {
            return 'single';
        }
        if (opts.hasCaptions || opts.hasTallPortrait) {
            return 'rows';
        }
        return 'grid';
    },

    classifyGridVariant: function (ratios) {
        var count = ratios ? ratios.length : 0;
        var r0;
        var r1;
        var r2;
        var index;
        var allPortrait;

        if (count === 2) {
            r0 = ratios[0];
            r1 = ratios[1];
            if (r0 < 0.95 && r1 < 0.95) {
                return '2-portrait';
            }
            if (r0 >= 1.45 && r1 >= 1.45) {
                return '2-wide';
            }
            return '2';
        }

        if (count === 3) {
            r0 = ratios[0];
            r1 = ratios[1];
            r2 = ratios[2];
            if (r0 < 0.95 && r1 < 0.95 && r2 < 0.95) {
                return '3-cols';
            }
            if (r0 < 0.95 && r1 >= 0.95 && r2 >= 0.95) {
                return '3-left';
            }
            if (r2 < 0.95 && r0 >= 0.95 && r1 >= 0.95) {
                return '3-right';
            }
            if (r0 >= 1.1 || (r0 >= 0.95 && r1 < 0.95 && r2 < 0.95)) {
                return '3-top';
            }
            return '3-left';
        }

        if (count === 4) {
            allPortrait = true;
            for (index = 0; index < count; index++) {
                if (ratios[index] >= 0.95) {
                    allPortrait = false;
                    break;
                }
            }
            return allPortrait ? '4-portrait' : '4';
        }

        return 'multi';
    },

    getGridRowPartition: function (count, isMobile) {
        var rows;
        var remaining;
        var take;

        if (count === 5) {
            return [2, 3];
        }
        if (count === 6) {
            return isMobile ? [2, 2, 2] : [3, 3];
        }
        if (count === 7) {
            return isMobile ? [2, 3, 2] : [3, 4];
        }
        if (count === 8) {
            return isMobile ? [2, 3, 3] : [4, 4];
        }
        if (count === 9) {
            return [3, 3, 3];
        }

        rows = [];
        remaining = count;
        while (remaining > 0) {
            if (remaining === 4) {
                rows.push(2, 2);
                break;
            }
            take = Math.min(3, remaining);
            rows.push(take);
            remaining -= take;
        }
        return rows;
    },

    isMobileViewport: function (containerWidth, viewportWidth) {
        var width = parseFloat(containerWidth);
        var vpWidth = parseFloat(viewportWidth);

        if (vpWidth > 0 && isFinite(vpWidth) && vpWidth <= 600) {
            return true;
        }
        return width > 0 && isFinite(width) && width <= 560;
    },

    getRowsOptions: function (containerWidth, viewportWidth) {
        var width = parseFloat(containerWidth);

        if (this.isMobileViewport(width, viewportWidth)) {
            return {
                gap: 4,
                targetH: 235,
                maxRowH: 340,
                maxSingleH: 420,
                minItemW: 104,
                minItemRatio: 0.78,
                maxPerRow: 3
            };
        }
        if (width > 0 && width <= 760) {
            return {
                gap: 6,
                targetH: 320,
                maxRowH: 440,
                maxSingleH: 520,
                minItemW: 132,
                maxPerRow: 4
            };
        }
        if (width > 960) {
            return {
                gap: 6,
                targetH: 370,
                maxRowH: 480,
                maxSingleH: 580,
                minItemW: 150,
                maxPerRow: 5
            };
        }
        return {
            gap: 6,
            targetH: 350,
            maxRowH: 460,
            maxSingleH: 540,
            minItemW: 138,
            maxPerRow: 5
        };
    },

    computeJustifiedRows: function (ratios, containerWidth, options) {
        var n = ratios ? ratios.length : 0;
        var width = parseFloat(containerWidth);
        var opts = options || {};
        var gap = parseFloat(opts.gap);
        var targetH = parseFloat(opts.targetH);
        var maxRowH = parseFloat(opts.maxRowH);
        var maxSingleH = parseFloat(opts.maxSingleH);
        var minItemW = parseFloat(opts.minItemW);
        var minItemRatio = parseFloat(opts.minItemRatio);
        var maxPerRow = parseInt(opts.maxPerRow, 10);
        var singleItemMinRatio = parseFloat(opts.singleItemMinRatio);
        var normalized = [];
        var dp;
        var parent;
        var index;
        var end;
        var sumR;
        var count;
        var availW;
        var rawH;
        var isForcedSolo;
        var rowCap;
        var clampedH;
        var narrowest;
        var k;
        var cost;
        var fillRatio;
        var relDiff;
        var ranges;
        var current;
        var rows;
        var start;
        var sliceEnd;
        var rSlice;
        var isCapped;
        var finalH;
        var widths;
        var used;
        var itemW;

        if (!n || !(width > 0 && isFinite(width))) {
            return [];
        }
        if (!(gap >= 0 && isFinite(gap))) {
            gap = 6;
        }
        if (!(targetH > 0 && isFinite(targetH))) {
            targetH = 350;
        }
        if (!(maxRowH > 0 && isFinite(maxRowH))) {
            maxRowH = 460;
        }
        if (!(maxSingleH > 0 && isFinite(maxSingleH))) {
            maxSingleH = 540;
        }
        if (!(minItemW >= 0 && isFinite(minItemW))) {
            minItemW = 138;
        }
        if (!(minItemRatio > 0 && isFinite(minItemRatio))) {
            minItemRatio = 0.72;
        }
        if (!(maxPerRow > 0 && isFinite(maxPerRow))) {
            maxPerRow = 5;
        }
        if (!(singleItemMinRatio > 0 && isFinite(singleItemMinRatio))) {
            singleItemMinRatio = 0;
        }

        for (index = 0; index < n; index++) {
            var r = parseFloat(ratios[index]);
            normalized.push(r > 0 && isFinite(r) ? r : this.defaultRatio);
        }

        if (n === 1) {
            isForcedSolo = singleItemMinRatio > 0 && normalized[0] >= singleItemMinRatio;
            finalH = isForcedSolo
                ? width / normalized[0]
                : Math.min(maxSingleH, width / normalized[0]);
            itemW = isForcedSolo ? width : Math.min(width, finalH * normalized[0]);
            return [{
                start: 0,
                end: 1,
                count: 1,
                widths: [itemW],
                height: itemW / normalized[0],
                centered: !isForcedSolo && itemW < width - 2
            }];
        }

        dp = new Array(n + 1);
        parent = new Array(n + 1);
        for (index = 0; index <= n; index++) {
            dp[index] = Infinity;
            parent[index] = -1;
        }
        dp[0] = 0;

        for (index = 0; index < n; index++) {
            if (!isFinite(dp[index])) {
                continue;
            }
            sumR = 0;
            for (end = index + 1; end <= Math.min(n, index + maxPerRow); end++) {
                count = end - index;
                if (count > 1 && singleItemMinRatio > 0
                    && (normalized[index] >= singleItemMinRatio
                        || normalized[end - 1] >= singleItemMinRatio)) {
                    break;
                }
                sumR += normalized[end - 1];
                availW = Math.max(1, width - gap * (count - 1));
                rawH = availW / sumR;
                isForcedSolo = count === 1 && singleItemMinRatio > 0
                    && normalized[index] >= singleItemMinRatio;
                rowCap = count === 1 ? maxSingleH : maxRowH;
                clampedH = isForcedSolo ? rawH : Math.min(rawH, rowCap);

                narrowest = Infinity;
                for (k = index; k < end; k++) {
                    narrowest = Math.min(narrowest, normalized[k] * clampedH);
                }

                if (count > 1 && minItemW > 0 && narrowest < minItemW * minItemRatio) {
                    continue;
                }

                cost = 0;
                if (!isForcedSolo && rawH > rowCap) {
                    fillRatio = (sumR * rowCap + gap * (count - 1)) / width;
                    cost += Math.pow(Math.max(0, 1 - fillRatio), 2) * 3.5;
                    // Prefer keeping any incomplete centered row at the end rather than above a full row.
                    cost += (n - end) * 0.02;
                } else {
                    relDiff = Math.log(rawH / targetH);
                    cost += relDiff * relDiff * 4.0;
                }

                if (count === 1 && n > 1 && !isForcedSolo && rawH > targetH) {
                    cost += normalized[index] < 1.15 ? 7.5 : 2.5;
                }
                if (minItemW > 0 && narrowest < minItemW) {
                    cost += Math.pow((minItemW - narrowest) / minItemW, 2) * 4.0;
                }

                if (dp[index] + cost <= dp[end] + 1e-9) {
                    dp[end] = dp[index] + cost;
                    parent[end] = index;
                }
            }
        }

        if (parent[n] === -1) {
            availW = Math.max(1, width - gap * (n - 1));
            sumR = 0;
            for (index = 0; index < n; index++) {
                sumR += normalized[index];
            }
            rawH = availW / sumR;
            isCapped = rawH > maxRowH;
            finalH = isCapped ? maxRowH : rawH;
            widths = [];
            for (index = 0; index < n; index++) {
                widths.push(normalized[index] * finalH);
            }
            return [{
                start: 0,
                end: n,
                count: n,
                widths: widths,
                height: finalH,
                centered: isCapped
            }];
        }

        ranges = [];
        for (current = n; current > 0; current = parent[current]) {
            ranges.push([parent[current], current]);
        }
        ranges.reverse();

        rows = [];
        for (index = 0; index < ranges.length; index++) {
            start = ranges[index][0];
            sliceEnd = ranges[index][1];
            rSlice = normalized.slice(start, sliceEnd);
            count = rSlice.length;
            availW = Math.max(1, width - gap * (count - 1));
            sumR = 0;
            for (k = 0; k < count; k++) {
                sumR += rSlice[k];
            }
            rawH = availW / sumR;
            isForcedSolo = count === 1 && singleItemMinRatio > 0 && rSlice[0] >= singleItemMinRatio;
            rowCap = count === 1 ? maxSingleH : maxRowH;
            isCapped = !isForcedSolo && rawH > rowCap;
            finalH = isCapped ? rowCap : rawH;
            widths = [];
            used = 0;
            for (k = 0; k < count; k++) {
                itemW = rSlice[k] * finalH;
                if (!isCapped && k === count - 1) {
                    itemW = Math.max(1, availW - used);
                }
                widths.push(itemW);
                used += itemW;
            }
            rows.push({
                start: start,
                end: sliceEnd,
                count: count,
                widths: widths,
                height: finalH,
                centered: isCapped
            });
        }

        return rows;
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

    getFigureRatio: function (figure) {
        var image = VOID_Content.getFigureImage(figure);
        var dimensions = this.resolveDimensions(figure, image);

        if (dimensions && dimensions.width > 0 && dimensions.height > 0) {
            return {
                ratio: dimensions.width / dimensions.height,
                known: true
            };
        }

        return {
            ratio: this.defaultRatio,
            known: false
        };
    },

    findSetRecordForFigure: function (figure) {
        var setElement;
        var index;

        if (!figure) {
            return null;
        }
        if (this.setByFigure && typeof this.setByFigure.get === 'function') {
            return this.setByFigure.get(figure) || null;
        }
        setElement = figure.closest ? figure.closest('[data-void-photo-set]') : null;
        if (!setElement) {
            return null;
        }
        for (index = 0; index < this.setBindings.length; index++) {
            if (this.setBindings[index].set === setElement) {
                return this.setBindings[index];
            }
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
                var setRecord;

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
                    setRecord = self.findSetRecordForFigure(figure);
                    if (setRecord) {
                        self.scheduleLayout(setRecord);
                    }
                }
            }
        };

        image.addEventListener('load', binding.onLoad);
        this.imageBindings.push(binding);
    },

    stripEmptyWhitespaceTextNodes: function (container) {
        var child = container.firstChild;
        var next;

        while (child) {
            next = child.nextSibling;
            if (child.nodeType === 3 && !String(child.nodeValue || '').trim()) {
                container.removeChild(child);
            }
            child = next;
        }
    },

    unwrapSetWrappers: function (record) {
        var set = record.set;
        var wrappers = record.wrappers;
        var index;
        var wrapper;

        if (!wrappers || !wrappers.length) {
            return;
        }

        for (index = 0; index < wrappers.length; index++) {
            wrapper = wrappers[index];
            if (wrapper.parentNode !== set) {
                continue;
            }
            while (wrapper.firstChild) {
                set.insertBefore(wrapper.firstChild, wrapper);
            }
            set.removeChild(wrapper);
        }

        record.wrappers = [];
    },

    clearItemSizing: function (figures) {
        var index;

        for (index = 0; index < figures.length; index++) {
            if (figures[index].style && typeof figures[index].style.removeProperty === 'function') {
                figures[index].style.removeProperty('--void-photo-item-width');
            }
        }
    },

    createContainerNode: function () {
        if (typeof document.createDocumentFragment === 'function') {
            return document.createDocumentFragment();
        }
        return null;
    },

    getViewportWidth: function () {
        return window.innerWidth
            || (document.documentElement && document.documentElement.clientWidth)
            || 0;
    },

    getSetWidth: function (set) {
        var width;
        var rect;

        if (!set) {
            return 0;
        }
        if (typeof set.clientWidth === 'number' && isFinite(set.clientWidth)) {
            return Math.max(0, set.clientWidth);
        }
        width = parseFloat(set.clientWidth);
        if (width >= 0 && isFinite(width)) {
            return width;
        }
        if (typeof set.getBoundingClientRect === 'function') {
            rect = set.getBoundingClientRect();
            if (rect && rect.width > 0 && isFinite(rect.width)) {
                return rect.width;
            }
        }
        return 0;
    },

    applyRowsDom: function (record, rows, gap) {
        var set = record.set;
        var figures = record.figures;
        var rowBreaks = [];
        var breakKey;
        var index;
        var itemIndex;
        var row;
        var rowEl;
        var figure;
        var activeElement;
        var restoreFocus;
        var fragment;
        var newWrappers;
        var cursor = 0;

        set.setAttribute('data-void-photo-layout', 'rows');
        set.removeAttribute('data-void-photo-grid');
        set.style.setProperty('--void-photo-gap', gap + 'px');

        for (index = 0; index < rows.length; index++) {
            row = rows[index];
            rowBreaks.push(row.count + (row.centered ? 'c' : 'j'));
        }
        breakKey = rowBreaks.join('|');

        if (record.mode === 'rows'
            && record.rowBreaks === breakKey
            && record.wrappers.length === rows.length) {
            for (index = 0; index < rows.length; index++) {
                row = rows[index];
                rowEl = record.wrappers[index];
                rowEl.className = 'void-photo-row' + (row.centered ? ' is-centered' : '');
                for (itemIndex = 0; itemIndex < row.widths.length; itemIndex++) {
                    figure = figures[cursor++];
                    if (row.centered) {
                        figure.style.setProperty('--void-photo-item-width', row.widths[itemIndex].toFixed(2) + 'px');
                    } else {
                        figure.style.removeProperty('--void-photo-item-width');
                    }
                }
            }
            return;
        }

        activeElement = document.activeElement;
        restoreFocus = activeElement && set.contains(activeElement);

        this.unwrapSetWrappers(record);
        this.stripEmptyWhitespaceTextNodes(set);

        fragment = this.createContainerNode();
        newWrappers = [];
        for (index = 0; index < rows.length; index++) {
            row = rows[index];
            rowEl = document.createElement('div');
            rowEl.className = 'void-photo-row' + (row.centered ? ' is-centered' : '');
            for (itemIndex = 0; itemIndex < row.widths.length; itemIndex++) {
                figure = figures[cursor++];
                if (row.centered) {
                    figure.style.setProperty('--void-photo-item-width', row.widths[itemIndex].toFixed(2) + 'px');
                } else {
                    figure.style.removeProperty('--void-photo-item-width');
                }
                rowEl.appendChild(figure);
            }
            newWrappers.push(rowEl);
            if (fragment) {
                fragment.appendChild(rowEl);
            } else {
                set.appendChild(rowEl);
            }
        }
        if (fragment) {
            set.appendChild(fragment);
        }

        record.mode = 'rows';
        record.rowBreaks = breakKey;
        record.wrappers = newWrappers;

        if (restoreFocus && document.activeElement !== activeElement) {
            VOID_Util.focusWithoutScroll(activeElement);
        }
    },

    applyGridDom: function (record, ratios, isMobile) {
        var set = record.set;
        var figures = record.figures;
        var count = figures.length;
        var variant;
        var partition;
        var partKey;
        var activeElement;
        var restoreFocus;
        var fragment;
        var newWrappers;
        var index;
        var colIndex;
        var cols;
        var rowEl;
        var cursor = 0;

        set.setAttribute('data-void-photo-layout', 'grid');
        set.style.removeProperty('--void-photo-gap');
        this.clearItemSizing(figures);

        if (count <= 4) {
            variant = this.classifyGridVariant(ratios);
            set.setAttribute('data-void-photo-grid', variant);
            if (record.wrappers.length) {
                activeElement = document.activeElement;
                restoreFocus = activeElement && set.contains(activeElement);
                this.unwrapSetWrappers(record);
                this.stripEmptyWhitespaceTextNodes(set);
                if (restoreFocus && document.activeElement !== activeElement) {
                    VOID_Util.focusWithoutScroll(activeElement);
                }
            }
            record.mode = 'grid';
            record.rowBreaks = variant;
            return;
        }

        partition = this.getGridRowPartition(count, isMobile);
        partKey = 'multi:' + partition.join(',');
        set.setAttribute('data-void-photo-grid', 'multi');

        if (record.mode === 'grid'
            && record.rowBreaks === partKey
            && record.wrappers.length === partition.length) {
            return;
        }

        activeElement = document.activeElement;
        restoreFocus = activeElement && set.contains(activeElement);

        this.unwrapSetWrappers(record);
        this.stripEmptyWhitespaceTextNodes(set);

        fragment = this.createContainerNode();
        newWrappers = [];
        for (index = 0; index < partition.length; index++) {
            cols = partition[index];
            rowEl = document.createElement('div');
            rowEl.className = 'void-photo-grid-row';
            rowEl.setAttribute('data-void-grid-cols', String(cols));
            for (colIndex = 0; colIndex < cols; colIndex++) {
                rowEl.appendChild(figures[cursor++]);
            }
            newWrappers.push(rowEl);
            if (fragment) {
                fragment.appendChild(rowEl);
            } else {
                set.appendChild(rowEl);
            }
        }
        if (fragment) {
            set.appendChild(fragment);
        }

        record.mode = 'grid';
        record.rowBreaks = partKey;
        record.wrappers = newWrappers;

        if (restoreFocus && document.activeElement !== activeElement) {
            VOID_Util.focusWithoutScroll(activeElement);
        }
    },

    layoutSet: function (record, containerWidth, viewportWidth) {
        var set = record.set;
        var figures = record.figures;
        var count = figures.length;
        var ratios = [];
        var hasTallPortrait = false;
        var hasCaptions;
        var mode;
        var index;
        var ratioInfo;
        var options;
        var rows;
        var isMobile;
        var activeElement;
        var restoreFocus;

        if (count <= 1) {
            if (record.wrappers.length) {
                activeElement = document.activeElement;
                restoreFocus = activeElement && set.contains(activeElement);
                this.unwrapSetWrappers(record);
                if (restoreFocus && document.activeElement !== activeElement) {
                    VOID_Util.focusWithoutScroll(activeElement);
                }
            }
            this.clearItemSizing(figures);
            set.style.removeProperty('--void-photo-gap');
            set.removeAttribute('data-void-photo-grid');
            set.setAttribute('data-void-photo-layout', 'single');
            record.mode = 'single';
            record.rowBreaks = 'single';
            return;
        }

        for (index = 0; index < count; index++) {
            ratioInfo = this.getFigureRatio(figures[index]);
            ratios.push(ratioInfo.ratio);
            if (ratioInfo.known && ratioInfo.ratio < this.tallPortraitRatioThreshold) {
                hasTallPortrait = true;
            }
        }

        hasCaptions = this.hasCaption(figures);
        mode = this.classifyLayout(count, {
            hasCaptions: hasCaptions,
            hasTallPortrait: hasTallPortrait
        });

        if (mode === 'rows') {
            if (!(containerWidth > 0)) {
                if (record.wrappers.length) {
                    activeElement = document.activeElement;
                    restoreFocus = activeElement && set.contains(activeElement);
                    this.unwrapSetWrappers(record);
                    if (restoreFocus && document.activeElement !== activeElement) {
                        VOID_Util.focusWithoutScroll(activeElement);
                    }
                }
                this.clearItemSizing(figures);
                set.setAttribute('data-void-photo-layout', 'rows');
                set.removeAttribute('data-void-photo-grid');
                record.mode = 'rows';
                record.rowBreaks = '';
                return;
            }
            options = this.getRowsOptions(containerWidth, viewportWidth);
            rows = this.computeJustifiedRows(ratios, containerWidth, options);
            this.applyRowsDom(record, rows, options.gap);
            return;
        }

        isMobile = this.isMobileViewport(containerWidth, viewportWidth);
        this.applyGridDom(record, ratios, isMobile);
    },

    layoutBatch: function (records) {
        var list = records || this.setBindings;
        var widths = [];
        var viewportWidth;
        var index;

        if (!list.length) {
            return;
        }

        viewportWidth = this.getViewportWidth();
        for (index = 0; index < list.length; index++) {
            widths.push(this.getSetWidth(list[index].set));
        }
        for (index = 0; index < list.length; index++) {
            list[index].observedWidth = widths[index];
            list[index].observedViewportWidth = viewportWidth;
            this.layoutSet(list[index], widths[index], viewportWidth);
        }
    },

    scheduleLayout: function (record) {
        var self = this;
        var generation = this.generation;
        var callback;

        if (!this.setBindings.length) {
            return;
        }

        if (record) {
            if (this.pendingSets.indexOf(record) === -1) {
                this.pendingSets.push(record);
            }
        } else {
            this.pendingRelayoutAll = true;
        }

        if (this.layoutRaf !== null) {
            return;
        }

        callback = function () {
            var targets;

            self.layoutRaf = null;
            self.rafUsesTimeout = false;
            if (generation !== self.generation || !self.root) {
                self.pendingRelayoutAll = false;
                self.pendingSets = [];
                return;
            }

            targets = self.pendingRelayoutAll ? self.setBindings : self.pendingSets.slice();
            self.pendingRelayoutAll = false;
            self.pendingSets = [];
            self.layoutBatch(targets);
        };

        if (typeof window.requestAnimationFrame === 'function') {
            this.rafUsesTimeout = false;
            this.layoutRaf = window.requestAnimationFrame(callback);
        } else {
            this.rafUsesTimeout = true;
            this.layoutRaf = window.setTimeout(callback, 16);
        }
    },

    bindResizeObservers: function () {
        var self = this;
        var generation = this.generation;
        var index;

        if (!this.setBindings.length) {
            return;
        }

        if (typeof window.ResizeObserver === 'function') {
            this.resizeObserver = new window.ResizeObserver(function (entries) {
                var entryIndex;
                var entry;
                var target;
                var width;
                var recordIndex;
                var record;

                if (generation !== self.generation || !self.root) {
                    return;
                }

                for (entryIndex = 0; entryIndex < entries.length; entryIndex++) {
                    entry = entries[entryIndex];
                    target = entry.target;
                    width = entry.contentRect && typeof entry.contentRect.width === 'number'
                        ? entry.contentRect.width
                        : self.getSetWidth(target);

                    for (recordIndex = 0; recordIndex < self.setBindings.length; recordIndex++) {
                        record = self.setBindings[recordIndex];
                        if (record.set === target) {
                            if (Math.abs(width - record.observedWidth) >= 0.5) {
                                self.scheduleLayout(record);
                            }
                            break;
                        }
                    }
                }
            });

            for (index = 0; index < this.setBindings.length; index++) {
                this.resizeObserver.observe(this.setBindings[index].set);
            }
            return;
        }

        this.resizeHandler = function () {
            if (generation !== self.generation || !self.root) {
                return;
            }
            self.scheduleLayout(null);
        };
        window.addEventListener('resize', this.resizeHandler);
    },

    init: function (root) {
        var sets;
        var figures;
        var setIndex;
        var figureIndex;
        var set;
        var setFigures;
        var record;

        this.destroy();
        this.generation++;
        this.root = root || document.getElementById('pjax-container') || document;
        if (!this.root) {
            return;
        }

        this.setByFigure = typeof WeakMap === 'function' ? new WeakMap() : null;
        sets = this.root.querySelectorAll('[data-void-photo-set]');
        for (setIndex = 0; setIndex < sets.length; setIndex++) {
            set = sets[setIndex];
            setFigures = Array.prototype.slice.call(set.querySelectorAll('figure[data-void-image-item]'));
            record = {
                set: set,
                figures: setFigures,
                initialLayout: set.getAttribute('data-void-photo-layout'),
                initialGrid: set.getAttribute('data-void-photo-grid'),
                mode: null,
                rowBreaks: '',
                wrappers: [],
                observedWidth: 0,
                observedViewportWidth: 0
            };
            this.setBindings.push(record);
            if (this.setByFigure) {
                for (figureIndex = 0; figureIndex < setFigures.length; figureIndex++) {
                    this.setByFigure.set(setFigures[figureIndex], record);
                }
            }
        }

        figures = this.root.querySelectorAll('figure[data-void-image-item]');
        for (figureIndex = 0; figureIndex < figures.length; figureIndex++) {
            this.hydrateFigure(figures[figureIndex]);
        }

        this.layoutBatch(this.setBindings);
        this.bindResizeObservers();
    },

    destroy: function () {
        var index;
        var binding;
        var record;
        var set;
        var activeElement;
        var restoreFocus;

        this.generation++;

        if (this.resizeObserver) {
            this.resizeObserver.disconnect();
        }
        if (this.resizeHandler) {
            window.removeEventListener('resize', this.resizeHandler);
        }
        if (this.layoutRaf !== null) {
            if (this.rafUsesTimeout) {
                window.clearTimeout(this.layoutRaf);
            } else if (typeof window.cancelAnimationFrame === 'function') {
                window.cancelAnimationFrame(this.layoutRaf);
            }
        }
        this.resizeObserver = null;
        this.resizeHandler = null;
        this.layoutRaf = null;
        this.rafUsesTimeout = false;
        this.pendingRelayoutAll = false;
        this.pendingSets = [];

        for (index = 0; index < this.imageBindings.length; index++) {
            binding = this.imageBindings[index];
            binding.image.removeEventListener('load', binding.onLoad);
        }

        for (index = 0; index < this.setBindings.length; index++) {
            record = this.setBindings[index];
            set = record.set;
            activeElement = document.activeElement;
            restoreFocus = activeElement && set.contains(activeElement);

            this.unwrapSetWrappers(record);
            this.clearItemSizing(record.figures);
            set.style.removeProperty('--void-photo-gap');

            if (record.initialLayout !== null && record.initialLayout !== undefined) {
                set.setAttribute('data-void-photo-layout', record.initialLayout);
            } else {
                set.removeAttribute('data-void-photo-layout');
            }
            if (record.initialGrid !== null && record.initialGrid !== undefined) {
                set.setAttribute('data-void-photo-grid', record.initialGrid);
            } else {
                set.removeAttribute('data-void-photo-grid');
            }

            if (restoreFocus && document.activeElement !== activeElement) {
                VOID_Util.focusWithoutScroll(activeElement);
            }
        }

        this.imageBindings = [];
        this.setBindings = [];
        this.setByFigure = null;
        this.root = null;
    },

    __test: {
        classifyLayout: function (count, options) {
            return VOID_PhotoSets.classifyLayout(count, options);
        },
        classifyGridVariant: function (ratios) {
            return VOID_PhotoSets.classifyGridVariant(ratios);
        },
        getGridRowPartition: function (count, isMobile) {
            return VOID_PhotoSets.getGridRowPartition(count, isMobile);
        },
        getRowsOptions: function (containerWidth, viewportWidth) {
            return VOID_PhotoSets.getRowsOptions(containerWidth, viewportWidth);
        },
        computeJustifiedRows: function (ratios, containerWidth, options) {
            return VOID_PhotoSets.computeJustifiedRows(ratios, containerWidth, options);
        },
        hasCaption: function (figures) {
            return VOID_PhotoSets.hasCaption(figures);
        },
        tallPortraitRatioThreshold: 0.65
    }
};
