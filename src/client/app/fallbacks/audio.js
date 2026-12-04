// FALLBACK AUDIO — used only while `src/client/audio/**` (owned by `audio`) is absent. A small
// oscillator synth that answers the same cue names as the real module (unknown names are
// ignored, never thrown), unlocks on the first gesture and never throws when audio is missing.

const CUES = {
  hit_light: [220, 60, 0.14, 'square', 0.1], hit_heavy: [140, 40, 0.22, 'square', 0.14], hit_confirm: [660, 990, 0.08, 'triangle', 0.07],
  ko_health: [420, 40, 0.6, 'sawtooth', 0.1], ko_ringout: [520, 60, 0.5, 'sawtooth', 0.1],
  stock_lost: [300, 120, 0.3, 'triangle', 0.09], eliminated: [200, 60, 0.5, 'sawtooth', 0.1], respawn: [400, 800, 0.2, 'sine', 0.08],
  pickup: [600, 900, 0.1, 'sine', 0.09], item_spawn: [700, 500, 0.08, 'sine', 0.05],
  item_use_bat: [520, 240, 0.07, 'triangle', 0.06], item_use_hammer: [180, 60, 0.2, 'square', 0.1],
  item_use_blaster: [820, 300, 0.15, 'sawtooth', 0.05], item_use_bomb: [300, 200, 0.12, 'triangle', 0.06],
  item_use_heal: [500, 1000, 0.18, 'sine', 0.08], item_break: [260, 90, 0.2, 'square', 0.08],
  charge_start: [200, 400, 0.3, 'sine', 0.05], charge_ready: [880, 1320, 0.12, 'triangle', 0.08], charge_release: [500, 200, 0.14, 'triangle', 0.08],
  windup: [260, 340, 0.1, 'sine', 0.04], swing: [520, 240, 0.07, 'triangle', 0.05], swing_heavy: [240, 90, 0.16, 'triangle', 0.09],
  projectile_release: [820, 300, 0.15, 'sawtooth', 0.05], projectile_hit: [300, 120, 0.1, 'square', 0.08], projectile_expire: [400, 200, 0.08, 'sine', 0.04],
  jump: [300, 620, 0.12, 'sine', 0.08], double_jump: [420, 860, 0.12, 'sine', 0.08], land: [180, 90, 0.08, 'sine', 0.06], land_hard: [140, 50, 0.16, 'sine', 0.1],
  bomb_fuse: [900, 1200, 0.2, 'square', 0.04], explosion: [120, 30, 0.4, 'sine', 0.2],
  countdown: [440, 440, 0.1, 'triangle', 0.08], fight_start: [660, 990, 0.25, 'triangle', 0.1],
  match_end: [520, 260, 0.5, 'triangle', 0.1], match_draw: [300, 150, 0.5, 'triangle', 0.1],
  ui_move: [500, 560, 0.04, 'sine', 0.04], ui_select: [600, 900, 0.08, 'sine', 0.06], ui_back: [500, 300, 0.08, 'sine', 0.05],
  ui_deny: [200, 150, 0.12, 'square', 0.06], pause: [400, 300, 0.1, 'sine', 0.06],
};
const ALIASES = { hit: 'hit_light', ko: 'ko_health', item_use: 'item_use_bat' };
const TRACKS = ['menu', 'results', 'plains', 'towers', 'isles', 'citadel', 'neon', 'crystal', 'forge'];
const TRACK_NOTES = { menu: [262, 330, 392, 330], plains: [294, 370, 440, 370], results: [330, 262, 220, 262] };

export function createAudio(settings) {
  const hasWindow = typeof window !== 'undefined';
  const AC = hasWindow ? (window.AudioContext || window.webkitAudioContext) : null;
  let ac = null;
  let master = null;
  let musicGain = null;
  let sfxGain = null;
  let muted = false;
  let musicVol = 0.6;
  let sfxVol = 0.8;
  let musicTimer = null;
  let musicTrack = null;
  let step = 0;

  function readSettings() {
    const a = (settings && settings.audio) || (settings && settings.get ? settings.get().audio : null) || {};
    if (typeof a.music === 'number') musicVol = a.music;
    if (typeof a.sfx === 'number') sfxVol = a.sfx;
    if (typeof a.muted === 'boolean') muted = a.muted;
    if (master) { master.gain.value = muted ? 0 : 1; musicGain.gain.value = musicVol; sfxGain.gain.value = sfxVol; }
  }
  if (settings && typeof settings.onChange === 'function') settings.onChange(readSettings);
  readSettings();

  function unlock() {
    if (!AC) return false;
    try {
      if (!ac) {
        ac = new AC();
        master = ac.createGain();
        musicGain = ac.createGain();
        sfxGain = ac.createGain();
        musicGain.connect(master);
        sfxGain.connect(master);
        master.connect(ac.destination);
        readSettings();
      }
      if (ac.state === 'suspended') ac.resume();
      return true;
    } catch { return false; }
  }

  function tone(freqA, freqB, dur, type, vol, bus) {
    const t = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freqA, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, freqB), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(bus || sfxGain);
    o.start(t);
    o.stop(t + dur);
  }

  function play(name, opts = {}) {
    if (!ac || muted) return false;
    const key = CUES[name] ? name : ALIASES[name];
    if (!key) { console.debug('[audio] unknown cue', name); return false; }
    const c = CUES[key];
    try {
      const rate = opts.rate || 1;
      tone(c[0] * rate, c[1] * rate, opts.duration || c[2], c[3], (opts.volume ?? 1) * c[4]);
      if (name === 'ko' && opts.cause === 'ringout') tone(520, 60, 0.5, 'sawtooth', 0.1);
      if (name === 'hit' && opts.heavy) tone(140, 40, 0.22, 'square', 0.14);
      return true;
    } catch { return false; }
  }

  function startMusic(trackId) {
    stopMusic();
    if (!ac) { musicTrack = trackId; return; }
    const notes = TRACK_NOTES[trackId] || TRACK_NOTES.menu;
    musicTrack = trackId;
    step = 0;
    musicTimer = setInterval(() => {
      if (!ac || muted) return;
      const n = notes[step++ % notes.length];
      try { tone(n, n, 0.32, 'triangle', 0.05, musicGain); } catch { /* ignore */ }
    }, 360);
  }

  function stopMusic() {
    clearInterval(musicTimer);
    musicTimer = null;
    musicTrack = null;
  }

  const gesture = () => unlock();
  if (hasWindow) {
    for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'keydown']) window.addEventListener(ev, gesture, { capture: true });
  }

  return {
    unlock,
    play,
    setMuted(on) { muted = !!on; readSettings(); },
    setVolumes(v = {}) {
      if (typeof v.music === 'number') musicVol = v.music;
      if (typeof v.sfx === 'number') sfxVol = v.sfx;
      readSettings();
    },
    startMusic,
    stopMusic,
    setBounds() {},
    setListener() {},
    whenReady: async () => true,
    isUnlocked: () => !!ac && ac.state === 'running',
    isAvailable: () => !!AC,
    state: () => ({ unlocked: !!ac && ac.state === 'running', muted, musicVol, sfxVol, track: musicTrack }),
    cueNames: () => Object.keys(CUES),
    trackIds: () => TRACKS.slice(),
    dispose() {
      stopMusic();
      if (hasWindow) for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'keydown']) window.removeEventListener(ev, gesture, { capture: true });
      try { ac && ac.close(); } catch { /* ignore */ }
      ac = null;
    },
  };
}
