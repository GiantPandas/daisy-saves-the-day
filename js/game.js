// ============================================================
// Game loop, states, input (keyboard + mouse + gamepad),
// HUD and overlays. Internal 480x270 canvas upscaled crisp.
// ============================================================
'use strict';

const ROUND_TIME = 90;
const TARGET_SCORE = 300;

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
  heartTimer: 0, confettiTimer: 0,
  won: false,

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

    World.init();
    this.resetScene();
    Music.load(); // prefetch track list so the title can report it pre-gesture
    this.bindInput();
    this.initUI();
    this.fit();
    window.addEventListener('resize', () => this.fit());

    const params = new URLSearchParams(location.search);
    this.shotMode = params.get('shot');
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
    for (let i = 0; i < 5; i++) this.spawnButterfly();
    Particles.list = []; Popups.list = [];
    this.score = 0; this.combo = 0; this.comboT = 0;
    this.timeLeft = ROUND_TIME; this.barkCooldown = 0;
    this.pedTimer = 1.2; this.bfTimer = 0; this.carTimer = 5; this.treatTimer = 3.5;
    this.won = false;
  },

  spawnButterfly() {
    const zone = Math.random();
    let x, y;
    if (zone < 0.3) { x = 16 + Math.random() * 70; y = 150 + Math.random() * 35; }
    else if (zone < 0.6) { x = 100 + Math.random() * 290; y = 145 + Math.random() * 55; }
    else if (zone < 0.82) { x = 150 + Math.random() * 250; y = 190 + Math.random() * 24; }
    else { x = 60 + Math.random() * 330; y = 98 + Math.random() * 37; } // high flyers need the super jump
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
        if (this.state === 'title') this.startGame();
      }
    });
    window.addEventListener('keyup', e => {
      this.keys.delete(e.code);
      if (this._heldOnce) this._heldOnce.delete(e.code);
    });
    this.canvas.addEventListener('pointerdown', () => {
      AudioSys.init();
      if (this.state === 'title') this.startGame();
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
      jumpHeld: k.has('Space') || k.has('ArrowUp') || k.has('KeyW'),
      jumpPressed: false, barkPressed: false,
    };
    // keyboard edges handled via held-once set in keydown; emulate edges here:
    if (input.jumpHeld && !this._prevJumpHeld) input.jumpPressed = true;
    this._prevJumpHeld = input.jumpHeld;

    // gamepad merge
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (gp) {
      this.padConnected = true;
      const ax = gp.axes[0] || 0;
      if (ax < -0.35 || (gp.buttons[14] && gp.buttons[14].pressed)) input.left = true;
      if (ax > 0.35 || (gp.buttons[15] && gp.buttons[15].pressed)) input.right = true;
      const jump = (gp.buttons[0] && gp.buttons[0].pressed) || (gp.buttons[12] && gp.buttons[12].pressed);
      if (jump && !this.padPrev.jump) { input.jumpPressed = true; input.jumpHeld = true; }
      this.padPrev.jump = jump;
      const bark = (gp.buttons[1] && gp.buttons[1].pressed) || (gp.buttons[2] && gp.buttons[2].pressed) ||
        (gp.buttons[3] && gp.buttons[3].pressed);
      if (bark && !this.padPrev.bark) { input.barkPressed = true; this.barkQueued = true; }
      this.padPrev.bark = bark;
      const start = gp.buttons[9] && gp.buttons[9].pressed;
      if (start && !this.padPrev.start) this.togglePause();
      this.padPrev.start = start;
      const anyA = jump || bark || start;
      if (anyA && this.state === 'title') this.startGame();
    }
    return input;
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
  startGame() {
    if (this.state !== 'title') return;
    this.state = 'play';
    AudioSys.init();
    Music.start();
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
      if (d < 82 && p.scare()) {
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
    if (this.won) {
      this.daisy.sit = true;
      this.daisy.x = 230; this.daisy.y = LAYOUT.groundY; this.daisy.vx = 0;
      this.owner.startPet(this.daisy);
      AudioSys.fanfare();
    } else {
      AudioSys.sad();
    }
  },

  // ---------------- update ----------------
  update(dt) {
    if (this.state === 'pause') return;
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
      if (this.won) {
        this.owner.update(dt, this);
        this.heartTimer -= dt;
        if (this.heartTimer <= 0) {
          this.heartTimer = 0.35;
          Particles.heart(this.daisy.x + 4, this.daisy.y - 24);
        }
        this.confettiTimer -= dt;
        if (this.confettiTimer <= 0) {
          this.confettiTimer = 0.1;
          Particles.confetti(Math.random() * VW);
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
    if (this.bfTimer <= 0 && this.butterflies.length < 5) {
      this.spawnButterfly();
      this.bfTimer = 1.6;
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
    for (const tr of this.treats) tr.update(dt);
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
      if (Math.hypot(tr.x - body.x, tr.y - body.y) < 9) {
        tr.gone = true;
        this.score += 20;
        this.daisy.boostT = 5;
        Popups.add(tr.x, tr.y - 10, 'YUM! +20', PAL.tongue);
        Particles.crumbs(tr.x, tr.y);
        Particles.sparkleBurst(tr.x, tr.y);
        AudioSys.crunch();
      }
    }
    this.treats = this.treats.filter(tr => !tr.gone);

    // combo & timer
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) { this.timeLeft = 0; this.endRound(); }
  },

  // ---------------- render ----------------
  render() {
    const ctx = this.ctx;

    // reward screen: full-bleed close-up of Daisy licking her ice cream
    if (this.state === 'end' && this.won) {
      this.drawCloseup(ctx, this.t);
      Particles.draw(ctx);
      this.drawEndWinText(ctx);
      if (this.errorMsg && this.shotMode) {
        drawText(ctx, 'ERR: ' + this.errorMsg.slice(0, 60), 4, VH - 10, '#ff4040', 1, null);
      }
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
    Popups.draw(ctx);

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
    drawText(ctx, String(this.score), 22, 7, PAL.paper, 2, PAL.ink);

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

    if (AudioSys.muted) drawText(ctx, 'MUTED', mx + mw - textWidth('MUTED', 1), 27, PAL.hydrant, 1, PAL.ink);

    if (this.t < 9 && this.state === 'play') {
      ctx.globalAlpha = 0.7; px(ctx, 6, VH - 16, 268, 12, PAL.ink); ctx.globalAlpha = 1;
      drawText(ctx, 'ARROWS MOVE  SPACE JUMP  J BARK  P PAUSE', 10, VH - 13, PAL.paper, 1, null);
    }
  },

  drawTitle(ctx) {
    drawTextC(ctx, 'DAISY', VW / 2, 30, PAL.paper, 4, PAL.ink);
    drawTextC(ctx, 'SAVES THE DAY', VW / 2, 62, PAL.sweaterLite, 2, PAL.ink);
    drawTextC(ctx, "A GOOD DOG'S BIG DAY ON HER CORNER LOT", VW / 2, 84, PAL.paper, 1, PAL.ink);

    if (Math.sin(this.t * 4) > -0.4) {
      drawTextC(ctx, 'CLICK OR PRESS ANY KEY', VW / 2, 132, PAL.sunMid, 1, PAL.ink);
    }
    let y = 156;
    const lines = [
      'ARROWS / A D - RUN     SPACE / W - JUMP',
      'J / K / X / Z OR CLICK - BARK AT PASSERS-BY',
    ];
    if (this.padConnected) lines.push('GAMEPAD: STICK MOVE   A JUMP   X BARK');
    lines.push('CATCH BUTTERFLIES + TREATS TO FILL THE METER!');
    lines.push('TREATS ALSO GIVE A SUPER JUMP FOR HIGH FLYERS!');
    for (const ln of lines) { drawTextC(ctx, ln, VW / 2, y, PAL.paper, 1, PAL.ink); y += 10; }

    const mline = Music.count > 0
      ? 'MUSIC: ' + Music.count + ' TRACKS SHUFFLING'
      : 'ADD .OGG TRACKS TO MUSIC/ FOR TUNES';
    ctx.globalAlpha = 0.7; px(ctx, VW / 2 - textWidth(mline, 1) / 2 - 4, VH - 14, textWidth(mline, 1) + 8, 11, PAL.ink); ctx.globalAlpha = 1;
    drawTextC(ctx, mline, VW / 2, VH - 12, PAL.sunMid, 1, null);
  },

  drawEnd(ctx) {
    if (!this.won) {
      ctx.globalAlpha = 0.5; px(ctx, 0, 0, VW, VH, PAL.ink); ctx.globalAlpha = 1;
      drawTextC(ctx, "TIME'S UP!", VW / 2, 56, PAL.paper, 3, PAL.ink);
      drawTextC(ctx, 'THE ICE CREAM AWAITS ANOTHER DAY...', VW / 2, 84, PAL.paper, 1, PAL.ink);
      drawTextC(ctx, 'SCORE ' + this.score + ' / ' + TARGET_SCORE, VW / 2, 98, PAL.sunMid, 1, PAL.ink);
      if (Math.sin(this.t * 4) > -0.4) {
        drawTextC(ctx, 'PRESS R TO TRY AGAIN', VW / 2, 122, PAL.sunMid, 1, PAL.ink);
      }
    }
  },

  drawEndWinText(ctx) {
    drawTextC(ctx, 'GOOD DOG DAISY!', VW / 2, 14, PAL.paper, 3, PAL.ink);
    drawTextC(ctx, 'PETS AND ICE CREAM EARNED!', VW / 2, 42, PAL.sunMid, 1, PAL.ink);
    drawTextC(ctx, 'SCORE ' + this.score, VW / 2, 56, PAL.paper, 1, PAL.ink);
    if (Math.sin(this.t * 4) > -0.4) {
      drawTextC(ctx, 'PRESS R TO PLAY AGAIN', VW / 2, 236, PAL.sunMid, 1, PAL.ink);
    }
  },

  // Giant close-up: Daisy's face, tongue out, licking the cone.
  drawCloseup(ctx, t) {
    // warm backdrop bands
    px(ctx, 0, 0, VW, 96, PAL.skyHorizon);
    px(ctx, 0, 96, VW, 100, PAL.haze);
    px(ctx, 0, 196, VW, VH - 196, PAL.grass);
    for (let x = 0; x < VW; x += 2) plot(ctx, x, 195 + (x % 4), PAL.haze);
    blob(ctx, 430, 40, 16, 16, PAL.sunMid);
    blob(ctx, 430, 40, 12, 12, PAL.sunCore);

    const lick = (Math.sin(t * 3.2) + 1) / 2; // tongue extension 0..1
    const cx = 200, cy = 148;

    // floppy ears attached to the head
    blob(ctx, cx - 34, cy - 8, 12, 17, PAL.furShade);
    blob(ctx, cx - 33, cy - 12, 10, 15, PAL.fur);
    blob(ctx, cx + 34, cy - 8, 12, 17, PAL.furShade);
    blob(ctx, cx + 33, cy - 12, 10, 15, PAL.fur);

    // head with silhouette rim + fluffy top tuft
    blob(ctx, cx, cy, 38, 34, PAL.furDeep);
    blob(ctx, cx, cy, 36, 32, PAL.fur);
    blob(ctx, cx - 8, cy - 30, 10, 6, PAL.fur);
    blob(ctx, cx + 8, cy - 29, 9, 5, PAL.fur);

    // shiny eyes tracking the cone + blush cheeks
    px(ctx, cx - 20, cy - 10, 6, 8, PAL.eye);
    px(ctx, cx + 14, cy - 10, 6, 8, PAL.eye);
    plot(ctx, cx - 15, cy - 9, '#ffffff');
    plot(ctx, cx + 19, cy - 9, '#ffffff');
    px(ctx, cx - 30, cy + 6, 5, 3, PAL.tongue);
    px(ctx, cx + 24, cy + 6, 5, 3, PAL.tongue);

    // muzzle, nose, open happy mouth
    blob(ctx, cx + 2, cy + 12, 17, 12, PAL.fur);
    blob(ctx, cx + 2, cy + 5, 7, 5, PAL.nose);
    blob(ctx, cx + 4, cy + 20, 11, 7, '#7a3030');

    // thick tongue reaching up and over to the scoop (drawn over the cone)
    const tipX = cx + 52 + lick * 12;
    const tipY = cy + 10 - lick * 12;

    // the ice cream cone, held up at her face
    const ix = cx + 78, iy = cy - 8;
    blob(ctx, ix, iy, 22, 20, PAL.furDeep); // scoop rim
    blob(ctx, ix, iy, 21, 19, '#fff3d6');   // vanilla scoop
    blob(ctx, ix - 10, iy + 15, 5, 6, '#fff3d6'); // melting drips
    blob(ctx, ix + 9, iy + 16, 5, 7, '#fff3d6');
    plot(ctx, ix - 8, iy - 5, '#ff7fa8');
    plot(ctx, ix + 3, iy + 3, '#4fb6ff');
    plot(ctx, ix + 8, iy - 7, '#ffe14f');
    plot(ctx, ix - 2, iy + 9, '#ff7fa8');
    px(ctx, ix - 2, iy - 23, 5, 5, '#e23b3b'); // cherry
    linePix(ctx, ix, iy - 23, ix + 4, iy - 30, '#4a7a3a');
    for (let ry = 0; ry < 15; ry++) { // tapered cone with tilt
      const yy = iy + 19 + ry * 2;
      const hw = 16 - ry;
      const xo = Math.round((yy - iy - 19) * 0.3);
      px(ctx, ix - hw + xo, yy, hw * 2 + 1, 2, '#e0a458');
    }
    linePix(ctx, ix - 10, iy + 20, ix + 5, iy + 45, '#c98d43');
    linePix(ctx, ix + 10, iy + 20, ix - 2, iy + 43, '#c98d43');

    // tongue last so the tip lands on the scoop where it licks
    for (let i = 0; i <= 7; i++) {
      const p = i / 7;
      px(ctx, lerp(cx + 8, tipX, p), lerp(cy + 24, tipY, p) - Math.sin(p * Math.PI) * 4,
        9 - Math.round(p * 4), 6, '#ff5f84');
    }
    if (lick > 0.75) {
      drawMap(ctx, SPRITES.SPARKLE, ix + 20, iy - 20, { X: PAL.sunMid }, 1);
      px(ctx, ix - 14, iy + 18, 3, 4, '#ff5f84'); // lick splash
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
      this.owner.startPet(this.daisy);
      for (let i = 0; i < 8; i++) Particles.heart(this.daisy.x + (Math.random() - 0.5) * 16, this.daisy.y - 26 - i * 5);
      for (let i = 0; i < 40; i++) Particles.confetti(Math.random() * VW);
      for (let i = 0; i < 90; i++) Particles.update(1 / 60); // let confetti fall into frame
      this.t = 2.2;
      return;
    }
    if (mode === 'title') { this.state = 'title'; this.t = 1.4; return; }

    // hero scene: Daisy mid-bark-jump, action everywhere
    this.state = 'play';
    this.daisy.x = 210; this.daisy.y = LAYOUT.groundY - 36;
    this.daisy.vy = -40; this.daisy.onGround = false;
    this.daisy.barkT = 0.25; this.daisy.facing = 1;
    const m = this.daisy.mouthPos();

    const p1 = new Pedestrian('citizen'); p1.x = 306; p1.dir = -1; this.peds.push(p1);
    const p2 = new Pedestrian('mail'); p2.x = 118; p2.scare(); p2.dir = -1; this.peds.push(p2);
    const jog = new Pedestrian('jogger'); jog.x = 372; jog.dir = -1; this.peds.push(jog);

    this.butterflies = [];
    this.butterflies.push(new Butterfly(60, 160));
    this.butterflies.push(new Butterfly(258, 160));
    this.butterflies.push(new Butterfly(320, 145));
    this.butterflies.push(new Butterfly(150, 195));

    this.treats.push(new Treat(268, 168, 40, -30));
    this.owner.startThrow(268);
    this.owner.t = 0.5; this.owner.released = true;

    this.cars.push(new Car()); this.cars[0].x = 320;

    Particles.ring(m.x, m.y);
    Particles.sparkleBurst(258, 150);
    Popups.add(118, LAYOUT.walkY - 26, '+25', PAL.sunMid);
    Popups.add(258, 142, '+15', PAL.sunMid);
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