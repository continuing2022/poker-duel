const cards = require('../../utils/cards');
const store = require('../../utils/room-store');
const sound = require('../../utils/sound');
const profileUtil = require('../../utils/profile');
const { cloud } = require('../../utils/cloud');

function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
}

function topCardsOf(state) {
    if (!state.top) return [];
    if (state.top.cards) return state.top.cards;
    if (state.top.card) return [state.top.card];
    return [];
}

function profileOf(room, seat) {
    const profile = seat === 1 ? room.owner_profile : room.player2_profile;
    return {
        nickname: (profile && profile.nickname) || '扑克玩家',
        avatar: (profile && profile.avatar) || '/assets/icon.png',
    };
}

Page({
    data: {
        code: '',
        roomReady: false,
        loading: true,
        errorMessage: '',
        round: 1,
        remaining: 22,
        seat: 0,
        myNickname: '',
        opponentNickname: '',
        myAvatar: '/assets/icon.png',
        opponentAvatar: '/assets/icon.png',
        myHand: [],
        myCount: 0,
        handPlaceholder: '等待发牌…',
        countdown: 0,
        opponentCount: 0,
        topViews: [],
        topText: '暂无',
        topComboLabel: '',
        statusText: '',
        myTurn: false,
        canPass: false,
        finished: false,
        winnerText: '',
        iWon: false,
        myWins: 0,
        opponentWins: 0,
        isPlaying: false,
        waitingForPlayer: false,
        canRequest: false,
        requestingByMe: false,
        canAccept: false,
        requestIsRestart: false,
        history: [],
        selectedCount: 0,
        selectionHint: '点选手里的牌，组成合法牌型后再出牌',
        selectionReady: false,
        busy: false,
        copied: false,
    },

    async onLoad(options) {
        this.setData({ code: (options.code || '').toUpperCase() });
        this.invite = options.invite === '1';
        sound.preload();
        const session = await this.ensureUserSession();
        if (session.error || !session.data) {
            getApp().resetSession();
            this.setData({ loading: false, errorMessage: '登录已失效，请返回首页重新登录' });
            return;
        }
        this.myUid = session.data.user.id;
        this.lastTurnKey = '';
        profileUtil.ensure(session);
        await this.fetchRoom(true);
        this.pollTimer = setInterval(() => {
            this.fetchRoom(false);
        }, 2000);
    },

    // 好友从分享链接进入时可能从未登录过，这里静默完成微信登录。
    async ensureUserSession() {
        const session = await getApp().ensureSession();
        if (!session.error && session.data) return session;
        return new Promise(function (resolve) {
            wx.login({
                success: async function (loginRes) {
                    try {
                        const appid = wx.getAccountInfoSync().miniProgram.appId;
                        const res = await cloud.auth.signInWithWechat(loginRes.code, appid);
                        if (!res.error) getApp().resetSession();
                    } catch (e) {
                        // 登录失败时仍把原始会话返回，由调用方提示。
                    }
                    resolve(getApp().ensureSession());
                },
                fail: function () { resolve(session); },
            });
        });
    },

    onUnload() {
        if (this.pollTimer) clearInterval(this.pollTimer);
        this.stopCountdown();
    },

    stopCountdown() {
        if (this.countdownTimer) {
            clearInterval(this.countdownTimer);
            this.countdownTimer = null;
        }
    },

    startCountdown() {
        this.stopCountdown();
        this.setData({ countdown: 30 });
        this.countdownTimer = setInterval(() => {
            if (this.data.busy || !this.room) return;
            const next = this.data.countdown - 1;
            if (next <= 0) {
                this.setData({ countdown: 0 });
                this.stopCountdown();
                this.onTimeout();
            } else {
                this.setData({ countdown: next });
            }
        }, 1000);
    },

    syncCountdown(state, seat) {
        const key = [state.status, state.turn, state.round || 1, seat].join('|');
        const myTurn = state.status === 'playing' && state.turn === seat;
        if (key === this.lastTurnKey) {
            if (myTurn && !this.countdownTimer && this.data.countdown === 0) this.startCountdown();
            return;
        }
        this.lastTurnKey = key;
        this.stopCountdown();
        if (!myTurn) {
            this.setData({ countdown: 0 });
            return;
        }
        sound.play('turn');
        this.startCountdown();
    },

    onTimeout() {
        const state = this.room && this.room.state;
        if (!state || state.status !== 'playing' || state.turn !== this.data.seat) return;
        if (topCardsOf(state).length === 0) {
            const key = this.data.seat === 1 ? 'p1' : 'p2';
            const hand = cards.sortHand((state[key] && state[key].hand) || []);
            if (hand.length) {
                wx.showToast({ title: '时间到，自动出牌', icon: 'none' });
                this.selected = [hand[hand.length - 1]];
                this.submitSelected();
            }
            return;
        }
        wx.showToast({ title: '时间到，自动不出', icon: 'none' });
        this.passTurn();
    },

    async fetchRoom(showError) {
        if (this.fetching || !this.myUid) return;
        this.fetching = true;
        const res = await store.getRoom(this.data.code);
        this.fetching = false;
        if (res.error) {
            if (showError) this.setData({ loading: false, errorMessage: res.error.message });
            return;
        }
        if (!res.data) {
            this.setData({ loading: false, errorMessage: '房间不存在或已解散' });
            return;
        }
        const room = res.data;
        const isMember = room.owner_id === this.myUid || room.player2_id === this.myUid;
        if (!isMember && !room.player2_id && this.invite && room.state && room.state.status === 'waiting') {
            const joined = await this.joinByInvite(room);
            if (joined) return;
            return;
        }
        if (!isMember && room.player2_id) {
            this.setData({ loading: false, errorMessage: '你不是这间房间的玩家' });
            return;
        }
        this.room = room;
        this.render(room);
    },

    async joinByInvite(room) {
        const stored = profileUtil.read() || {};
        const profile = {
            nickname: stored.nickname || '扑克玩家',
            avatar: stored.avatar || '/assets/icon.png',
        };
        const nextState = Object.assign({}, room.state, {
            lastAction: profile.nickname + ' 通过邀请加入，等待开始发牌',
        });
        const updated = await store.updateRoom(this.data.code, room.version, {
            player2_id: this.myUid,
            player2_profile: profile,
            state: nextState,
        });
        if (updated.error) {
            this.setData({ loading: false, errorMessage: updated.error.message });
            return false;
        }
        this.room = updated.data;
        this.render(updated.data);
        return true;
    },

    render(room) {
        const state = room.state || {};
        const seat = room.owner_id === this.myUid ? 1 : (room.player2_id === this.myUid ? 2 : 0);
        const me = profileOf(room, seat);
        const opponent = profileOf(room, seat === 1 ? 2 : 1);
        const wins = Object.assign({ 1: 0, 2: 0 }, state.wins || {});
        const myWins = wins[seat] || 0;
        const opponentWins = wins[seat === 1 ? 2 : 1] || 0;
        const myCards = seat === 1
            ? (state.p1 && state.p1.hand) || []
            : (seat === 2 && state.p2 && state.p2.hand) || [];
        const top = topCardsOf(state);
        const selected = this.selected || [];
        const sorted = cards.sortHand(myCards);
        // 手牌按张数自适应：牌多时铺满，牌少时整体居中，露出的牌边随张数变化。
        const CARD_W = 138;
        const AREA_W = 698;
        const expose = sorted.length <= 1
            ? 0
            : Math.min(110, Math.max(34, Math.round((AREA_W - CARD_W) / (sorted.length - 1))));
        const totalWidth = CARD_W + Math.max(0, sorted.length - 1) * expose;
        const firstMargin = Math.max(0, Math.round((AREA_W - totalWidth) / 2));
        const myHand = sorted.map(function (code, index) {
            const view = cards.cardView(code);
            view.selected = selected.indexOf(code) >= 0;
            view.ml = index === 0 ? firstMargin : expose - CARD_W;
            return view;
        });

        const requesting = state.status === 'start_requested' || state.status === 'restart_requested';
        const requestIsRestart = state.status === 'restart_requested';
        let statusText = '';
        if (state.status === 'waiting') {
            statusText = room.player2_id ? '两人已就位，由任一方发起开始' : '等待另一位玩家加入…';
        } else if (requesting) {
            statusText = state.requestedBy === seat
                ? '已请求，等待' + opponent.nickname + '接受'
                : opponent.nickname + ' 请求' + (requestIsRestart ? '重新开始' : '开始') + '，请确认';
        } else if (state.status === 'finished') {
            statusText = state.winner === seat ? '你赢了！' : opponent.nickname + ' 获胜';
        } else {
            statusText = state.turn === seat ? '轮到你出牌' : '等待 ' + opponent.nickname + ' 出牌';
        }

        const history = (state.history || []).slice(-6).reverse().map((item) => {
            const name = item.seat === 1 ? profileOf(room, 1).nickname : profileOf(room, 2).nickname;
            return {
                id: item.time + '_' + item.seat + '_' + item.type,
                text: name + (item.type === 'pass' ? ' 选择不出' : ' 出 ' + item.cardText),
                mine: item.seat === seat,
            };
        });

        this.setData({
            loading: false,
            roomReady: true,
            errorMessage: '',
            round: state.round || 1,
            remaining: state.remaining || 0,
            seat: seat,
            myNickname: me.nickname,
            opponentNickname: opponent.nickname,
            myAvatar: me.avatar,
            opponentAvatar: opponent.avatar,
            myHand: myHand,
            myCount: myHand.length,
            opponentCount: seat === 1
                ? ((state.p2 && state.p2.hand) || []).length
                : ((state.p1 && state.p1.hand) || []).length,
            topViews: top.map(cards.cardView),
            topText: top.length ? cards.comboText(top) : '暂无',
            topComboLabel: top.length ? (cards.analyzeCombo(top) || {}).label || '牌型不符' : '',
            statusText: statusText,
            myTurn: state.status === 'playing' && state.turn === seat,
            canPass: state.status === 'playing' && state.turn === seat && top.length > 0,
            finished: state.status === 'finished',
            winnerText: state.status === 'finished'
                ? (state.winner === seat ? '你先出完了 16 张牌，本轮获胜' : opponent.nickname + ' 先出完了牌，本轮获胜')
                    + ' · 累计胜场 ' + myWins + ' : ' + opponentWins
                : '',
            iWon: state.status === 'finished' && state.winner === seat,
            myWins: myWins,
            opponentWins: opponentWins,
            isPlaying: state.status === 'playing',
            waitingForPlayer: state.status === 'waiting' && !room.player2_id,
            canRequest: (state.status === 'waiting' && !!room.player2_id) || state.status === 'finished',
            requestingByMe: requesting && state.requestedBy === seat,
            canAccept: requesting && state.requestedBy !== seat,
            requestIsRestart: requestIsRestart,
            handPlaceholder: (state.status === 'waiting' || requesting) ? '等待发牌…' : (state.status === 'finished' ? '本轮手牌已出完' : '手牌已出完'),
            history: history,
        });
        this.syncCountdown(state, seat);
        this.updateSelectionHint();
    },

    updateSelectionHint() {
        const selected = this.selected || [];
        const state = this.room && this.room.state;
        const top = state ? topCardsOf(state) : [];
        const myTurn = this.data.myTurn;
        let hint = '点选手里的牌，组成合法牌型后再出牌';
        let ready = false;
        if (selected.length > 0) {
            const combo = cards.analyzeCombo(selected);
            if (!combo) {
                hint = '这个组合不能出：只支持单张、对子、5张以上顺子、3对以上连对、三带一、三带二、飞机（可带单/带对）、炸弹、王炸';
            } else if (!cards.canBeatCards(selected, top)) {
                hint = '压不过桌面：' + combo.label + ' 需要同牌型同张数且更大，或出炸弹/王炸';
            } else {
                hint = '可以出：' + cards.comboText(selected);
                ready = true;
            }
            if (!myTurn) {
                hint += ' · 轮到你时才能出';
                ready = false;
            }
        }
        this.setData({
            selectedCount: selected.length,
            selectionHint: hint,
            selectionReady: ready,
        });
    },

    clearSelection() {
        this.selected = [];
        this.updateSelectionHint();
        this.render(this.room);
    },

    async commit(nextState) {
        if (!this.room || this.data.busy) return;
        this.setData({ busy: true });
        const res = await store.updateRoom(this.data.code, this.room.version, { state: nextState });
        this.setData({ busy: false });
        if (res.error) {
            wx.showToast({ title: res.error.message, icon: 'none' });
            await this.fetchRoom(true);
            return;
        }
        this.room = res.data;
        this.selected = [];
        this.render(res.data);
    },

    onStartRequest() {
        if (!this.data.canRequest || this.data.busy) return;
        const state = this.room.state;
        const first = state.status === 'waiting';
        const next = clone(state);
        next.previousStatus = state.status;
        next.status = first ? 'start_requested' : 'restart_requested';
        next.requestedBy = this.data.seat;
        next.lastAction = this.data.myNickname + (first ? ' 请求开始' : ' 请求重新开始') + '，等待对方接受';
        this.commit(next);
    },

    onCancelRequest() {
        if (!this.data.requestingByMe || this.data.busy) return;
        const state = this.room.state;
        const next = clone(state);
        next.status = state.previousStatus || (state.status === 'start_requested' ? 'waiting' : 'finished');
        next.previousStatus = '';
        next.requestedBy = 0;
        next.lastAction = this.data.myNickname + ' 已取消请求';
        this.commit(next);
    },

    onAccept() {
        if (!this.data.canAccept || this.data.busy) return;
        const state = this.room.state;
        const first = state.status === 'start_requested';
        const roundNo = first ? 1 : (state.round || 1) + 1;
        // 首轮先手随机，避免房主固定先拿第 1 张、固定先出造成偏差；之后由上一轮赢家先手。
        // makeRound 内部从 startSeat 开始一人一张交替发牌，双方拿到牌的概率完全对称。
        const startSeat = first ? (Math.random() < 0.5 ? 1 : 2) : (state.winner || 1);
        const dealt = cards.makeRound(startSeat, roundNo);
        const next = Object.assign({}, state, dealt, {
            round: roundNo,
            status: 'playing',
            requestedBy: 0,
            previousStatus: '',
            lastAction: this.data.myNickname + ' 已接受，第 ' + roundNo + ' 轮由 ' + profileOf(this.room, startSeat).nickname + ' 先拿第 1 张并先出（一人一张交替发）',
        });
        this.commit(next);
    },

    toggleSelect(event) {
        // 任何时候都能提前选牌；是否轮到只影响能否出牌。
        if (!this.room || !this.data.roomReady) return;
        const code = event.currentTarget.dataset.code;
        const selected = (this.selected || []).slice();
        const index = selected.indexOf(code);
        if (index >= 0) {
            selected.splice(index, 1);
        } else {
            selected.push(code);
        }
        this.selected = selected;
        this.render(this.room);
    },

    onSubmitPlay() {
        sound.play('play');
        this.submitSelected();
    },

    submitSelected() {
        const chosen = this.selected || [];
        const state = this.room && this.room.state;
        if (!state || state.status !== 'playing' || state.turn !== this.data.seat) {
            wx.showToast({ title: '还没轮到你', icon: 'none' });
            return;
        }
        if (chosen.length === 0) {
            wx.showToast({ title: '请先选牌', icon: 'none' });
            return;
        }
        if (!cards.analyzeCombo(chosen)) {
            wx.showToast({ title: '牌型不支持', icon: 'none' });
            return;
        }
        if (!cards.canBeatCards(chosen, topCardsOf(state))) {
            wx.showToast({ title: '压不过桌面', icon: 'none' });
            return;
        }

        const next = clone(state);
        const key = this.data.seat === 1 ? 'p1' : 'p2';
        const hand = next[key].hand.filter(function (item) { return chosen.indexOf(item) < 0; });
        next[key].hand = hand;
        // 桌面牌按从小到大固定排列，不受玩家点选顺序影响。
        const shown = cards.sortTable(chosen);
        const text = cards.comboText(shown);
        next.top = { cards: shown, seat: this.data.seat };
        next.turn = this.data.seat === 1 ? 2 : 1;
        next.lastAction = this.data.myNickname + ' 出 ' + text;
        next.history = (next.history || []).concat([{
            seat: this.data.seat,
            type: 'play',
            cardText: text,
            time: Date.now(),
        }]).slice(-20);
        if (hand.length === 0) {
            next.status = 'finished';
            next.winner = this.data.seat;
            next.turn = 0;
            const wins = Object.assign({ 1: 0, 2: 0 }, state.wins || {});
            wins[this.data.seat] = (wins[this.data.seat] || 0) + 1;
            next.wins = wins;
            next.results = (state.results || []).concat([{
                round: state.round || 1,
                winner: this.data.seat,
                time: Date.now(),
            }]).slice(-100);
        }
        this.commit(next);
    },

    onPass() {
        sound.play('pass');
        this.passTurn();
    },

    passTurn() {
        const state = this.room.state;
        if (state.status !== 'playing' || state.turn !== this.data.seat) {
            wx.showToast({ title: '还没轮到你', icon: 'none' });
            return;
        }
        if (topCardsOf(state).length === 0) {
            wx.showToast({ title: '桌面无牌，请出合法牌型', icon: 'none' });
            return;
        }
        const next = clone(state);
        next.top = null;
        next.turn = this.data.seat === 1 ? 2 : 1;
        next.lastAction = this.data.myNickname + ' 不出，桌面清空';
        next.history = (next.history || []).concat([{
            seat: this.data.seat,
            type: 'pass',
            cardText: '',
            time: Date.now(),
        }]).slice(-20);
        this.commit(next);
    },

    onCopyCode() {
        const self = this;
        wx.setClipboardData({
            data: this.data.code,
            success: function () {
                self.setData({ copied: true });
            },
        });
    },

    onShareAppMessage() {
        return {
            title: this.data.myNickname + ' 邀请你玩双人扑克，房间号 ' + this.data.code,
            path: '/pages/game/game?code=' + this.data.code + '&invite=1',
        };
    },

    onProfile() {
        wx.navigateTo({ url: '/pages/profile/profile' });
    },

    onTestSound() {
        sound.unlock();
        sound.preload();
        sound.play('turn');
        wx.showToast({ title: '叮咚～听到声音了吗？无声请查手机媒体音量', icon: 'none', duration: 2500 });
    },

    onLeave() {
        wx.navigateBack({
            fail: function () {
                wx.reLaunch({ url: '/pages/index/index' });
            },
        });
    },
});
