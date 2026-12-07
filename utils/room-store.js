const { cloud } = require('./cloud');

const TABLE = 'poker_rooms';

function makeError(message, code) {
    return { data: null, error: { message: message, code: code || 'CLIENT_EXCEPTION' } };
}

function normalize(error) {
    if (!error) return null;
    if (error.code === '42P01') return { message: '房间表尚未创建，请联系应用维护者', code: error.code };
    if (error.code === '42501') return { message: '没有权限访问该房间', code: error.code };
    if (error.code === '23505') return { message: '房间号已存在，请换一个', code: error.code };
    return { message: error.message || '云数据请求失败', code: error.code };
}

async function getRoom(code) {
    try {
        const res = await cloud.database.from(TABLE).select('*').eq('code', code).maybeSingle();
        if (res.error) return makeError(normalize(res.error).message, res.error.code);
        return { data: res.data, error: null };
    } catch (e) {
        return makeError('网络连接失败，请稍后重试', 'NETWORK');
    }
}

async function createRoom(code, state, profile) {
    try {
        const res = await cloud.database.from(TABLE).insert({
            code: code,
            state: state,
            version: 1,
            owner_profile: profile || null,
        }).select();
        if (res.error) return makeError(normalize(res.error).message, res.error.code);
        return { data: res.data && res.data[0], error: null };
    } catch (e) {
        return makeError('网络连接失败，请稍后重试', 'NETWORK');
    }
}

// 个人中心：取出该用户参与过的所有房间（两列分别查，避免依赖 or 查询语法）。
async function listMyRooms(uid) {
    try {
        const asOwner = await cloud.database.from(TABLE).select('*').eq('owner_id', uid);
        if (asOwner.error) return makeError(normalize(asOwner.error).message, asOwner.error.code);
        const asPlayer2 = await cloud.database.from(TABLE).select('*').eq('player2_id', uid);
        if (asPlayer2.error) return makeError(normalize(asPlayer2.error).message, asPlayer2.error.code);
        const merged = {};
        (asOwner.data || []).forEach(function (row) { merged[row.code] = row; });
        (asPlayer2.data || []).forEach(function (row) { merged[row.code] = row; });
        return { data: Object.keys(merged).map(function (code) { return merged[code]; }), error: null };
    } catch (e) {
        return makeError('网络连接失败，请稍后重试', 'NETWORK');
    }
}

// 乐观锁更新：只有 version 匹配时写入，避免双方同时操作覆盖。
async function updateRoom(code, version, patch) {
    try {
        const payload = Object.assign({}, patch, { version: version + 1 });
        const res = await cloud.database.from(TABLE)
            .update(payload)
            .eq('code', code)
            .eq('version', version)
            .select();
        if (res.error) return makeError(normalize(res.error).message, res.error.code);
        if (!res.data || res.data.length === 0) {
            return makeError('牌局已被另一位玩家更新，请稍候重试', 'VERSION_CONFLICT');
        }
        return { data: res.data[0], error: null };
    } catch (e) {
        return makeError('网络连接失败，请稍后重试', 'NETWORK');
    }
}

async function deleteRoom(code) {
    try {
        const res = await cloud.database.from(TABLE).delete().eq('code', code).select();
        if (res.error) return makeError(normalize(res.error).message, res.error.code);
        return { data: res.data, error: null };
    } catch (e) {
        return makeError('网络连接失败，请稍后重试', 'NETWORK');
    }
}

// 六位纯数字房间号，首位不为 0，便于口头报号与输入。
function generateCode() {
    let result = String(1 + Math.floor(Math.random() * 9));
    for (let i = 1; i < 6; i++) {
        result += String(Math.floor(Math.random() * 10));
    }
    return result;
}

module.exports = {
    getRoom: getRoom,
    createRoom: createRoom,
    listMyRooms: listMyRooms,
    updateRoom: updateRoom,
    deleteRoom: deleteRoom,
    generateCode: generateCode,
};
