VOID_Ui.DarkModeSwitcher = {
    storageKey: 'void_theme_override',
    memoryOverride: null,
    mediaQuery: null,
    mediaListener: null,
    storageListener: null,
    switchTimer: null,
    cleanupTimer: null,

    getOverride: function () {
        try {
            var value = window.localStorage.getItem(this.storageKey);
            this.memoryOverride = value === 'light' || value === 'dark' ? value : null;
            return this.memoryOverride;
        } catch (err) {
            return this.memoryOverride;
        }
    },

    setOverride: function (value) {
        var normalized = value === 'light' || value === 'dark' ? value : null;
        this.memoryOverride = normalized;

        try {
            if (normalized) {
                window.localStorage.setItem(this.storageKey, normalized);
            } else {
                window.localStorage.removeItem(this.storageKey);
            }
        } catch (err) {
            // 存储不可用时保留页内状态降级
        }
    },

    getSystemDark: function () {
        return !!(window.matchMedia
            && window.matchMedia('(prefers-color-scheme: dark)').matches);
    },

    getEffectiveDark: function () {
        var override = this.getOverride();
        return override ? override === 'dark' : this.getSystemDark();
    },

    apply: function (isDark) {
        document.documentElement.classList.toggle('theme-dark', isDark);
        if (document.body) {
            document.body.classList.toggle('theme-dark', isDark);
        }
        document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
        this.updateControl(isDark);
    },

    updateControl: function (isDark) {
        var control = document.querySelector('#toggle-night button');
        var override = this.getOverride();
        var systemDark = this.getSystemDark();
        var curLabel = isDark ? '夜间模式' : '日间模式';
        var nextDark = !isDark;
        var nextLabel = nextDark ? '夜间模式' : '日间模式';
        var label;

        if (!control) {
            return;
        }

        if (!override) {
            label = '当前为' + curLabel + '（跟随系统）；点击切换至' + nextLabel;
        } else if (nextDark === systemDark) {
            label = '当前为' + curLabel + '（已手动锁定）；点击切换至' + nextLabel + '并恢复跟随系统';
        } else {
            label = '当前为' + curLabel + '（已手动锁定）；点击切换至' + nextLabel;
        }

        control.setAttribute('data-theme-state', isDark ? 'dark' : 'light');
        control.setAttribute('aria-label', label);
        control.setAttribute('title', label);
    },

    stopDeviceListener: function () {
        if (this.mediaQuery && this.mediaListener) {
            this.mediaQuery.removeEventListener('change', this.mediaListener);
        }
        this.mediaQuery = null;
        this.mediaListener = null;
    },

    startDeviceListener: function () {
        var self = this;

        if (!window.matchMedia) {
            return;
        }

        this.mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        this.mediaListener = function (event) {
            var override = self.getOverride();
            if (!override) {
                self.apply(event.matches);
            } else {
                self.updateControl(override === 'dark');
            }
        };

        this.mediaQuery.addEventListener('change', this.mediaListener);
    },

    stopStorageListener: function () {
        if (this.storageListener && window.removeEventListener) {
            window.removeEventListener('storage', this.storageListener);
        }
        this.storageListener = null;
    },

    startStorageListener: function () {
        var self = this;

        if (!window.addEventListener) {
            return;
        }

        this.storageListener = function (event) {
            if (!event || (event.key !== null && event.key !== self.storageKey)) {
                return;
            }
            self.apply(self.getEffectiveDark());
        };

        window.addEventListener('storage', this.storageListener);
    },

    checkColorScheme: function () {
        this.stopDeviceListener();
        this.startDeviceListener();
        this.stopStorageListener();
        this.startStorageListener();
        this.apply(this.getEffectiveDark());
    },

    toggleByHand: function () {
        var self = this;
        var rotate = !VOID_Util.prefersReducedMotion();
        var toggle = document.getElementById('toggle-night');
        var applyToggle = function () {
            var targetDark = !self.getEffectiveDark();
            var systemDark = self.getSystemDark();

            if (targetDark === systemDark) {
                self.setOverride(null);
            } else {
                self.setOverride(targetDark ? 'dark' : 'light');
            }
            self.apply(targetDark);
        };

        if (self.switchTimer !== null) {
            window.clearTimeout(self.switchTimer);
            self.switchTimer = null;
        }
        if (self.cleanupTimer !== null) {
            window.clearTimeout(self.cleanupTimer);
            self.cleanupTimer = null;
        }

        if (!rotate) {
            if (toggle) toggle.classList.remove('switching');
            applyToggle();
            return;
        }

        if (toggle) {
            toggle.classList.remove('switching');
            void toggle.offsetWidth;
            toggle.classList.add('switching');
        }
        self.switchTimer = window.setTimeout(function () {
            self.switchTimer = null;
            applyToggle();

            if (toggle) {
                self.cleanupTimer = window.setTimeout(function () {
                    self.cleanupTimer = null;
                    toggle.classList.remove('switching');
                }, 1000);
            }
        }, 600);
    }
};
