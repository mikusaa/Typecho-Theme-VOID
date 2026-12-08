VOID_Ui.Swiper = {
    clientY: null,

    start: function (e) {
        if (!e.changedTouches || !e.changedTouches[0]) return;
        this.clientY = e.changedTouches[0].clientY;
    },

    end: function (e) {
        if (this.clientY === null || !e.changedTouches || !e.changedTouches[0]) return;
        // 垂直滚动距离
        if (Math.abs(this.clientY - e.changedTouches[0].clientY) > 30) {
            VOID_Ui.closeSettingPanel();
        }
        this.clientY = null;
    }
};
