function VOID_onReady(callback) {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', callback, { once: true });
    } else {
        callback();
    }
}

var VOID_UPTIME_MODES = [
    { key: 'days', label: '天数' },
    { key: 'years', label: '周年' },
    { key: 'seconds', label: '建站日与总秒数' },
    { key: 'cosmic', label: '宇宙尺度' }
];
var VOID_UPTIME_EASTER_LINES = [
    '时间不会因为点得快就倒流哦',
    '手下留情，这只是行无辜的计时器',
    '慢点慢点，光速都快追不上你这手速啦'
];
var VOID_TROPICAL_YEAR_SECONDS = 31556952;
var VOID_JULIAN_YEAR_SECONDS = 31557600;
var VOID_UPTIME_RAPID_WINDOW_MS = 2500;
var VOID_UPTIME_RAPID_THRESHOLD = 6;
var VOID_UPTIME_EASTER_DURATION_MS = 2600;

function padVoidTwoDigits(value) {
    return value < 10 ? '0' + value : String(value);
}

function formatVoidInteger(value) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function getVoidAnniversaryDate(startDate, targetYear) {
    var month = startDate.getMonth();
    var lastDayOfMonth = new Date(targetYear, month + 1, 0).getDate();
    var day = Math.min(startDate.getDate(), lastDayOfMonth);
    return new Date(
        targetYear,
        month,
        day,
        startDate.getHours(),
        startDate.getMinutes(),
        startDate.getSeconds(),
        startDate.getMilliseconds()
    );
}

function getVoidCalendarUptime(startDate, nowDate) {
    var startMs = startDate.getTime();
    var nowMs = nowDate.getTime();
    if (nowMs <= startMs) {
        return {
            years: 0,
            days: 0,
            hours: 0,
            minutes: 0,
            seconds: 0,
            anniversaryDate: startDate
        };
    }

    var years = nowDate.getFullYear() - startDate.getFullYear();
    var anniversaryDate = getVoidAnniversaryDate(startDate, startDate.getFullYear() + years);
    if (nowMs < anniversaryDate.getTime()) {
        years -= 1;
        anniversaryDate = getVoidAnniversaryDate(startDate, startDate.getFullYear() + years);
    }

    var remainingSeconds = Math.floor(Math.max(0, nowMs - anniversaryDate.getTime()) / 1000);
    var days = Math.floor(remainingSeconds / 86400);
    remainingSeconds %= 86400;
    var hours = Math.floor(remainingSeconds / 3600);
    remainingSeconds %= 3600;
    var minutes = Math.floor(remainingSeconds / 60);
    var seconds = remainingSeconds % 60;

    return {
        years: years,
        days: days,
        hours: hours,
        minutes: minutes,
        seconds: seconds,
        anniversaryDate: anniversaryDate
    };
}

function getVoidUptimeMilestone(totalDays, calendar) {
    if (calendar.years >= 1 && calendar.days === 0) {
        return ' · 建站 ' + calendar.years + ' 周年快乐';
    }
    if (
        totalDays === 100
        || totalDays === 365
        || totalDays === 500
        || (totalDays >= 1000 && totalDays % 500 === 0)
    ) {
        return ' · 第 ' + totalDays + ' 天';
    }
    return '';
}

function formatVoidRuntime(buildTimestamp, modeIndex, nowDate) {
    var currentDate = nowDate || new Date();
    var totalSeconds = Math.max(0, Math.floor((currentDate.getTime() - buildTimestamp) / 1000));
    var totalDays = Math.floor(totalSeconds / 86400);
    var dayRemainder = totalSeconds % 86400;
    var hours = Math.floor(dayRemainder / 3600);
    var hourRemainder = dayRemainder % 3600;
    var minutes = Math.floor(hourRemainder / 60);
    var seconds = hourRemainder % 60;
    var startDate = new Date(buildTimestamp);
    var calendar = getVoidCalendarUptime(startDate, currentDate);
    var milestone = getVoidUptimeMilestone(totalDays, calendar);
    var mode = VOID_UPTIME_MODES[modeIndex % VOID_UPTIME_MODES.length].key;

    if (mode === 'years') {
        var yearText = calendar.years > 0
            ? calendar.years + ' 年 ' + calendar.days + ' 天 '
                + calendar.hours + ' 小时 ' + calendar.minutes + ' 分 ' + calendar.seconds + ' 秒'
            : '不足 1 年 · ' + calendar.days + ' 天 '
                + calendar.hours + ' 小时 ' + calendar.minutes + ' 分 ' + calendar.seconds + ' 秒';
        return yearText + milestone;
    }

    if (mode === 'seconds') {
        var startLabel = startDate.getFullYear()
            + '-' + padVoidTwoDigits(startDate.getMonth() + 1)
            + '-' + padVoidTwoDigits(startDate.getDate());
        return '始于 ' + startLabel + ' · 已走过 ' + formatVoidInteger(totalSeconds) + ' 秒';
    }

    if (mode === 'cosmic') {
        var orbits = (totalSeconds / VOID_TROPICAL_YEAR_SECONDS).toFixed(7);
        var lightYears = (totalSeconds / VOID_JULIAN_YEAR_SECONDS).toFixed(7);
        return '地球已公转 ' + orbits + ' 圈 · 光走了 ' + lightYears + ' 光年';
    }

    return totalDays + ' 天 ' + hours + ' 小时 ' + minutes + ' 分 ' + seconds + ' 秒' + milestone;
}

function updateVoidRuntime(uptime, buildTimestamp, modeIndex) {
    var activeModeIndex = typeof modeIndex === 'number' ? modeIndex : 0;
    uptime.textContent = formatVoidRuntime(buildTimestamp, activeModeIndex, new Date());
}

