// ============================================================
// Audio: WebAudio-synthesized SFX + a random-order .ogg music
// playlist. Drop tracks into music/ (see music/README.md) and
// they get shuffled automatically. Volumes persist in
// localStorage and are wired to the pause-screen sliders.
// ============================================================
'use strict';

const AudioSys = {
  ctx: null,
  sfxGain: null,
  musicVol: 0.15,
  sfxVol: 0.8,
  muted: false,
  started: false,
  barkBuf: null, // real DaisyBork.ogg when present

  // Must be called from a user gesture (click / keypress).
  init() {
    if (this.started) return;
    this.started = true;
    try {
      this.musicVol = clamp(parseFloat(localStorage.getItem('dd_musicVol') ?? '0.15'), 0, 1);
      this.sfxVol = clamp(parseFloat(localStorage.getItem('dd_sfxVol') ?? '0.8'), 0, 1);
      this.muted = localStorage.getItem('dd_muted') === '1';
    } catch (e) { /* private mode etc. */ }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.muted ? 0 : this.sfxVol;
    this.sfxGain.connect(this.ctx.destination);
    this.loadBark();
    Music.load().then(() => Music.start());
  },

  // Real recorded bark from sfx/DaisyBork.ogg; synth fallback stays for
  // browsers/servers where the file is missing.
  async loadBark() {
    try {
      const r = await fetch('sfx/DaisyBork.ogg');
      if (!r.ok) return;
      this.barkBuf = await this.ctx.decodeAudioData(await r.arrayBuffer());
    } catch (e) { /* stay on synth barks */ }
  },

  setMusicVol(v) {
    this.musicVol = clamp(v, 0, 1);
    try { localStorage.setItem('dd_musicVol', String(this.musicVol)); } catch (e) {}
    Music.applyVolume();
  },
  setSfxVol(v) {
    this.sfxVol = clamp(v, 0, 1);
    try { localStorage.setItem('dd_sfxVol', String(this.sfxVol)); } catch (e) {}
    if (this.sfxGain) this.sfxGain.gain.value = this.muted ? 0 : this.sfxVol;
  },
  toggleMute() {
    this.muted = !this.muted;
    try { localStorage.setItem('dd_muted', this.muted ? '1' : '0'); } catch (e) {}
    if (this.sfxGain) this.sfxGain.gain.value = this.muted ? 0 : this.sfxVol;
    Music.applyVolume();
    return this.muted;
  },

  // ---------- synth helpers ----------
  tone(freq, type, dur, vol, when = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
  },

  noise(dur, vol, when = 0, filterFreq = 1200, type = 'bandpass') {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.sfxGain);
    src.start(t);
  },

  // ---------- game SFX ----------
  woof() {
    if (this.barkBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.barkBuf;
      src.playbackRate.value = 0.9 + Math.random() * 0.25; // slight variety per bark
      src.connect(this.sfxGain);
      src.start();
      return;
    }
    // three bark flavors so repeated barks don't feel robotic
    const v = Math.random();
    if (v < 0.34) this._bark(1.25, 0.10, 0.22);   // high yap
    else if (v < 0.75) this._bark(1.0, 0.14, 0.3); // medium woof
    else this._bark(0.78, 0.18, 0.32);            // deep chesty woof
  },

  // Layered bark: pitch-dropping square body through a lowpass (the
  // chesty thump), a growl sub-oscillator for roughness, and a
  // bandpassed noise snap for the consonant "p".
  _bark(pitchMul, dur, vol) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const p = (150 + Math.random() * 60) * pitchMul;

    const o = this.ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(p * 2.6, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, p * 0.55), t + dur * 0.7);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 950; lp.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(g); g.connect(this.sfxGain);
    o.start(t); o.stop(t + dur + 0.05);

    const o2 = this.ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.setValueAtTime(p * 1.3, t);
    o2.frequency.exponentialRampToValueAtTime(Math.max(30, p * 0.4), t + dur * 0.7);
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(vol * 0.5, t + 0.008);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.9);
    o2.connect(g2); g2.connect(this.sfxGain);
    o2.start(t); o2.stop(t + dur + 0.05);

    this.noise(0.05, vol * 0.6, 0, 750 + Math.random() * 300, 'bandpass');
  },
  sparkle() {
    this.tone(880, 'sine', 0.1, 0.16);
    this.tone(1320, 'sine', 0.1, 0.16, 0.06);
    this.tone(1760, 'sine', 0.14, 0.14, 0.12);
  },
  whoosh() { this.noise(0.25, 0.1, 0, 700, 'bandpass'); },
  crunch() {
    this.noise(0.05, 0.22, 0, 2500, 'highpass');
    this.noise(0.06, 0.18, 0.07, 1800, 'highpass');
    this.tone(300, 'square', 0.08, 0.12, 0.02, 180);
  },
  airSnag() {
    // bright rising arp for a mid-air treat catch
    const seq = [784, 988, 1319, 1568];
    seq.forEach((f, i) => this.tone(f, 'square', 0.09, 0.13, i * 0.05));
    this.tone(2093, 'sine', 0.18, 0.1, seq.length * 0.05);
  },
  salute() {
    // crisp three-note "thank you, good dog" for the cop jackpot
    this.tone(880, 'square', 0.09, 0.12);
    this.tone(1175, 'square', 0.12, 0.12, 0.08);
    this.tone(1568, 'triangle', 0.16, 0.1, 0.16);
  },
  scare() {
    this.tone(520, 'square', 0.16, 0.16, 0, 180);
    this.tone(760, 'triangle', 0.1, 0.1, 0.05, 300);
  },
  blip() { this.tone(660, 'square', 0.06, 0.12); },
  fanfare() {
    const seq = [523, 659, 784, 1047, 1319];
    seq.forEach((f, i) => this.tone(f, 'square', 0.16, 0.14, i * 0.11));
    this.tone(1568, 'square', 0.4, 0.12, seq.length * 0.11);
    this.tone(784, 'triangle', 0.4, 0.1, seq.length * 0.11);
  },
  sad() {
    const seq = [392, 330, 262];
    seq.forEach((f, i) => this.tone(f, 'triangle', 0.25, 0.14, i * 0.18));
  },
};

