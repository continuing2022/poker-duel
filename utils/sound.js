// 牌桌音效：预加载 + 微信解锁 + 失败重试，兼容真机。
// m4a 体积小、真机兼容性好；wav 作为兜底。
const FILES = {
    play: ['/assets/sounds/play.m4a', '/assets/sounds/play.wav'],
    pass: ['/assets/sounds/pass.m4a', '/assets/sounds/pass.wav'],
    turn: ['/assets/sounds/turn.m4a', '/assets/sounds/turn.wav'],
    unlock: ['/assets/sounds/unlock.m4a', '/assets/sounds/unlock.wav'],
};

const TYPES = ['play', 'pass', 'turn'];
const entries = {};
const queues = {};

let unlocked = false;
let lastError = '';
let unlockCtx = null;

function safe(fn) {
    try { return fn(); } catch (e) { lastError = String(e && e.message || e); return null; }
}

// iOS 要求首次音频播放发生在用户手势中。首页/牌桌任意触摸时调用一次即可解锁。
function unlock() {
    if (unlocked) return;
    unlocked = true;
    safe(function () {
        unlockCtx = wx.createInnerAudioContext();
        unlockCtx.src = FILES.unlock[0];
        unlockCtx.volume = 0.01;
        unlockCtx.obeyMuteSwitch = false;
        unlockCtx.play();
        unlockCtx.onError(function () {
            // 解锁音频加载失败不阻塞游戏，正式音效会再试一次。
            unlocked = false;
        });
    });
}

function flush(type) {
    const list = queues[type] || [];
    queues[type] = [];
    list.forEach(function (task) { task(); });
}

function ensure(type) {
    if (entries[type]) return entries[type];
    const sources = FILES[type] || [];
    const entry = { ctx: null, ready: false, sourceIndex: 0, error: '', loadTimer: null };
    entries[type] = entry;

    const ctx = safe(function () { return wx.createInnerAudioContext(); });
    if (!ctx) return entry;
    entry.ctx = ctx;
    ctx.obeyMuteSwitch = false;
    ctx.volume = 1;
    ctx.src = sources[entry.sourceIndex];

    ctx.onCanplay(function () {
        entry.ready = true;
        entry.error = '';
        flush(type);
    });
    ctx.onError(function (err) {
        entry.ready = false;
        entry.error = String((err && err.errMsg) || err || '音频加载失败');
        lastError = entry.error;
        if (entry.sourceIndex < sources.length - 1) {
            entry.sourceIndex += 1;
            safe(function () {
                ctx.src = sources[entry.sourceIndex];
                ctx.load();
            });
        }
    });
    ctx.onEnded(function () { /* 短音效播完即释放实例状态 */ });

    safe(function () { ctx.load(); });
    // 兜底：部分机型不触发 onCanplay，超时后仍尝试播放一次。
    entry.loadTimer = setTimeout(function () {
        if (!entry.ready) { entry.ready = true; flush(type); }
    }, 800);
    return entry;
}

function emit(type, entry, attempt) {
    if (!entry || !entry.ctx) return false;
    if (!entry.ready) {
        if (!queues[type]) queues[type] = [];
        queues[type].push(function () { emit(type, entry, attempt); });
        return false;
    }
    const ctx = entry.ctx;
    try {
        // 首次播放不调用 stop：部分 iOS 机型 stop 后再 play 会静音。
        if (ctx.paused === false) {
            try { ctx.seek(0); } catch (e2) { ctx.stop(); }
        }
        ctx.play();
        lastError = '';
        return true;
    } catch (e) {
        lastError = String(e && e.message || e);
        if (attempt < 1) {
            reset(type);
            const next = ensure(type);
            setTimeout(function () { emit(type, next, attempt + 1); }, 80);
        }
        return false;
    }
}

function play(type) {
    if (!FILES[type]) return false;
    // 在用户手势的同步调用栈里尝试解锁（出牌、不出按钮都满足）。
    if (!unlocked) unlock();
    const entry = ensure(type);
    if (entry.ready) return emit(type, entry, 0);
    // 尚未加载完成时排队，加载好自动播放。
    if (!queues[type]) queues[type] = [];
    queues[type].push(function () { emit(type, entry, 0); });
    return false;
}

function reset(type) {
    const entry = entries[type];
    if (!entry) return;
    if (entry.loadTimer) clearTimeout(entry.loadTimer);
    safe(function () {
        if (entry.ctx) {
            entry.ctx.stop();
            entry.ctx.destroy();
        }
    });
    delete entries[type];
}

function preload() {
    TYPES.forEach(function (type) { ensure(type); });
}

function test() {
    lastError = '';
    unlock();
    play('turn');
    return {
        ok: !lastError,
        error: lastError,
        ready: Object.keys(entries).map(function (type) {
            return type + ':' + (entries[type].ready ? 'ok' : (entries[type].error || 'loading'));
        }).join(' '),
    };
}

function status() {
    return { unlocked: unlocked, lastError: lastError };
}

module.exports = {
    play: play,
    unlock: unlock,
    preload: preload,
    test: test,
    status: status,
};
