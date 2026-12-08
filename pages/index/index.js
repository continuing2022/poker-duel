const { cloud } = require('../../utils/cloud');
const store = require('../../utils/room-store');
const profileUtil = require('../../utils/profile');
const sound = require('../../utils/sound');

function profileForRoom(session) {
    const profile = profileUtil.ensure(session) || {};
    return {
        nickname: profile.nickname || '扑克玩家',
        avatar: profile.avatar || '/assets/cards/lounge-avatar.jpg',
    };
}

function waitingState() {
    return {
        status: 'waiting',
        round: 1,
        turn: 1,
        top: null,
        winner: 0,
        remaining: 22,
        wins: { 1: 0, 2: 0 },
        results: [],
        lastAction: '等待另一位玩家加入',
        history: [],
        p1: { hand: [] },
        p2: null,
    };
}

Page({
    data: {
        authState: 'checking',
        loggingIn: false,
        loginError: '',
        codeInput: '',
        recentCode: '',
        busy: false,
        errorMessage: '',
        profileNickname: '',
        showRules: false,
    },

    async onShow() {
        await this.restore();
    },

    async restore() {
        this.setData({ authState: 'checking', loginError: '' });
        const res = await getApp().ensureSession();
        if (res.error || !res.data) {
            getApp().resetSession();
            this.setData({ authState: 'signed-out' });
            return;
        }
        const profile = profileUtil.ensure(res);
        this.setData({
            authState: 'signed-in',
            recentCode: wx.getStorageSync('poker_recent_code') || '',
            profileNickname: profile.nickname || '扑克玩家',
        });
    },

    onLogin() {
        this.setData({ loggingIn: true, loginError: '' });
        const self = this;
        wx.login({
            success: async function (loginRes) {
                try {
                    const appid = wx.getAccountInfoSync().miniProgram.appId;
                    const res = await cloud.auth.signInWithWechat(loginRes.code, appid);
                    if (res.error) {
                        self.setData({ loggingIn: false, loginError: res.error.message || '登录失败，请重试' });
                        return;
                    }
                    getApp().resetSession();
                    await self.restore();
                    self.setData({ loggingIn: false });
                } catch (e) {
                    self.setData({ loggingIn: false, loginError: '登录失败，请重试' });
                }
            },
            fail: function (err) {
                self.setData({ loggingIn: false, loginError: (err && err.errMsg) || '微信登录失败，请重试' });
            },
        });
    },

    onProfile() {
        wx.navigateTo({ url: '/pages/profile/profile' });
    },

    onCodeInput(event) {
        this.setData({ codeInput: event.detail.value.trim(), errorMessage: '' });
    },

    useRecent() {
        this.setData({ codeInput: this.data.recentCode, errorMessage: '' });
        this.onJoin();
    },

    toggleRules() {
        this.setData({ showRules: !this.data.showRules });
    },

    onPractice() {
        sound.unlock();
        wx.navigateTo({ url: '/pages/game/game?mode=practice' });
    },

    async onCreate() {
        if (this.data.busy) return;
        sound.unlock();
        this.setData({ busy: true, errorMessage: '' });
        const sessionRes = await getApp().ensureSession();
        if (sessionRes.error || !sessionRes.data) {
            getApp().resetSession();
            this.setData({ busy: false, authState: 'signed-out' });
            return;
        }
        const profile = profileForRoom(sessionRes);
        let code;
        let res;
        for (let attempt = 0; attempt < 3; attempt++) {
            code = store.generateCode();
            res = await store.createRoom(code, waitingState(), profile);
            if (!res.error || res.error.code !== '23505') break;
        }
        this.setData({ busy: false });
        if (res.error) {
            this.setData({ errorMessage: res.error.message });
            return;
        }
        wx.setStorageSync('poker_recent_code', code);
        wx.navigateTo({ url: '/pages/game/game?code=' + code });
    },

    async onJoin() {
        sound.unlock();
        const code = this.data.codeInput;
        if (!/^\d{6}$/.test(code)) {
            this.setData({ errorMessage: '请输入 6 位数字房间号' });
            return;
        }
        if (this.data.busy) return;
        this.setData({ busy: true, errorMessage: '' });
        const sessionRes = await getApp().ensureSession();
        if (sessionRes.error || !sessionRes.data) {
            getApp().resetSession();
            this.setData({ busy: false, authState: 'signed-out' });
            return;
        }
        const profile = profileForRoom(sessionRes);
        const uid = sessionRes.data.user.id;
        const found = await store.getRoom(code);
        if (found.error) {
            this.setData({ busy: false, errorMessage: found.error.message });
            return;
        }
        if (!found.data) {
            this.setData({ busy: false, errorMessage: '房间不存在，请核对房间号' });
            return;
        }
        const room = found.data;
        if (room.owner_id === uid || room.player2_id === uid) {
            this.setData({ busy: false });
            wx.setStorageSync('poker_recent_code', code);
            wx.navigateTo({ url: '/pages/game/game?code=' + code });
            return;
        }
        if (room.player2_id && room.player2_id !== uid) {
            this.setData({ busy: false, errorMessage: '房间已坐满两人' });
            return;
        }
        if (room.state && room.state.status !== 'waiting') {
            this.setData({ busy: false, errorMessage: '这一轮已经开始，请等下一轮' });
            return;
        }

        const nickname = profile.nickname || '微信玩家';
        const nextState = Object.assign({}, room.state, {
            lastAction: nickname + ' 已加入，等待开始发牌',
        });
        const updated = await store.updateRoom(code, room.version, {
            player2_id: uid,
            player2_profile: profile,
            state: nextState,
        });
        this.setData({ busy: false });
        if (updated.error) {
            this.setData({ errorMessage: updated.error.message });
            return;
        }
        wx.setStorageSync('poker_recent_code', code);
        wx.navigateTo({ url: '/pages/game/game?code=' + code });
    },
});
