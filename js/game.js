// ============================================================
// Game loop, states, input (keyboard + mouse + gamepad),
// HUD and overlays. Internal 480x270 canvas upscaled crisp.
// ============================================================
'use strict';

const ROUND_TIME = 90;
const TARGET_SCORE = 300;

// The menu's readability treatment: translucent ink panel behind centered
// text, shared by the title screen and both end cards (no drop-shadow glyphs).
function panelText(ctx, str, cx, y, scale = 1, color) {
  const w = textWidth(str, scale), h = 7 * scale;
  ctx.globalAlpha = 0.55;
  px(ctx, Math.round(cx - w / 2) - 5, y - 3, w + 10, h + 6, PAL.ink);
  ctx.globalAlpha = 1;
  drawTextC(ctx, str, cx, y, color || PAL.paper, scale, null);
}

const Game = {
  state: 'title', // title | play | pause | end
  t: 0,
  score: 0,
  combo: 0,
  comboT: 0,
  timeLeft: ROUND_TIME,
  barkCooldown: 0,

  daisy: null, owner: null,
  peds: [], butterflies: [], treats: [], cars: [],

  pedTimer: 1.2, bfTimer: 0, carTimer: 5, treatTimer: 3.5,
  heartTimer: 0, confettiTimer: 0, winT: 0, flashT: 0,
  won: false,
  theme: 'sunny', // sunny | snowy level
  titleSel: 0,

  keys: new Set(),
  _heldOnce: new Set(),
  barkQueued: false,
  prev: { jump: false, bark: false, pause: false, restart: false },
  padPrev: {},
  padConnected: false,
  errorMsg: null,
  shotMode: null,

  canvas: null, ctx: null,

  // ---------------- setup ----------------
  init() {
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    window.addEventListener('error', e => { this.errorMsg = String(e.message); });

    // level theme: remembered choice, or ?theme=snowy for screenshots
    const params = new URLSearchParams(location.search);
    this.shotMode = params.get('shot');
    if (params.get('theme') === 'snowy') { this.theme = 'snowy'; this.titleSel = 1; }
    else {
      try {
        if (localStorage.getItem('dd_theme') === 'snowy') { this.theme = 'snowy'; this.titleSel = 1; }
      } catch (e) {}
    }
    World.theme = this.theme;
    World.init();
    this.resetScene();
    Music.load(); // prefetch track list so the title can report it pre-gesture
    this.bindInput();
    this.initUI();
    this.fit();
    window.addEventListener('resize', () => this.fit());

    if (this.shotMode) { this.setupShot(this.shotMode); this.render(); return; }

    let last = performance.now();
    const frame = now => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      this.update(dt);
      this.render();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  },

  resetScene() {
    this.daisy = new Daisy();
    this.owner = new Owner();
    this.peds = []; this.treats = []; this.cars = [];
    this.butterflies = [];
    for (let i = 0; i < 3; i++) this.spawnButterfly(); // start with three, spawn in over time
    Particles.list = []; Popups.list = [];
    this.score = 0; this.combo = 0; this.comboT = 0;
    this.timeLeft = ROUND_TIME; this.barkCooldown = 0;
    this.pedTimer = 1.2; this.bfTimer = 5; this.carTimer = 5; this.treatTimer = 3.5;
    this.won = false;
  },

  spawnButterfly() {
    const zone = Math.random();
    let x, y;
    if (zone < 0.45) { x = 16 + Math.random() * 70; y = 172 + Math.random() * 38; }   // low: normal jump
    else if (zone < 0.8) { x = 100 + Math.random() * 290; y = 168 + Math.random() * 42; } // low-mid spread
    else { x = 60 + Math.random() * 330; y = 105 + Math.random() * 45; }               // high: boosted jump only
    this.butterflies.push(new Butterfly(x, y));
  },

  // ---------------- input ----------------
  bindInput() {
    window.addEventListener('keydown', e => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      AudioSys.init();
      const edge = code => !this._heldOnce.has(code) && (this._heldOnce.add(code), true);
      if (edge(e.code)) {
        if (e.code === 'KeyM') AudioSys.toggleMute();
        if (e.code === 'KeyP' || e.code === 'Escape') this.togglePause();
        if (e.code === 'KeyR') this.restart();
        if (this.state === 'title') {
          if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.setTitleSel(0);
          else if (e.code === 'ArrowRight' || e.code === 'KeyD') this.setTitleSel(1);
          else if (e.code === 'Digit1' || e.code === 'Numpad1') this.startGame('sunny');
          else if (e.code === 'Digit2' || e.code === 'Numpad2') this.startGame('snowy');
          else this.startGame();
        }
        if (this.state === 'end' && e.code === 'KeyT') this.toTitle();
      }
    });
    window.addEventListener('keyup', e => {
      this.keys.delete(e.code);
      if (this._heldOnce) this._heldOnce.delete(e.code);
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      AudioSys.init();
      if (this.state === 'title') {
        // clicking a level card picks that level directly
        const r = this.canvas.getBoundingClientRect();
        const mx = (e.clientX - r.left) * (VW / r.width);
        const my = (e.clientY - r.top) * (VH / r.height);
        for (const c of this._cardRects || []) {
          if (mx >= c.x && mx <= c.x + c.w && my >= c.y && my <= c.y + c.h) {
            this.startGame(c.theme);
            return;
          }
        }
        this.startGame();
      }
      else if (this.state === 'play') this.barkQueued = true;
      else if (this.state === 'end') this.restart();
    });
    window.addEventListener('gamepadconnected', () => { this.padConnected = true; });
    window.addEventListener('gamepaddisconnected', () => { this.padConnected = false; });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'play') this.togglePause();
    });
  },

  readInput() {
    const k = this.keys;
    const input = {
      left: k.has('ArrowLeft') || k.has('KeyA'),
      right: k.has('ArrowRight') || k.has('KeyD'),
      up: k.has('ArrowUp') || k.has('KeyW'),
      down: k.has('ArrowDown') || k.has('KeyS'),
      jumpHeld: k.has('Space'),
      jumpPressed: false, barkPressed: false,
    };
    // keyboard edges handled via held-once set in keydown; emulate edges here:
    if (input.jumpHeld && !this._prevJumpHeld) input.jumpPressed = true;
    this._prevJumpHeld = input.jumpHeld;

    // gamepad merge
    const gp = this.firstPad();
    if (gp) {
      this.padConnected = true;
      const ax = gp.axes[0] || 0;
      const ay = gp.axes[1] || 0;
      if (ax < -0.35 || (gp.buttons[14] && gp.buttons[14].pressed)) input.left = true;
      if (ax > 0.35 || (gp.buttons[15] && gp.buttons[15].pressed)) input.right = true;
      if (ay < -0.35 || (gp.buttons[12] && gp.buttons[12].pressed)) input.up = true;
      if (ay > 0.35 || (gp.buttons[13] && gp.buttons[13].pressed)) input.down = true;
      const jump = gp.buttons[0] && gp.buttons[0].pressed;
      if (jump) input.jumpHeld = true; // level-hold: variable jump height works on pad too
      if (jump && !this.padPrev.jump) input.jumpPressed = true;
      this.padPrev.jump = jump;
      const bark = (gp.buttons[1] && gp.buttons[1].pressed) || (gp.buttons[2] && gp.buttons[2].pressed) ||
        (gp.buttons[3] && gp.buttons[3].pressed);
      if (bark && !this.padPrev.bark) { input.barkPressed = true; this.barkQueued = true; }
      this.padPrev.bark = bark;
      if (this.state === 'title') {
        const tl = ax < -0.5, tr2 = ax > 0.5;
        if (tl && !this.padPrev.tL) this.setTitleSel(0);
        if (tr2 && !this.padPrev.tR) this.setTitleSel(1);
        this.padPrev.tL = tl; this.padPrev.tR = tr2;
      }
      const anyA = jump || bark;
      if (anyA && this.state === 'title') this.startGame();
    }
    return input;
  },

  firstPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  },

  // Meta buttons polled even while paused / on the end screen, where the
  // main input loop never runs: Start or Back resumes / restarts.
  pollPadMeta() {
    const gp = this.firstPad();
    if (!gp) return;
    const meta = (gp.buttons[9] && gp.buttons[9].pressed) || (gp.buttons[8] && gp.buttons[8].pressed);
    if (meta && !this.padPrev.meta) {
      if (this.state === 'pause') this.togglePause();
      else if (this.state === 'end') this.restart();
    }
    this.padPrev.meta = meta;
  },

  rumble(ms, mag) {
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads) {
        if (p && p.vibrationActuator) {
          p.vibrationActuator.playEffect('dual-rumble', {
            duration: ms, strongMagnitude: mag, weakMagnitude: mag * 0.6,
          });
        }
      }
    } catch (e) { /* no rumble support */ }
  },

  // ---------------- state transitions ----------------
  startGame(themeArg) {
    if (this.state !== 'title') return;
    const th = themeArg || (this.titleSel === 1 ? 'snowy' : 'sunny');
    this.theme = th;
    try { localStorage.setItem('dd_theme', th); } catch (e) {}
    if (World.theme !== th) { World.theme = th; World.init(); }
    this.resetScene(); // respawn so flyers/peds wear the right theme's colors
    this.state = 'play';
    AudioSys.init();
    Music.start();
  },

  // Level cards on the title: switching re-renders the world behind the menu.
  setTitleSel(i) {
    if (this.titleSel === i) return;
    this.titleSel = i;
    const th = i === 1 ? 'snowy' : 'sunny';
    if (World.theme !== th) { World.theme = th; World.init(); this.resetScene(); }
    if (AudioSys.ctx) AudioSys.blip();
  },

  togglePause() {
    if (this.state === 'play') { this.state = 'pause'; this.showUI(true); }
    else if (this.state === 'pause') { this.state = 'play'; this.showUI(false); }
  },

  restart() {
    if (this.state === 'title') return;
    this.resetScene();
    this.state = 'play';
    this.showUI(false);
  },

  // Back to the level-select screen (T on the end screens).
  toTitle() {
    this.state = 'title';
    this.showUI(false);
    this.resetScene();
  },

  showUI(show) {
    const el = document.getElementById('ui');
    if (el) el.classList.toggle('hidden', !show);
  },

  initUI() {
    const vm = document.getElementById('volMusic');
    const vs = document.getElementById('volSfx');
    if (!vm || !vs) return;
    vm.value = Math.round(AudioSys.musicVol * 100);
    vs.value = Math.round(AudioSys.sfxVol * 100);
    vm.addEventListener('input', () => AudioSys.setMusicVol(vm.value / 100));
    vs.addEventListener('input', () => { AudioSys.setSfxVol(vs.value / 100); AudioSys.blip(); });
    document.getElementById('btnResume').addEventListener('click', () => this.togglePause());
    document.getElementById('btnRestart').addEventListener('click', () => this.restart());
  },

  // ---------------- gameplay actions ----------------
  doBark() {
    this.barkCooldown = 0.55;
    this.daisy.barkT = 0.3;
    const m = this.daisy.mouthPos();
    Particles.ring(m.x, m.y);
    AudioSys.woof();
    this.rumble(90, 0.35);
    for (const p of this.peds) {
      if (p.state === 'flee') continue;
      const d = Math.hypot(p.x - m.x, (LAYOUT.walkY - 10) - m.y);
      if (d >= 55) continue; // reach trimmed a third: combos take intent now
      if (p.type === 'mail') {
        // never bark at the mail carrier: meter hit + owner scolding
        if (!p.scare()) continue;
        this.score = Math.max(0, this.score - 30);
        this.combo = 0; this.comboT = 0;
        Popups.add(p.x, LAYOUT.walkY - 26, '-30', PAL.hydrant);
        AudioSys.scare();
        this.owner.yell();
      } else if (p.type === 'cop') {
        p.barks++;
        if (p.barks <= 2) {
          // two salutes tolerated, each a jackpot
          p.salute(m.x < p.x ? -1 : 1);
          this.combo++;
          this.comboT = 5;
          const mult = Math.min(this.combo, 4);
          const pts = p.pts * mult;
          this.score += pts;
          Popups.add(p.x, LAYOUT.walkY - 30, '+' + pts + (p.barks === 1 ? ' NICE DOG!' : ' AGAIN!'), PAL.sunMid);
          Particles.sparkleBurst(p.x, LAYOUT.walkY - 22);
          AudioSys.salute();
          this.rumble(60, 0.25);
        } else if (p.scare()) {
          // third bark: the officer loses composure and runs — biggest bonus
          this.combo++;
          this.comboT = 5;
          const mult = Math.min(this.combo, 4);
          const pts = 80 * mult;
          this.score += pts;
          Popups.add(p.x, LAYOUT.walkY - 30, '+' + pts + ' OFFICER DOWN!', PAL.sunMid);
          Particles.sparkleBurst(p.x, LAYOUT.walkY - 22);
          for (let i = 0; i < 6; i++) {
            Particles.confetti(p.x + (Math.random() - 0.5) * 22, LAYOUT.walkY - 18);
          }
          AudioSys.scare();
          this.rumble(90, 0.4);
        } else {
          p.barks--; // already gone, no pay
        }
      } else {
        if (!p.scare()) continue;
        this.combo++;
        this.comboT = 5;
        const mult = Math.min(this.combo, 4);
        const pts = p.pts * mult;
        this.score += pts;
        Popups.add(p.x, LAYOUT.walkY - 26, '+' + pts, PAL.sunMid);
        AudioSys.scare();
      }
    }
  },

  releaseTreat(hx, hy, targetX) {
    const T = 1.05;
    const vx = (targetX - hx) / T;
    const vy = ((LAYOUT.groundY - 2) - hy - 0.5 * GRAV * T * T) / T;
    this.treats.push(new Treat(hx, hy, vx, vy));
    AudioSys.whoosh();
  },

  endRound() {
    this.won = this.score >= TARGET_SCORE;
    this.state = 'end';
    this.winT = 0;
    if (this.won) {
      this.daisy.sit = true;
      this.daisy.x = 230; this.daisy.y = LAYOUT.groundY; this.daisy.vx = 0;
      this.daisy.baseY = LAYOUT.groundY;
      this.daisy.facing = 1; // always face the cone and her owner
      this.owner.startPet(this.daisy);
      AudioSys.fanfare();
    } else {
      AudioSys.sad();
    }
  },

  // ---------------- update ----------------
  update(dt) {
    if (this.state === 'pause') { this.pollPadMeta(); return; }
    this.t += dt;
    Particles.update(dt);
    Popups.update(dt);

    if (this.state === 'title') {
      this.readInput(); // poll pads so a gamepad button can start the game
      this.barkQueued = false;
      this.daisy.update(dt, {});
      for (const b of this.butterflies) b.update(dt, this.t, this.daisy);
      for (const c of this.cars) c.update(dt);
      if (Math.random() < dt * 0.06) this.cars.push(new Car());
      this.cars = this.cars.filter(c => !c.gone);
      return;
    }

    if (this.state === 'end') {
      this.pollPadMeta();
      if (this.won) {
        this.winT += dt;
        this.owner.update(dt, this);
        this.heartTimer -= dt;
        if (this.heartTimer <= 0) {
          this.heartTimer = 0.35;
          Particles.heart(this.daisy.x + 4, this.daisy.y - 24);
        }
        this.confettiTimer -= dt;
        if (this.confettiTimer <= 0) {
          this.confettiTimer = 0.1;
          // fall through the zoom window, not off-screen elsewhere
          Particles.confetti(this.daisy.x + (Math.random() - 0.5) * 150,
            this.daisy.y - 80 - Math.random() * 40);
        }
      }
      return;
    }

    // --- playing ---
    const input = this.readInput();
    if (this.barkQueued || input.barkPressed) {
      this.barkQueued = false;
      if (this.barkCooldown <= 0) this.doBark();
    }
    this.barkCooldown -= dt;

    // variable jump height
    if (!input.jumpHeld && this.daisy.vy < -80 && !this.daisy.jumpCut) {
      this.daisy.vy *= 0.5;
      this.daisy.jumpCut = true;
    }
    if (this.daisy.onGround) this.daisy.jumpCut = false;

    this.daisy.update(dt, input);

    // spawning & pacing ramps up over the round
    const progress = 1 - this.timeLeft / ROUND_TIME;
    this.pedTimer -= dt;
    // the crowd thickens as the clock runs down
    const cap = 2 + Math.floor(progress * 4);
    if (this.pedTimer <= 0 && this.peds.length < cap) {
      this.peds.push(new Pedestrian());
      this.pedTimer = Math.max(1.5, 5.2 - progress * 3.7);
    }
    this.bfTimer -= dt;
    // population grows as the round heats up
    const bcap = 4 + Math.floor(progress * 2);
    if (this.bfTimer <= 0 && this.butterflies.length < bcap) {
      this.spawnButterfly();
      this.bfTimer = 6.5;
    }
    this.carTimer -= dt;
    if (this.carTimer <= 0) {
      this.cars.push(new Car());
      this.carTimer = 12 + Math.random() * 9;
    }
    this.treatTimer -= dt;
    if (this.treatTimer <= 0) {
      this.owner.startThrow(60 + Math.random() * 330);
      this.treatTimer = 8 + Math.random() * 4;
    }

    // entity updates
    for (const p of this.peds) p.update(dt);
    this.peds = this.peds.filter(p => !p.gone);
    for (const b of this.butterflies) b.update(dt, this.t, this.daisy);
    this.butterflies = this.butterflies.filter(b => !b.gone);
    for (const tr of this.treats) tr.update(dt, this.daisy);
    this.treats = this.treats.filter(tr => !tr.gone);
    for (const c of this.cars) c.update(dt);
    this.cars = this.cars.filter(c => !c.gone);
    this.owner.update(dt, this);

    // catches
    const body = this.daisy.bodyPos();
    const mouth = this.daisy.mouthPos();
    for (const b of this.butterflies) {
      if (b.gone) continue;
      const dB = Math.hypot(b.x - body.x, b.y - body.y);
      const dM = Math.hypot(b.x - mouth.x, b.y - mouth.y);
      if (dB < 10 || dM < 7) {
        b.gone = true;
        this.score += 15;
        Popups.add(b.x, b.y - 8, '+15', PAL.sunMid);
        Particles.sparkleBurst(b.x, b.y);
        AudioSys.sparkle();
      }
    }
    this.butterflies = this.butterflies.filter(b => !b.gone);
    for (const tr of this.treats) {
      if (tr.gone) continue;
      const air = !tr.landed;
      const dB = Math.hypot(tr.x - body.x, tr.y - body.y);
      const dM = Math.hypot(tr.x - mouth.x, tr.y - mouth.y);
      // airborne treats get a generous catch box plus the mouth point
      if (dB < (air ? 12 : 9) || (air && dM < 9)) {
        tr.gone = true;
        this.daisy.boostT = air ? 6 : 5;
        if (air) {
          // mid-air snag: bonus points + the full dopamine treatment
          this.score += 35;
          Popups.add(tr.x, tr.y - 12, 'MIDAIR SNAG! +35', PAL.sunCore);
          Particles.crumbs(tr.x, tr.y);
          Particles.sparkleBurst(tr.x, tr.y);
          for (let i = 0; i < 8; i++) {
            Particles.confetti(tr.x + (Math.random() - 0.5) * 26, tr.y - 4);
          }
          this.flashT = 0.18; // brief golden screen pop
          AudioSys.airSnag();
          AudioSys.crunch();
        } else {
          this.score += 20;
          Popups.add(tr.x, tr.y - 10, 'YUM! +20', PAL.tongue);
          Particles.crumbs(tr.x, tr.y);
          Particles.sparkleBurst(tr.x, tr.y);
          AudioSys.crunch();
        }
      }
    }
    this.treats = this.treats.filter(tr => !tr.gone);

    // combo, screen-flash decay & timer
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    if (this.flashT > 0) this.flashT -= dt;
    this.timeLeft -= dt;
    // after the first stretch of play the meter slowly fades if she stops earning
    if (ROUND_TIME - this.timeLeft > 20) {
      this.score = Math.max(0, this.score - dt * 1.2);
    }
    if (this.timeLeft <= 0) { this.timeLeft = 0; this.endRound(); }
  },

  // ---------------- render ----------------
  render() {
    const ctx = this.ctx;

    // reward screen: camera zooms onto Daisy in the normal scene, cone beside her
    if (this.state === 'end' && this.won) {
      this.drawWinZoom(ctx);
      return;
    }

    World.draw(ctx, this.t);

    for (const tr of this.treats) tr.draw(ctx);
    this.daisy.draw(ctx);
    for (const b of this.butterflies) b.draw(ctx, this.t);
    for (const p of this.peds) p.draw(ctx);
    if (this.owner.active || this.state === 'end') this.owner.draw(ctx);
    for (const c of this.cars) c.draw(ctx);
    Particles.draw(ctx);
    if (this.flashT > 0 && this.state === 'play') { // golden pop on a mid-air snag
      ctx.globalAlpha = Math.min(this.flashT / 0.18, 1) * 0.22;
      px(ctx, 0, 0, VW, VH, PAL.sunCore);
      ctx.globalAlpha = 1;
    }
    Popups.draw(ctx);
    World.drawWeather(ctx, this.t); // snow falls in front of everything

    if (this.state === 'play' || this.state === 'pause') this.drawHUD(ctx);
    if (this.state === 'title') this.drawTitle(ctx);
    if (this.state === 'pause') {
      ctx.globalAlpha = 0.45; px(ctx, 0, 0, VW, VH, PAL.ink); ctx.globalAlpha = 1;
    }
    if (this.state === 'end') this.drawEnd(ctx);
    if (this.errorMsg && this.shotMode) {
      drawText(ctx, 'ERR: ' + this.errorMsg.slice(0, 60), 4, VH - 10, '#ff4040', 1, null);
    }
  },

  drawHUD(ctx) {
    drawBoneIcon(ctx, 8, 10, PAL.fur, PAL.furDeep);
    drawText(ctx, String(Math.round(this.score)), 22, 7, PAL.paper, 2, PAL.ink);

    if (this.combo >= 2) {
      drawText(ctx, 'COMBO X' + Math.min(this.combo, 4), 8, 24, PAL.sunMid, 1, PAL.ink);
      px(ctx, 8, 32, Math.round(30 * (this.comboT / 5)), 2, PAL.sunMid);
    }
    if (this.daisy.boostT > 0 && Math.sin(this.t * 12) > -0.3) {
      drawText(ctx, 'SPEED!', 8, this.combo >= 2 ? 38 : 24, PAL.tongue, 1, PAL.ink);
    }

    // good dog meter
    const mw = 100, mx = VW - 8 - mw;
    drawText(ctx, 'GOOD DOG METER', mx, 6, PAL.paper, 1, PAL.ink);
    px(ctx, mx - 1, 15, mw + 2, 8, PAL.ink);
    px(ctx, mx, 16, mw, 6, PAL.asphaltDark);
    const fill = Math.round((mw - 2) * clamp(this.score / TARGET_SCORE, 0, 1));
    px(ctx, mx + 1, 17, fill, 4, this.score >= TARGET_SCORE ? PAL.sunMid : PAL.grassLite);
    if (this.score >= TARGET_SCORE) drawMap(ctx, SPRITES.SPARKLE, mx + mw + 3, 15, { X: PAL.sunMid }, 1);

    // timer
    const secs = Math.ceil(this.timeLeft);
    const tCol = secs <= 10 && Math.sin(this.t * 8) > 0 ? PAL.hydrant : PAL.paper;
    drawTextC(ctx, String(secs), VW / 2, 6, tCol, 2, PAL.ink);

    if (ROUND_TIME - this.timeLeft > 20 && Math.sin(this.t * 5) > -0.2) {
      const msg = 'METER FADING!';
      drawTextC(ctx, msg, VW / 2, 26, PAL.hydrant, 1, PAL.ink);
    }

    if (AudioSys.muted) drawText(ctx, 'MUTED', mx + mw - textWidth('MUTED', 1), 27, PAL.hydrant, 1, PAL.ink);

    if (this.t < 9 && this.state === 'play') {
      ctx.globalAlpha = 0.7; px(ctx, 6, VH - 16, 280, 12, PAL.ink); ctx.globalAlpha = 1;
      drawText(ctx, 'WASD/ARROWS RUN  SPACE JUMP  J BARK  P PAUSE', 10, VH - 13, PAL.paper, 1, null);
    }
  },

  drawTitle(ctx) {
    // readability without drop shadows: soft translucent panels behind the text
    const chip = (str, scale, y, color) => panelText(ctx, str, VW / 2, y, scale, color);
    chip('DAISY', 4, 18);
    chip('SAVES THE DAY', 2, 54, PAL.sweaterLite);
    chip("A GOOD DOG'S BIG DAY ON HER CORNER LOT", 1, 76);

    // level cards: the world behind re-renders live as you switch
    const cw = 128, chh = 26, cy = 96, gap = 10;
    this._cardRects = [];
    const cards = [
      { name: 'SUNNY DAY', theme: 'sunny', icon: 'sun' },
      { name: 'SNOWY DAY', theme: 'snowy', icon: 'snow' },
    ];
    cards.forEach((cd, i) => {
      const cx0 = Math.round(VW / 2 - cw - gap / 2 + i * (cw + gap));
      const sel = this.titleSel === i;
      ctx.globalAlpha = sel ? 0.8 : 0.5;
      px(ctx, cx0, cy, cw, chh, PAL.ink);
      ctx.globalAlpha = 1;
      if (sel) { // chunky highlight border
        px(ctx, cx0, cy, cw, 1, PAL.sunMid);
        px(ctx, cx0, cy + chh - 1, cw, 1, PAL.sunMid);
        px(ctx, cx0, cy, 1, chh, PAL.sunMid);
        px(ctx, cx0 + cw - 1, cy, 1, chh, PAL.sunMid);
      }
      const ix = cx0 + 13, iy = cy + chh / 2;
      if (cd.icon === 'sun') {
        blob(ctx, ix, iy, 5, 5, PAL.sunMid);
        blob(ctx, ix, iy, 3, 3, PAL.sunCore);
      } else { // snowflake: three crossed strokes
        for (let a = 0; a < 3; a++) {
          const ang = (a * Math.PI) / 3;
          linePix(ctx, ix - Math.cos(ang) * 5, iy - Math.sin(ang) * 5,
                      ix + Math.cos(ang) * 5, iy + Math.sin(ang) * 5, '#cfe8ff');
        }
      }
      drawText(ctx, cd.name, cx0 + 26, cy + chh / 2 - 3, sel ? PAL.sunMid : PAL.paper, 1, null);
      this._cardRects.push({ x: cx0, y: cy, w: cw, h: chh, theme: cd.theme });
    });

    if (Math.sin(this.t * 4) > -0.4) {
      chip('PRESS 1 / 2 OR CLICK A CARD', 1, 130, PAL.sunMid);
    }
    let y = 146;
    const flyer = this.titleSel === 1 ? 'FROST WISPS' : 'BUTTERFLIES';
    const lines = [
      'ARROWS / WASD - RUN THE WHOLE YARD   SPACE - JUMP (HOLD FOR HEIGHT)',
      'J / K / X / Z OR CLICK - BARK AT PASSERS-BY',
    ];
    if (this.padConnected) lines.push('GAMEPAD: STICK/D-PAD MOVE   A JUMP-HOLD   X BARK   START PAUSE');
    lines.push('CATCH ' + flyer + ' + TREATS TO FILL THE METER!');
    lines.push('TREATS GIVE A SUPER JUMP - HIGH FLYERS NEED IT!');
    lines.push('SNAG A TREAT MIDAIR FOR A BONUS + CONFETTI!');
    for (const ln of lines) { chip(ln, 1, y); y += 13; }

    const mline = Music.count > 0
      ? 'MUSIC: ' + Music.count + ' TRACKS SHUFFLING'
      : 'ADD .OGG TRACKS TO MUSIC/ FOR TUNES';
    chip(mline, 1, VH - 12, PAL.sunMid);
  },

  drawEnd(ctx) {
    if (!this.won) {
      panelText(ctx, "TIME'S UP!", VW / 2, 56, 3);
      panelText(ctx, 'THE ICE CREAM AWAITS ANOTHER DAY...', VW / 2, 84);
      panelText(ctx, 'SCORE ' + Math.round(this.score) + ' / ' + TARGET_SCORE, VW / 2, 98, 1, PAL.sunMid);
      if (Math.sin(this.t * 4) > -0.4) {
        panelText(ctx, 'PRESS R RETRY   T CHANGE LEVEL', VW / 2, 122, 1, PAL.sunMid);
      }
    }
  },

  drawEndWinText(ctx) {
    panelText(ctx, 'GOOD DOG DAISY!', VW / 2, 14, 3);
    panelText(ctx, 'PETS AND ICE CREAM EARNED!', VW / 2, 42, 1, PAL.sunMid);
    panelText(ctx, 'SCORE ' + Math.round(this.score), VW / 2, 56);
    if (Math.sin(this.t * 4) > -0.4) {
      panelText(ctx, 'PRESS R AGAIN   T CHANGE LEVEL', VW / 2, 236, 1, PAL.sunMid);
    }
  },

  // Camera zoom onto sitting Daisy in the normal scene, with her cone.
  drawWinZoom(ctx) {
    const Z = 2.6 + Math.min(this.winT, 1) * 0.8; // ease into the close-up
    ctx.save();
    ctx.translate(VW / 2, VH / 2);
    ctx.scale(Z, Z);
    ctx.translate(-(this.daisy.x + 4), -(this.daisy.y - 12)); // center her head
    World.draw(ctx, this.t);
    for (const b of this.butterflies) b.draw(ctx, this.t);
    this.owner.draw(ctx); // still petting her
    this.daisy.draw(ctx);

    // the pixel cone standing right beside her paws
    drawMap(ctx, SPRITES.ICE_CREAM, this.daisy.x + 12, this.daisy.y - 9, SPRITES.ICE_CREAM_PAL, 1);
    if (Math.sin(this.t * 3.2) > 0.2) { // mid-lick: tongue tip + sparkle at the scoop
      px(ctx, this.daisy.x + 11, this.daisy.y - 11, 2, 2, '#ff5f84');
      drawMap(ctx, SPRITES.SPARKLE, this.daisy.x + 20, this.daisy.y - 16, { X: PAL.sunMid }, 1);
    }
    Particles.draw(ctx);
    ctx.restore();

    World.drawWeather(ctx, this.t); // foreground snow over the zoom
    this.drawEndWinText(ctx);
    if (this.errorMsg && this.shotMode) {
      drawText(ctx, 'ERR: ' + this.errorMsg.slice(0, 60), 4, VH - 10, '#ff4040', 1, null);
    }
  },

  // ---------------- debug screenshot mode (?shot=scene|win|title) ----------------
  setupShot(mode) {
    if (mode === 'win') {
      this.state = 'end';
      this.won = true;
      this.score = 342;
      this.daisy.sit = true;
      this.daisy.x = 230; this.daisy.y = LAYOUT.groundY;
      this.daisy.baseY = LAYOUT.groundY;
      this.daisy.facing = 1; // always face the cone and her owner
      this.owner.startPet(this.daisy);
      for (let i = 0; i < 8; i++) Particles.heart(this.daisy.x + (Math.random() - 0.5) * 16, this.daisy.y - 26 - i * 5);
      for (let i = 0; i < 40; i++) {
        Particles.confetti(this.daisy.x + (Math.random() - 0.5) * 150,
          this.daisy.y - 90 + Math.random() * 80);
      }
      for (let i = 0; i < 150; i++) Particles.update(1 / 60); // let confetti settle into frame
      this.winT = 1;
      this.t = 2.2;
      return;
    }
    if (mode === 'lose') { this.state = 'end'; this.won = false; this.score = 207; this.t = 0.35; return; }
    if (mode === 'title') { this.state = 'title'; this.t = 0.35; return; }

    // hero scene: Daisy mid-bark-jump, action everywhere
    this.state = 'play';
    this.daisy.x = 210; this.daisy.y = LAYOUT.groundY - 36;
    this.daisy.vy = -40; this.daisy.onGround = false;
    this.daisy.barkT = 0.25; this.daisy.facing = 1;
    const m = this.daisy.mouthPos();

    const p1 = new Pedestrian('citizen'); p1.x = 306; p1.dir = -1; this.peds.push(p1);
    const p2 = new Pedestrian('mail'); p2.x = 118; p2.scare(); p2.dir = -1; this.peds.push(p2);
    const jog = new Pedestrian('jogger'); jog.x = 372; jog.dir = -1; this.peds.push(jog);
    const cop = new Pedestrian('cop'); cop.x = 252; cop.dir = -1; cop.salute(-1); this.peds.push(cop);

    this.butterflies = [];
    this.butterflies.push(new Butterfly(60, 185));
    this.butterflies.push(new Butterfly(258, 178));
    this.butterflies.push(new Butterfly(320, 120)); // high flyer, needs the boost
    this.butterflies.push(new Butterfly(150, 200));

    this.treats.push(new Treat(268, 168, 40, -30));
    this.owner.startThrow(268);
    this.owner.t = 0.5; this.owner.released = true;

    this.cars.push(new Car()); this.cars[0].x = 320;

    Particles.ring(m.x, m.y);
    Particles.sparkleBurst(258, 150);
    Popups.add(118, LAYOUT.walkY - 26, '-30', PAL.hydrant); // barking at the mailman hurts
    Popups.add(252, LAYOUT.walkY - 30, '+40 NICE DOG!', PAL.sunMid); // the cop salutes back
    Popups.add(258, 142, '+15', PAL.sunMid);
    Particles.sparkleBurst(252, LAYOUT.walkY - 22);
    for (let i = 0; i < 20; i++) { Particles.update(1 / 60); }
    this.daisy.barkT = 0.25;
    this.t = 3.1;
  },

  fit() {
    let scale = Math.min(window.innerWidth / VW, window.innerHeight / VH);
    if (scale >= 1) scale = Math.floor(scale);
    this.canvas.style.width = Math.round(VW * scale) + 'px';
    this.canvas.style.height = Math.round(VH * scale) + 'px';
  },
};

window.addEventListener('load', () => Game.init());