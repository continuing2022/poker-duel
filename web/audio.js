(function () {
    const musicVolume = 0.33;

    globalThis.createTableAudio = function () {
        const music = new Audio('assets/sounds/lounge.m4a');
        const effects = new Map();
        let restoringVolume;
        let turnPrimed = false;
        let priming = false;
        music.loop = true;
        music.volume = musicVolume;

        function effect(name) {
            if (!effects.has(name)) {
                const track = new Audio('assets/sounds/' + name + '.m4a');
                track.volume = name === 'turn' ? 0.92 : (name === 'select' ? 0.35 : 0.7);
                effects.set(name, track);
            }
            return effects.get(name);
        }

        function restoreMusicVolume() {
            clearTimeout(restoringVolume);
            music.volume = musicVolume;
        }

        function prepareTurn() {
            if (turnPrimed || priming) return;
            const track = effect('turn');
            priming = true;
            track.muted = true;
            track.play().then(() => {
                turnPrimed = true;
                if (priming) {
                    track.pause();
                    track.currentTime = 0;
                }
            }).catch(() => {}).finally(() => {
                track.muted = false;
                priming = false;
            });
        }

        function play(name) {
            if (document.hidden) return;
            const track = effect(name);
            if (name === 'turn') {
                priming = false;
                track.muted = false;
                if (!music.paused) {
                    clearTimeout(restoringVolume);
                    music.volume = 0.11;
                    restoringVolume = setTimeout(restoreMusicVolume, 520);
                }
            }
            track.currentTime = 0;
            track.play().then(() => {
                if (name === 'turn') turnPrimed = true;
            }).catch(() => {});
        }

        function setMusic(enabled) {
            if (enabled && !document.hidden) {
                if (music.paused) music.play().catch(() => {});
            } else {
                music.pause();
                restoreMusicVolume();
            }
        }

        function stopEffects() {
            effects.forEach((track) => track.pause());
            restoreMusicVolume();
        }

        return { play, setMusic, prepareTurn, stopEffects };
    };
})();
