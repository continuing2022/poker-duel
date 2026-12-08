const { cloud } = require('./utils/cloud');
const sound = require('./utils/sound');

App({
    globalData: {
        appName: '双人斗地主',
    },

    onLaunch() {
        // 微信（尤其 iOS）要求音频在用户手势中首次播放，任意触摸解锁一次即可。
        if (typeof wx.onTouchStart === 'function') {
            wx.onTouchStart(function () { sound.unlock(); });
        }
    },

    ensureSession() {
        if (!this.sessionPromise) {
            this.sessionPromise = cloud.auth.getSession();
        }
        return this.sessionPromise;
    },

    resetSession() {
        this.sessionPromise = null;
    },
});
