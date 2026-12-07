const store = require('../../utils/room-store');
const profileUtil = require('../../utils/profile');

function seatOf(room, uid) {
    if (room.owner_id === uid) return 1;
    if (room.player2_id === uid) return 2;
    return 0;
}

Page({
    data: {
        loading: true,
        errorMessage: '',
        nickname: '扑克玩家',
        avatar: '/assets/cards/lounge-avatar.jpg',
        wins: 0,
        losses: 0,
        rounds: 0,
        roomCount: 0,
        winRate: '0%',
        rooms: [],
    },

    async onShow() {
        await this.load();
    },

    onPullDownRefresh() {
        const self = this;
        this.load().then(function () { wx.stopPullDownRefresh(); });
    },

    async load() {
        this.setData({ loading: true, errorMessage: '' });
        const session = await getApp().ensureSession();
        if (session.error || !session.data) {
            this.setData({ loading: false, errorMessage: '登录已失效，请返回首页重新登录' });
            return;
        }
        this.myUid = session.data.user.id;
        const me = profileUtil.ensure(session);
        const res = await store.listMyRooms(this.myUid);
        if (res.error) {
            this.setData({ loading: false, errorMessage: res.error.message });
            return;
        }

        let wins = 0;
        let losses = 0;
        const rooms = [];
        (res.data || []).forEach((room) => {
            const seat = seatOf(room, this.myUid);
            if (!seat) return;
            const state = room.state || {};
            const results = state.results || [];
            let roomWins = 0;
            let roomLosses = 0;
            if (state.wins && (Number(state.wins[1]) || Number(state.wins[2]))) {
                roomWins = Number(state.wins[seat]) || 0;
                roomLosses = Number(state.wins[seat === 1 ? 2 : 1]) || 0;
            } else if (results.length) {
                results.forEach(function (item) {
                    if (item.winner === seat) roomWins++;
                    else roomLosses++;
                });
            } else if (state.status === 'finished' && state.winner) {
                if (state.winner === seat) roomWins++;
                else roomLosses++;
            }
            wins += roomWins;
            losses += roomLosses;
            rooms.push({
                code: room.code,
                myWins: roomWins,
                myLosses: roomLosses,
                round: state.round || 1,
                status: state.status === 'finished' ? '已结束' : (state.status === 'waiting' ? '等待中' : '进行中'),
            });
        });
        rooms.sort(function (a, b) { return b.round - a.round; });
        const rounds = wins + losses;
        this.setData({
            loading: false,
            nickname: me.nickname || '扑克玩家',
            avatar: me.avatar || '/assets/cards/lounge-avatar.jpg',
            wins: wins,
            losses: losses,
            rounds: rounds,
            roomCount: rooms.length,
            winRate: rounds ? Math.round(wins * 100 / rounds) + '%' : '0%',
            rooms: rooms,
        });
    },

    onBack() {
        wx.navigateBack({
            fail: function () { wx.reLaunch({ url: '/pages/index/index' }); },
        });
    },
});
