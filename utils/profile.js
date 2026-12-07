// 玩家资料：只用云登录会话里已有的资料，没有就用默认昵称头像，不弹任何授权。
const KEY = 'poker_profile';

function read() {
    try {
        return wx.getStorageSync(KEY) || null;
    } catch (e) {
        return null;
    }
}

function save(profile) {
    try {
        wx.setStorageSync(KEY, profile);
    } catch (e) {
        // 存储失败不影响游戏。
    }
}

function fromSession(session) {
    const user = session && session.data && session.data.user;
    if (!user) return null;
    const nickname = user.name || user.nickname || user.nickName || '';
    const avatar = user.avatarUrl || user.avatar_url || user.avatar || '';
    if (!nickname && !avatar) return null;
    return { nickname: nickname, avatar: avatar };
}

function isGeneric(profile) {
    if (!profile) return true;
    const nickname = profile.nickname || '';
    const avatar = profile.avatar || '';
    if (!nickname || nickname === '微信用户' || nickname === 'anonymous') return true;
    if (!avatar || avatar.indexOf('default') >= 0 || avatar.indexOf('gray') >= 0) return true;
    return false;
}

// 静默取资料：云会话优先，其次本机缓存，最后默认值。不会调用任何授权接口。
function ensure(session) {
    const local = read() || { nickname: '', avatar: '' };
    const cloud = fromSession(session);
    if (cloud && !isGeneric(cloud)) {
        save(cloud);
        return cloud;
    }
    return local;
}

function silent() {
    return Promise.resolve(read());
}

module.exports = {
    read: read,
    save: save,
    fromSession: fromSession,
    ensure: ensure,
    isGeneric: isGeneric,
    silent: silent,
};
