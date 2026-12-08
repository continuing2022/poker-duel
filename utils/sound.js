const effects = ['select', 'deal', 'play', 'pass', 'turn', 'bomb', 'win', 'lose'];
const fallback = ['play', 'pass', 'turn'];
const tracks = {};
const key = 'poker_audio';
const musicVolume = 0.33;
let settings;
let tableVisible = false;
let activated = false;
let music = null;
let musicTimer;

function preferences() {
    if (!settings) {
        try {
            settings = Object.assign({ music: true, effects: true }, wx.getStorageSync(key) || {});
        } catch (error) {
            settings = { music: true, effects: true };
        }
    }
    return Object.assign({}, settings);
}

function createTrack(name, volume, loop) {
    try {
        const track = wx.createInnerAudioContext();
        track.volume = volume;
        track.loop = loop;
        track.obeyMuteSwitch = true;
        track.onError(function () {
            if (fallback.indexOf(name) >= 0 && !track.src.endsWith('.wav')) {
                track.src = '/assets/sounds/' + name + '.wav';
                if (tableVisible && preferences().effects) track.play();
            }
        });
        track.src = '/assets/sounds/' + name + '.m4a';
        return track;
    } catch (error) {
        return null;
    }
}

function syncMusic() {
    const enabled = tableVisible && activated && preferences().music;
    if (enabled && !music) music = createTrack('lounge', musicVolume, true);
    if (!music) return;
    if (enabled) music.play();
    else music.pause();
}

function restoreMusicVolume() {
    clearTimeout(musicTimer);
    if (music) music.volume = musicVolume;
}

function unlock() {
    const wasActivated = activated;
    activated = true;
    if (!wasActivated) syncMusic();
}

function enter() {
    tableVisible = true;
    syncMusic();
}

function leave() {
    tableVisible = false;
    restoreMusicVolume();
    syncMusic();
    Object.keys(tracks).forEach(function (name) { tracks[name].stop(); });
}

function setPreference(name, enabled) {
    preferences();
    settings[name] = enabled;
    try { wx.setStorageSync(key, settings); } catch (error) { /* 用本次会话内的设置继续。 */ }
    if (name === 'music') syncMusic();
    if (name === 'effects' && !enabled) {
        restoreMusicVolume();
        Object.keys(tracks).forEach(function (type) { tracks[type].stop(); });
    }
    return preferences();
}

function play(name) {
    if (!tableVisible || !preferences().effects || effects.indexOf(name) === -1) return;
    const volume = name === 'turn' ? 0.92 : (name === 'select' ? 0.35 : 0.7);
    const track = tracks[name] || createTrack(name, volume, false);
    if (!track) return;
    tracks[name] = track;
    if (!track.paused) track.seek(0);
    track.play();
    if (name === 'turn' && music && preferences().music) {
        clearTimeout(musicTimer);
        music.volume = 0.11;
        musicTimer = setTimeout(restoreMusicVolume, 520);
    }
}

module.exports = { enter, leave, unlock, play, preferences, setPreference };