function initVoidRuntime(uptime, buildTimestamp) {
    var modeIndex = 0;
    var rapidClickTimes = [];
    var easterIndex = 0;
    var easterActive = false;
    var easterTimerId = null;

    function syncHint() {
        var mode = VOID_UPTIME_MODES[modeIndex];
        var hint = '点击切换时间视角（当前：' + mode.label + '）';
        uptime.setAttribute('title', hint);
    }

    function renderCurrent() {
        if (easterActive) {
            return;
        }
        updateVoidRuntime(uptime, buildTimestamp, modeIndex);
    }

    function clearEasterState() {
        easterActive = false;
        if (easterTimerId !== null) {
            window.clearTimeout(easterTimerId);
            easterTimerId = null;
        }
        if (uptime.classList && typeof uptime.classList.remove === 'function') {
            uptime.classList.remove('is-easter');
        }
    }

    syncHint();
    renderCurrent();

    uptime.addEventListener('click', function () {
        var nowMs = new Date().getTime();
        rapidClickTimes = rapidClickTimes.filter(function (timestamp) {
            return nowMs - timestamp <= VOID_UPTIME_RAPID_WINDOW_MS;
        });
        rapidClickTimes.push(nowMs);

        if (rapidClickTimes.length >= VOID_UPTIME_RAPID_THRESHOLD) {
            rapidClickTimes = [];
            clearEasterState();
            easterActive = true;
            if (uptime.classList && typeof uptime.classList.add === 'function') {
                uptime.classList.add('is-easter');
            }
            uptime.textContent = VOID_UPTIME_EASTER_LINES[easterIndex % VOID_UPTIME_EASTER_LINES.length];
            easterIndex += 1;
            easterTimerId = window.setTimeout(function () {
                clearEasterState();
                renderCurrent();
            }, VOID_UPTIME_EASTER_DURATION_MS);
            return;
        }

        if (easterActive) {
            clearEasterState();
        }
        modeIndex = (modeIndex + 1) % VOID_UPTIME_MODES.length;
        syncHint();
        renderCurrent();
    });

    window.setInterval(function () {
        if (!document.hidden && !easterActive) {
            renderCurrent();
        }
    }, 1000);
}

// 复制到剪贴板（带 fallback）
function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text);
    }
    // fallback for non-HTTPS or older browsers
    var textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(textarea);
    // 兼容早期 iOS
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    try {
        var success = document.execCommand('copy');
        document.body.removeChild(textarea);
        return success ? Promise.resolve() : Promise.reject(new Error('Copy failed'));
    } catch (e) {
        document.body.removeChild(textarea);
        return Promise.reject(e);
    }
}

function createClipboardButton() {
    var namespace = 'http://www.w3.org/2000/svg';
    var button = document.createElement('button');
    var icon = document.createElementNS(namespace, 'svg');
    var path = document.createElementNS(namespace, 'path');

    button.type = 'button';
    button.className = 'clipboard';
    button.setAttribute('aria-label', '复制代码');
    button.setAttribute('title', '复制代码');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('role', 'img');
    icon.setAttribute('class', 'clipboard-icon');
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('width', '16');
    icon.setAttribute('height', '16');
    icon.setAttribute('fill', 'currentColor');
    icon.setAttribute('style', 'display: inline-block; user-select: none; vertical-align: text-bottom;');
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('d', 'M5.75 1a.75.75 0 00-.75.75v3c0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75v-3a.75.75 0 00-.75-.75h-4.5zm.75 3V2.5h3V4h-3zm-2.874-.467a.75.75 0 00-.752-1.298A1.75 1.75 0 002 3.75v9.5c0 .966.784 1.75 1.75 1.75h8.5A1.75 1.75 0 0014 13.25v-9.5a1.75 1.75 0 00-.874-1.515.75.75 0 10-.752 1.298.25.25 0 01.126.217v9.5a.25.25 0 01-.25.25h-8.5a.25.25 0 01-.25-.25v-9.5a.25.25 0 01.126-.217z');
    icon.appendChild(path);
    button.appendChild(icon);
    return button;
}

function loadClipboard() {
    var blocks = document.querySelectorAll('pre');
    for (var index = 0; index < blocks.length; index++) {
        if (!blocks[index].querySelector('.clipboard')) {
            blocks[index].insertBefore(createClipboardButton(), blocks[index].firstChild);
        }
    }
}

var clipboardClickBound = false;

function bindClipboard() {
    if (clipboardClickBound || !document.body) {
        return;
    }

    clipboardClickBound = true;
    document.body.addEventListener('click', function (event) {
        var button = event.target && event.target.closest ? event.target.closest('.clipboard') : null;
        if (!button || !document.body.contains(button)) {
            return;
        }

        var block = button.closest('pre');
        if (!block) {
            return;
        }
        var codeNode = block.querySelector('code');
        var code = codeNode && codeNode.textContent ? codeNode.textContent : block.textContent;
        copyToClipboard(code).then(function () {
            VOID.alert('复制成功');
        }).catch(function () {
            VOID.alert('复制失败');
        });
    });
}

(function () {
    VOID_onReady(function () {
        if (VOIDConfig.PJAX) {
            VOID.bindPjaxLifecycle();
        }
        VOID.init();
        loadClipboard();
        bindClipboard();

        var uptime = document.getElementById('uptime');
        var buildTimestamp = uptime && VOIDConfig && VOIDConfig.buildTime
            ? Date.parse(VOIDConfig.buildTime) : NaN;
        if (uptime && !isNaN(buildTimestamp)) {
            initVoidRuntime(uptime, buildTimestamp);
        }
    });
})();