// ---------- music playlist ----------
const Music = {
  tracks: [],
  el: null,
  current: -1,
  _promise: null,

  load() {
    // idempotent: safe to call from both boot and first-gesture init
    if (!this._promise) this._promise = this._load();
    return this._promise;
  },

  async _load() {
    // Optional custom manifest: music/tracks.json -> ["a.ogg", ...]
    let files = null;
    try {
      const r = await fetch('music/tracks.json');
      if (r.ok) {
        const j = await r.json();
        if (Array.isArray(j)) files = j.map(f => 'music/' + String(f).replace(/^music\//, ''));
      }
    } catch (e) { /* no manifest - fall back to defaults */ }

    if (!files) {
      files = [];
      for (let i = 1; i <= 8; i++) files.push(`music/track${i}.ogg`);
    }

    // Keep only tracks that actually exist.
    const good = [];
    for (const f of files) {
      try {
        const r = await fetch(f, { method: 'GET' });
        if (r.ok) good.push(f);
      } catch (e) { /* offline / missing */ }
    }
    this.tracks = good;
  },

  get count() { return this.tracks.length; },

  applyVolume() {
    if (this.el) this.el.volume = this.mutedEffective() ? 0 : AudioSys.musicVol;
  },
  mutedEffective() { return AudioSys.muted; },

  playNext() {
    if (!this.tracks.length) return;
    let i = Math.floor(Math.random() * this.tracks.length);
    if (this.tracks.length > 1 && i === this.current) i = (i + 1) % this.tracks.length;
    this.current = i;
    if (!this.el) {
      this.el = new Audio();
      this.el.addEventListener('ended', () => this.playNext());
    }
    this.el.src = this.tracks[i];
    this.applyVolume();
    const p = this.el.play();
    if (p && p.catch) p.catch(() => { /* autoplay blocked until gesture */ });
  },

  start() {
    if (!this.tracks.length) return; // no tracks yet: game still fully playable
    if (this.current === -1) this.playNext();
    else { this.applyVolume(); const p = this.el.play(); if (p && p.catch) p.catch(() => {}); }
  },

  stop() { if (this.el) this.el.pause(); },
};