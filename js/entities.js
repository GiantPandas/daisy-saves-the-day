// ============================================================
// Actors & effects. Daisy is drawn procedurally so she can
// animate smoothly: cream fluff, plume tail, floppy ears and
// her signature red knit sweater (straight from the photo).
// Local sprite coords: origin at feet center, facing +x.
// ============================================================
'use strict';

const GRAV = 760;
const DAISY_SPEED = 95;
const DAISY_BOOST_SPEED = 152;
const DAISY_JUMP = -272;
// Daisy is a small Shitzu/Pom mix; people are full-size humans next to her.
const DAISY_SCALE = 0.8;
const PED_SCALE = 1.25;

// ---------------- particles & popups ----------------
const Particles = {
  list: [],
  emit(x, y, vx, vy, g, life, color, size) {
    this.list.push({ x, y, vx, vy, g, life, max: life, color, size: size || 1, type: 'p' });
  },
  dust(x, y) {
    for (let i = 0; i < 5; i++) {
      this.emit(x + (Math.random() - 0.5) * 8, y - 1, (Math.random() - 0.5) * 30, -10 - Math.random() * 15,
        60, 0.4, Math.random() < 0.5 ? PAL.furDeep : PAL.concreteShade, 1);
    }
  },
  sparkleBurst(x, y) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.emit(x, y, Math.cos(a) * 40, Math.sin(a) * 40 - 15, 90, 0.5,
        [PAL.sunMid, PAL.fur, PAL.tongue][i % 3], 1);
    }
    this.list.push({ x, y, vx: 0, vy: 0, g: 0, life: 0.35, max: 0.35, color: PAL.sunCore, size: 0, type: 'ring' });
  },
  ring(x, y) {
    this.list.push({ x, y, vx: 0, vy: 0, g: 0, life: 0.3, max: 0.3, color: PAL.fur, size: 0, type: 'ring' });
  },
  heart(x, y) {
    this.list.push({
      x: x + (Math.random() - 0.5) * 6, y,
      vx: (Math.random() - 0.5) * 8, vy: -22, g: -6,
      life: 1.1, max: 1.1, type: 'heart',
    });
  },
  confetti(x, y = -4) {
    const cols = ['#ff7a59', '#2fb5a5', '#ffe14f', '#ff7fa8', '#4f8fdc'];
    this.emit(x, y, (Math.random() - 0.5) * 16, 24 + Math.random() * 20, 10, 3.2, cols[Math.floor(Math.random() * cols.length)], 2);
  },
  crumbs(x, y) {
    for (let i = 0; i < 6; i++) {
      this.emit(x, y, (Math.random() - 0.5) * 50, -20 - Math.random() * 30, 200, 0.5, PAL.treatDark, 1);
    }
  },
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      if (p.life <= 0) { this.list.splice(i, 1); continue; }
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  },
  draw(ctx) {
    for (const p of this.list) {
      if (p.type === 'ring') {
        const r = (1 - p.life / p.max) * 30 + 4;
        ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
        ringPix(ctx, p.x, p.y, r, p.color);
        ctx.globalAlpha = 1;
      } else if (p.type === 'heart') {
        drawMap(ctx, SPRITES.HEART, p.x - 3, p.y - 3, SPRITES.HEART_PAL, 1);
      } else {
        px(ctx, p.x, p.y, p.size, p.size, p.color);
      }
    }
  },
};

const Popups = {
  list: [],
  add(x, y, text, color) {
    this.list.push({ x, y, text, color, life: 1.0 });
  },
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      p.y -= 14 * dt;
      if (p.life <= 0) this.list.splice(i, 1);
    }
  },
  draw(ctx) {
    for (const p of this.list) {
      ctx.globalAlpha = clamp(p.life / 0.4, 0, 1);
      drawTextC(ctx, p.text, p.x, p.y, p.color, 1, PAL.ink);
      ctx.globalAlpha = 1;
    }
  },
};

// ---------------- Daisy ----------------
class Daisy {
  constructor() {
    this.x = 240; this.y = LAYOUT.groundY; this.baseY = 224;
    this.vx = 0; this.vy = 0; this.facing = 1;
    this.onGround = true; this.coyote = 0; this.jumpBuf = 0;
    this.phase = 0; this.animT = 0;
    this.barkT = 0; this.boostT = 0;
    this.blinkT = 2.5; this.sit = false;
  }

  mouthPos() { return { x: this.x + this.facing * 9, y: this.y - 12 }; }
  bodyPos() { return { x: this.x, y: this.y - 8 }; }

  update(dt, input) {
    this.animT += dt;
    if (this.barkT > 0) this.barkT -= dt;
    if (this.boostT > 0) this.boostT -= dt;
    this.blinkT -= dt;
    if (this.blinkT < -0.12) this.blinkT = 2.2 + Math.random() * 2.5;

    const speed = this.boostT > 0 ? DAISY_BOOST_SPEED : DAISY_SPEED;
    let dir = 0;
    if (input.left) dir -= 1;
    if (input.right) dir += 1;
    if (dir !== 0) this.facing = dir;
    const target = dir * speed;
    this.vx = lerp(this.vx, target, clamp(14 * dt, 0, 1));

    if (input.jumpPressed) this.jumpBuf = 0.12;
    else this.jumpBuf -= dt;
    this.coyote -= dt;

    if (this.jumpBuf > 0 && (this.onGround || this.coyote > 0)) {
      // treat boost = super jump: high enough to snag the high flyers
      this.vy = DAISY_JUMP * (this.boostT > 0 ? 1.55 : 1);
      this.onGround = false; this.coyote = 0; this.jumpBuf = 0;
      Particles.dust(this.x, this.y);
    }

    this.vy = Math.min(this.vy + GRAV * dt, 430);
    this.x = clamp(this.x + this.vx * dt, 14, 408);

    // depth: run the whole front yard, not just side to side
    let vdir = 0;
    if (input.up) vdir -= 1;
    if (input.down) vdir += 1;
    if (this.onGround && vdir !== 0) {
      this.baseY = clamp(this.baseY + vdir * 62 * dt, 206, 231);
      this.y = this.baseY;
    }

    if (!this.onGround) this.y += this.vy * dt;

    if (this.y >= this.baseY) {
      if (!this.onGround && this.vy > 120) Particles.dust(this.x, this.baseY);
      this.y = this.baseY; this.vy = 0;
      if (!this.onGround) this.coyote = 0.1;
      this.onGround = true;
    } else {
      this.onGround = false;
    }

    this.phase += dt * (4 + Math.abs(this.vx) / 8);
    if (this.boostT > 0 && Math.random() < dt * 20) {
      Particles.emit(this.x - this.facing * 6, this.y - 8 - Math.random() * 8,
        -this.facing * 12, -6, 0, 0.4, PAL.sunMid, 1);
    }
  }

  drawShadow(ctx) {
    const air = this.baseY - this.y;
    const rx = clamp(8 - air / 10, 3, 8);
    blob(ctx, this.x, this.baseY + 2, rx, 2, World.theme === 'snowy' ? PAL.snowDeep : PAL.grassDark);
    // darker core grounds her and makes her pop off bright ground
    blob(ctx, this.x, this.baseY + 2, Math.max(2, rx - 3), 1,
      World.theme === 'snowy' ? '#9db6d4' : '#357c33');
  }

  draw(ctx) {
    this.drawShadow(ctx);
    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y));
    ctx.scale(this.facing * DAISY_SCALE, DAISY_SCALE);
    if (this.sit) this._drawSit(ctx);
    else this._drawStand(ctx);
    ctx.restore();
  }

  _legs(ctx, bob) {
    const running = Math.abs(this.vx) > 12 && this.onGround;
    for (let i = 0; i < 4; i++) {
      const lx = [-6, -3, 2, 5][i];
      let dy = 0, h = 5;
      if (running) dy = Math.round(Math.sin(this.phase * 2.2 + i * 1.9) * 1.6);
      else if (!this.onGround) {
        if (this.vy < 0) { dy = i < 2 ? 1 : -1; h = 6; }
        else { dy = 1; h = 3; }
      }
      px(ctx, lx, -5 + dy + bob, 2, h - dy, PAL.fur);
      px(ctx, lx, -1 + dy + bob, 2, 1, PAL.furShade);
    }
  }

  _drawStand(ctx) {
    const bob = (Math.abs(this.vx) > 12 && this.onGround) ? Math.round(Math.sin(this.phase * 2.2) * 0.8) : 0;
    const bark = this.barkT > 0;
    const headY = bark ? -17 : -15;

    // plume tail, wagging
    const wx = Math.round(Math.sin(this.animT * (Math.abs(this.vx) > 12 ? 14 : 6)) * 2);
    // silhouette rim first so she pops against fence, sky and grass
    blob(ctx, -9 + wx, -14 + bob, 3.6, 3.6, PAL.furDeep);
    blob(ctx, -10 + wx, -17 + bob, 3.2, 3.2, PAL.furDeep);
    blob(ctx, 0, -9 + bob, 9, 5.5, PAL.furDeep);
    blob(ctx, 7, headY + bob, 5.5, 5, PAL.furDeep);
    blob(ctx, 10.5, headY + 1 + bob, 3.5, 2.8, PAL.furDeep);
    blob(ctx, -8, -12 + bob, 2.5, 2.5, PAL.furShade);
    blob(ctx, -9 + wx, -14 + bob, 2.6, 2.6, PAL.fur);
    blob(ctx, -10 + wx, -17 + bob, 2.2, 2.2, PAL.fur);

    this._legs(ctx, bob);

    // body + her red sweater
    blob(ctx, 0, -9 + bob, 8, 4.5, PAL.fur);
    blob(ctx, -1, -10 + bob, 6.5, 4, PAL.sweater);
    px(ctx, -6, -7 + bob, 11, 1, PAL.sweaterDark);
    plot(ctx, -4, -11 + bob, PAL.sweaterPattern);
    plot(ctx, 0, -9 + bob, PAL.sweaterPattern);
    plot(ctx, 3, -12 + bob, PAL.sweaterPattern);
    plot(ctx, -2, -8 + bob, PAL.sweaterLite);
    blob(ctx, 5, -11 + bob, 2.5, 2.5, PAL.fur); // chest fluff

    // head, muzzle, face
    blob(ctx, 7, headY + bob, 4.5, 4, PAL.fur);
    blob(ctx, 10.5, headY + 1 + bob, 2.5, 1.8, PAL.fur);
    px(ctx, 12, headY - 1 + bob, 2, 2, PAL.nose);
    const blink = this.blinkT < 0;
    px(ctx, 7, headY - 2 + bob, 2, blink ? 1 : 2, PAL.eye);
    if (!blink) plot(ctx, 7, headY - 2 + bob, '#ffffff');
    if (bark) {
      px(ctx, 10, headY + 2 + bob, 4, 2, '#7a3030');
      px(ctx, 11, headY + 3 + bob, 3, 2, PAL.tongue);
    } else {
      plot(ctx, 11, headY + 2 + bob, PAL.furDeep);
    }

    // floppy ear (flaps back when running fast)
    const ex = Math.abs(this.vx) > 60 ? -1 : 0;
    const ey = bark ? -2 : 0;
    blob(ctx, 3 + ex, headY + ey + bob, 2.4, 3.2, PAL.furShade);
    blob(ctx, 3 + ex, headY - 1 + ey + bob, 2, 2.6, PAL.fur);
  }

  _drawSit(ctx) {
    // happy end-of-day sit: rear down, front legs straight, head up
    blob(ctx, -10, -16, 3.2, 3.2, PAL.furDeep);
    blob(ctx, -3, -7, 7, 6, PAL.furDeep);
    blob(ctx, 5, -13, 5.5, 5, PAL.furDeep);
    blob(ctx, -8, -14, 2.4, 2.4, PAL.furShade);
    blob(ctx, -10, -16, 2.2, 2.2, PAL.fur);
    blob(ctx, -3, -7, 6, 5, PAL.fur);
    px(ctx, -8, -3, 2, 3, PAL.fur);
    px(ctx, 3, -6, 2, 6, PAL.fur);
    px(ctx, 6, -6, 2, 6, PAL.fur);
    blob(ctx, 0, -10, 6, 4.5, PAL.sweater);
    px(ctx, -5, -7, 10, 1, PAL.sweaterDark);
    plot(ctx, -2, -11, PAL.sweaterPattern);
    plot(ctx, 2, -9, PAL.sweaterPattern);
    blob(ctx, 5, -13, 4.5, 4, PAL.fur);
    blob(ctx, 8.5, -12, 2.5, 1.8, PAL.fur);
    px(ctx, 10, -14, 2, 2, PAL.nose);
    // happy squint eyes + tongue out
    plot(ctx, 5, -14, PAL.eye); plot(ctx, 6, -13, PAL.eye); plot(ctx, 7, -14, PAL.eye);
    px(ctx, 8, -10, 2, 2, PAL.tongue);
    blob(ctx, 1, -14, 2.2, 3, PAL.furShade);
  }

  _drawSitUnused() {}
}

// ---------------- pedestrians ----------------
const PED_SHIRTS = ['#ff7a59', '#2fb5a5', '#9b6bd9', '#4f8fdc', '#e8b23a', '#e85d75'];
const PED_WINTER_COATS = ['#a63d40', '#33518a', '#2f6b4f', '#5a4a7a', '#8a5a2f', '#46536b'];
const PED_HATS = ['#d84343', '#2fb5a5', '#e8b23a', '#9b6bd9', '#f2f2f2'];
const PED_PANTS = ['#4a5568', '#7a5a3b', '#3f4a5a', '#5a6472'];
const PED_SKINS = ['#f2c9a0', '#d9a066', '#a86e42', '#8a5a3b', '#6e4a2f'];
const PED_HAIRS = ['#2e2433', '#5a3b1e', '#8a6a3b', '#c9c2b8', '#1d1a24'];

class Pedestrian {
  constructor(forcedType) {
    const roll = Math.random();
    this.type = forcedType || (roll < 0.07 ? 'cop' : roll < 0.20 ? 'mail'
      : roll < 0.38 ? 'jogger' : 'citizen');
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.x = this.dir === 1 ? -24 : VW + 24;
    this.speed = this.type === 'jogger' ? 46 + Math.random() * 10
      : this.type === 'cop' ? 30 + Math.random() * 8
      : this.type === 'mail' ? 24 + Math.random() * 6
      : 20 + Math.random() * 12;
    this.pts = this.type === 'cop' ? 40 : this.type === 'mail' ? 25
      : this.type === 'jogger' ? 15 : 10;
    const winter = World.theme === 'snowy';
    const shirts = winter ? PED_WINTER_COATS : PED_SHIRTS;
    this.shirt = shirts[Math.floor(Math.random() * shirts.length)];
    this.hatColor = winter && this.type !== 'mail' && this.type !== 'cop' && Math.random() < 0.75
      ? PED_HATS[Math.floor(Math.random() * PED_HATS.length)] : null;
    this.pants = PED_PANTS[Math.floor(Math.random() * PED_PANTS.length)];
    if (this.type === 'cop') { this.shirt = '#2b3a67'; this.pants = '#232c47'; } // uniform beats fashion
    this.skin = PED_SKINS[Math.floor(Math.random() * PED_SKINS.length)];
    this.hair = PED_HAIRS[Math.floor(Math.random() * PED_HAIRS.length)];
    this.state = 'walk';
    this.barks = 0; // barking at a cop counts up to the panic-flee jackpot
    this.sniffAt = -1;
    if (this.type === 'citizen' && Math.random() < 0.45) {
      this.sniffAt = 150 + Math.random() * 230;
    }
    this.phase = Math.random() * 6;
    this.gone = false;
  }

  update(dt) {
    this.phase += dt * (this.state === 'flee' ? 14 : this.type === 'jogger' ? 10 : 7);
    if (this.state === 'walk') {
      if (this.sniffAt > 0 && ((this.dir === 1 && this.x >= this.sniffAt) || (this.dir === -1 && this.x <= this.sniffAt))) {
        this.state = 'sniff'; this.sniffT = 2.5 + Math.random() * 1.8; this.sniffAt = -1;
      } else {
        this.x += this.dir * this.speed * dt;
      }
    } else if (this.state === 'sniff') {
      this.sniffT -= dt;
      if (this.sniffT <= 0) this.state = 'walk';
    } else if (this.state === 'salute') {
      this.saluteT -= dt;
      if (this.saluteT <= 0) this.state = 'walk';
    } else { // flee
      this.x += this.dir * this.speed * 1.7 * dt;
    }
    if (this.x < -30 || this.x > VW + 30) this.gone = true;
  }

  scare() {
    if (this.state === 'flee') return false;
    this.state = 'flee';
    this.dir = this.x < VW / 2 ? -1 : 1;
    return true;
  }

  // Cops don't run — they stop, face the good dog and salute.
  // Re-barking refreshes the salute; only a genuine flee refuses it.
  salute(towardDir) {
    if (this.state === 'flee') return false;
    this.state = 'salute';
    this.saluteT = 1.6;
    if (towardDir) this.dir = towardDir;
    return true;
  }

  drawShadow(ctx) { blob(ctx, this.x, LAYOUT.walkY + 1, 5, 1.5, World.theme === 'snowy' ? PAL.snowDeep : PAL.concreteShade); }

  draw(ctx) {
    this.drawShadow(ctx);
    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(LAYOUT.walkY));
    ctx.scale(this.dir * PED_SCALE, PED_SCALE);
    const flee = this.state === 'flee';
    const sniff = this.state === 'sniff';
    const salute = this.state === 'salute';
    const still = sniff || salute;
    const sway = Math.round(Math.sin(this.phase) * 2);

    // legs
    px(ctx, -3 + (still ? 0 : sway), -6, 2, 6, this.pants);
    px(ctx, 1 - (still ? 0 : sway), -6, 2, 6, this.pants);
    px(ctx, -3, -1, 2, 1, PAL.ink);
    px(ctx, 1, -1, 2, 1, PAL.ink);

    const lean = this.type === 'jogger' ? 1 : 0;
    const torsoY = sniff ? -11 : -13;
    const headY = sniff ? -16 : -19; // hoisted: the salute arm reaches up here too
    // torso + arms
    px(ctx, -4 + lean, torsoY, 8, 7, this.shirt);
    if (flee) {
      px(ctx, -6, torsoY - 3, 2, 5, this.shirt);
      px(ctx, 4, torsoY - 3, 2, 5, this.shirt);
      plot(ctx, -6, torsoY - 4, this.skin);
      plot(ctx, 5, torsoY - 4, this.skin);
    } else if (salute) {
      linePix(ctx, 4, torsoY + 1, 3, headY - 2, this.shirt); // crisp salute to the cap
      plot(ctx, 3, headY - 3, this.skin);
    } else {
      px(ctx, -5 + lean, torsoY + 1 - sway / 2, 2, 5, this.shirt);
      px(ctx, 3 + lean, torsoY + 1 + sway / 2, 2, 5, this.shirt);
    }
    if (this.type === 'mail') {
      px(ctx, -6, torsoY + 3, 3, 4, '#8a5a3b');
      linePix(ctx, -4, torsoY, 2, torsoY + 3, '#6e4429');
    }
    if (this.type === 'cop') {
      px(ctx, -4 + lean, torsoY + 6, 8, 1, '#141d36'); // utility belt
      plot(ctx, -2 + lean, torsoY + 1, PAL.sunMid);    // gold chest badge
    }

    // head
    px(ctx, -3 + lean + (sniff ? 1 : 0), headY, 6, 6, this.skin);
    px(ctx, -3 + lean, headY - 1, 6, 2, this.hair);
    if (this.type === 'mail') {
      px(ctx, -4, headY - 2, 7, 2, '#3f6fb5');
      px(ctx, 2, headY - 1, 3, 1, '#3f6fb5');
    }
    if (this.type === 'cop') {
      px(ctx, -4 + lean, headY - 2, 8, 2, '#1d2a4d'); // police cap
      px(ctx, 3 + lean, headY - 1, 2, 1, '#141d36');  // front brim
      plot(ctx, -1 + lean, headY - 1, PAL.sunMid);    // cap badge
    }
    if (this.type === 'jogger' && !this.hatColor) px(ctx, -3, headY, 6, 1, '#ffffff');
    if (this.hatColor) {
      px(ctx, -3 + lean, headY - 2, 6, 3, this.hatColor); // winter beanie
      plot(ctx, lean, headY - 3, '#ffffff');              // pom-pom
    }
    plot(ctx, 2 + lean, headY + 2, PAL.ink); // eye

    if (flee) {
      if (Math.sin(this.phase * 3) > 0) plot(ctx, 4, headY - 1, PAL.water); // sweat drop
    }
    ctx.restore();
  }
}

// ---------------- butterflies ----------------
class Butterfly {
  constructor(x, y) {
    this.hx = x; this.hy = y;
    this.seed = Math.random() * 10;
    const cols = World.theme === 'snowy' ? PAL.frostColors : PAL.butterflyColors;
    this.color = cols[Math.floor(Math.random() * cols.length)];
    this.flushT = 0;
    this.x = x; this.y = y;
    this.gone = false;
  }
  update(dt, t, daisy) {
    if (this.flushT > 0) {
      this.flushT -= dt;
      // flutter away mostly sideways with a gentle rise, so they never
      // ratchet above the boosted jump's reach
      const away = this.x < daisy.x ? -1 : 1;
      this.x += away * 60 * dt;
      this.y -= 18 * dt;
      if (this.flushT <= 0) { this.hx = clamp(this.x, 20, 400); this.hy = clamp(this.y, 100, 212); }
    } else {
      // only flush when Daisy is on the ground close by: jumping at them
      // should land the catch, not send them fleeing mid-air
      const d = Math.hypot(daisy.x - this.x, (daisy.y - 10) - this.y);
      if (d < 24 && daisy.onGround && daisy.barkT <= 0) { this.flushT = 0.8; return; }
      this.x = this.hx + Math.sin(t * 0.7 + this.seed) * 14;
      this.y = this.hy + Math.sin(t * 1.3 + this.seed * 2) * 8;
    }
    if (this.x < 10 || this.x > VW - 10 || this.y < 60) this.gone = true;
  }
  draw(ctx, t) {
    const flap = Math.abs(Math.sin(t * 9 + this.seed));
    const ry = 1.4 + flap * 2.6;
    const x = Math.round(this.x), y = Math.round(this.y);
    const outline = World.theme === 'snowy' ? '#31506e' : PAL.butterflyDark;
    // two pairs of wings flapping above a little body
    const wy = y - 2 - flap * 1.2;
    blob(ctx, x - 2, wy, 2.8, ry + 0.7, outline);
    blob(ctx, x + 2, wy, 2.8, ry + 0.7, outline);
    blob(ctx, x - 2, wy, 2.1, ry, this.color);
    blob(ctx, x + 2, wy, 2.1, ry, this.color);
    blob(ctx, x - 2, y + 1, 2, ry * 0.5 + 0.6, outline);
    blob(ctx, x + 2, y + 1, 2, ry * 0.5 + 0.6, outline);
    blob(ctx, x - 2, y + 1, 1.4, ry * 0.5, this.color);
    blob(ctx, x + 2, y + 1, 1.4, ry * 0.5, this.color);
    px(ctx, x, y - 2, 1, 3, outline);
    plot(ctx, x - 1, y - 4, outline);
    plot(ctx, x + 1, y - 4, outline);
  }
}

// ---------------- treats ----------------
class Treat {
  constructor(x, y, vx, vy) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.landed = false; this.life = 5; this.rot = 0; this.gone = false;
  }
  update(dt, daisy) {
    if (!this.landed) {
      this.vy += GRAV * dt;
      // nose magnetism: in-flight treats curve gently toward Daisy so a
      // mid-air catch feels like a satisfying snatch instead of a near miss
      if (daisy) {
        const b = daisy.bodyPos();
        const dx = b.x - this.x, dy = b.y - this.y;
        const d = Math.hypot(dx, dy);
        if (d < 34 && d > 1) {
          this.vx += (dx / d) * 300 * dt;
          this.vy += (dy / d) * 300 * dt;
          const sp = Math.hypot(this.vx, this.vy);
          if (sp > 200) { this.vx *= 200 / sp; this.vy *= 200 / sp; }
        }
      }
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.rot += dt * 10;
      if (this.y >= LAYOUT.groundY - 2) {
        this.y = LAYOUT.groundY - 2;
        this.landed = true;
        Particles.dust(this.x, this.y + 2);
      }
    } else {
      this.life -= dt;
      if (this.life <= 0) this.gone = true;
    }
  }
  draw(ctx) {
    const x = Math.round(this.x), y = Math.round(this.y);
    if (this.landed && this.life < 1.2 && Math.sin(this.life * 20) > 0) return; // blink out
    blob(ctx, x, y, 3, this.landed ? 2.4 : 3, PAL.treatDark);
    blob(ctx, x, y - (this.landed ? 0 : 0.5), 2.6, this.landed ? 2 : 2.6, PAL.treat);
    const f = Math.floor(this.rot) % 4;
    plot(ctx, x - 1 + (f % 2), y - 1 + ((f + 1) % 2), PAL.treatDark);
    plot(ctx, x + 1 - ((f + 2) % 2), y + (f % 2), PAL.treatDark);
  }
}

// ---------------- the owner (throws treats, pets Daisy) ----------------
class Owner {
  constructor() {
    this.active = false;
    this.state = 'idle'; // idle | throw | pet
    this.t = 0;
    this.x = 142; this.y = LAYOUT.houseBaseY;
    this.facing = 1;
    this.petTarget = null;
    this.phase = 0;
  }
  startThrow(targetX) {
    this.active = true;
    this.state = 'throw';
    this.t = 0;
    this.facing = targetX >= this.x ? 1 : -1;
    this.targetX = targetX;
    this.released = false;
  }
  startPet(daisy) {
    this.active = true;
    this.state = 'pet';
    this.t = 0;
    this.petTarget = daisy;
    this.x = daisy.x + 26;
    this.y = LAYOUT.groundY; // stand on the lawn beside her, not on the porch
    this.facing = -1;
  }

  // Storm out onto the porch after she barks at the mail carrier.
  yell() {
    this.active = true;
    this.state = 'yell';
    this.t = 0;
    this.x = 150;
    this.y = LAYOUT.houseBaseY;
    this.facing = 1;
  }
  // returns hand world position while winding up
  handPos() {
    const p = clamp(this.t / 0.55, 0, 1);
    const ang = lerp(-2.3, 0.6, p);
    return {
      x: this.x + this.facing * (4 + Math.cos(ang) * 7),
      y: this.y - 16 + Math.sin(ang) * 7,
      released: p >= 0.55,
    };
  }
  update(dt, game) {
    this.phase += dt;
    if (this.state === 'throw') {
      const wasReleased = this.released;
      this.t += dt;
      const h = this.handPos();
      if (!wasReleased && h.released) {
        this.released = true;
        game.releaseTreat(h.x, h.y, this.targetX);
      }
      if (this.t > 1.4) { this.state = 'idle'; this.active = false; }
    } else if (this.state === 'pet') {
      this.t += dt;
    } else if (this.state === 'yell') {
      this.t += dt;
      if (this.t > 3) { this.state = 'idle'; this.active = false; }
    }
  }
  draw(ctx) {
    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y));
    ctx.scale(this.facing * PED_SCALE, PED_SCALE);
    const coat = World.theme === 'snowy' ? '#b0563c' : '#f0a24a'; // winter jacket
    px(ctx, -3, -6, 2, 6, '#7a5a3b');
    px(ctx, 1, -6, 2, 6, '#7a5a3b');
    px(ctx, -4, -13, 8, 7, coat);
    px(ctx, -3, -19, 6, 6, '#f2c9a0');
    px(ctx, -3, -20, 6, 2, '#5a3b1e');
    blob(ctx, -4, -21, 1.8, 1.8, '#5a3b1e'); // bun
    plot(ctx, 2, -17, PAL.ink);
    if (World.theme === 'snowy') {
      px(ctx, -4, -14, 8, 2, '#d84343'); // scarf pulled up against the cold
      px(ctx, 2, -12, 2, 4, '#c23232');
    }
    if (this.state === 'throw') {
      const h = this.handPos();
      const sx = 4, sy = -12;
      linePix(ctx, sx, sy, h.x - this.x, h.y - this.y, coat);
      plot(ctx, h.x - this.x, h.y - this.y, '#f2c9a0');
      plot(ctx, h.x - this.x + 1, h.y - this.y, '#f2c9a0');
      if (!this.released) {
        blob(ctx, h.x - this.x, h.y - this.y - 2, 2.4, 2.4, PAL.treat);
      }
    } else if (this.state === 'pet') {
      const bob = Math.sin(this.phase * 5) * 1.5;
      // arm reaches toward Daisy (local +x is his front, mirrored by facing)
      linePix(ctx, 4, -12, 10, -16 + bob, coat);
      px(ctx, 9, -17 + bob, 3, 2, '#f2c9a0');
    } else if (this.state === 'yell') {
      // one arm jabbing toward the offender
      linePix(ctx, 4, -13, 11, -19, coat);
      px(ctx, 10, -20, 3, 2, '#f2c9a0');
    } else {
      px(ctx, -5, -12, 2, 5, coat);
      px(ctx, 3, -12, 2, 5, coat);
    }
    ctx.restore();

    if (this.state === 'yell') {
      const msg = 'NO DAISY! NOT THE MAILMAN!';
      const w = textWidth(msg, 1);
      const bx = clamp(this.x + 40, w / 2 + 6, VW - w / 2 - 6);
      ctx.globalAlpha = 0.65;
      px(ctx, bx - w / 2 - 4, this.y - 42, w + 8, 11, PAL.ink);
      ctx.globalAlpha = 1;
      drawTextC(ctx, msg, bx, this.y - 40, PAL.paper, 1, null);
    }
  }
}

// ---------------- ambient traffic ----------------
// Car models carry their own shade trios so the polish pass reads at scale.
const CAR_MODELS = [
  { body: '#2fb5a5', dark: '#1f8a7c', lite: '#6fdccd' },
  { body: '#ff7a59', dark: '#d05a3c', lite: '#ffa88c' },
  { body: '#e8b23a', dark: '#bf8d24', lite: '#ffd36e' },
  { body: '#f2f2f2', dark: '#c2c2c2', lite: '#ffffff' },
  { body: '#4f8fdc', dark: '#3670b4', lite: '#8ab8ef' },
  { body: '#b78bff', dark: '#8f5fd9', lite: '#d4b3ff' },
];
class Car {
  constructor() {
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.x = this.dir === 1 ? -60 : VW + 60;
    this.speed = 55 + Math.random() * 28;
    this.model = CAR_MODELS[Math.floor(Math.random() * CAR_MODELS.length)];
    this.rack = Math.random() < 0.4; // some haul a roof rack + suitcase
    this.gone = false;
    this.puffT = 0;
  }
  update(dt) {
    this.x += this.dir * this.speed * dt;
    this.puffT -= dt;
    if (this.puffT <= 0) {
      this.puffT = 0.35;
      Particles.emit(this.x - this.dir * 46, 262, -this.dir * 8, -6, 0, 0.5, PAL.cloudShade, 1);
    }
    if (this.x < -70 || this.x > VW + 70) this.gone = true;
  }
  draw(ctx) {
    const m = this.model;
    const d = this.dir;
    const y = 264; // wheel base line
    const bob = Math.round(Math.sin(this.x * 0.1) * 0.5);
    const cy = y + bob;

    // ground shadow keeps it planted on the asphalt
    blob(ctx, this.x, 268, 42, 3, PAL.asphaltDark);

    // roof rack cargo (behind the cabin silhouette)
    if (this.rack) {
      px(ctx, this.x - 14, cy - 36, 28, 3, PAL.woodDark);
      px(ctx, this.x - 6, cy - 40, 14, 4, '#8a5a3b');
      px(ctx, this.x - 1, cy - 40, 2, 4, PAL.treatDark);
    }

    // body tub + cabin greenhouse
    blob(ctx, this.x, cy - 8, 42, 8, m.body);
    px(ctx, this.x - 20, cy - 32, 40, 20, m.body);
    px(ctx, this.x - 20, cy - 32, 40, 2, m.lite);   // roof highlight
    if (World.theme === 'snowy') px(ctx, this.x - 19, cy - 34, 38, 2, PAL.snow);
    blob(ctx, this.x - 26, cy - 8, 9, 6, m.body);   // fender bulges
    blob(ctx, this.x + 26, cy - 8, 9, 6, m.body);

    // glass: windshield + rear window with a B-pillar between
    const wx0 = d === 1 ? this.x + 2 : this.x - 18;
    const wx1 = d === 1 ? this.x - 18 : this.x + 2;
    px(ctx, wx0, cy - 28, 16, 10, PAL.skyLow);
    px(ctx, wx1, cy - 28, 16, 10, PAL.skyLow);
    plot(ctx, wx0 + 2, cy - 27, '#ffffff');         // glints
    plot(ctx, wx0 + 3, cy - 26, '#ffffff');
    plot(ctx, wx1 + 2, cy - 27, '#ffffff');
    plot(ctx, wx1 + 3, cy - 26, '#ffffff');
    px(ctx, this.x - 1, cy - 30, 3, 14, m.dark);    // B-pillar
    px(ctx, wx0, cy - 19, 16, 1, PAL.metalDark);    // glass bottom trim

    // bodywork: skirt shade, hood/trunk highlights, door seam + handle
    px(ctx, this.x - 42, cy - 4, 84, 2, m.dark);
    const hood = d === 1 ? this.x + 16 : this.x - 40;
    px(ctx, hood, cy - 12, 24, 2, m.lite);
    px(ctx, d === 1 ? this.x - 40 : this.x + 22, cy - 12, 18, 1, m.lite);
    px(ctx, this.x + (d === 1 ? -6 : 5), cy - 26, 1, 12, m.dark);
    px(ctx, this.x + (d === 1 ? -3 : 8), cy - 20, 2, 1, PAL.metal);
    px(ctx, d === 1 ? this.x + 20 : this.x - 22, cy - 26, 2, 2, m.dark); // mirror

    // bumpers, lamps
    px(ctx, d === 1 ? this.x + 42 : this.x - 46, cy - 10, 4, 3, PAL.metal);
    px(ctx, d === 1 ? this.x - 46 : this.x + 42, cy - 10, 4, 3, PAL.metal);
    px(ctx, d === 1 ? this.x + 40 : this.x - 43, cy - 14, 3, 4, PAL.sunMid);
    plot(ctx, d === 1 ? this.x + 39 : this.x + 44, cy - 13, PAL.sunCore);
    px(ctx, d === 1 ? this.x - 43 : this.x + 41, cy - 14, 2, 4, PAL.hydrant);

    // wheels with turning hubs
    for (const side of [-1, 1]) {
      const wx = this.x + side * 26;
      blob(ctx, wx, cy, 6, 6, PAL.ink);
      blob(ctx, wx, cy, 3, 3, PAL.metal);
      const spoke = Math.floor(this.x / 7) % 4;
      plot(ctx, wx + (spoke === 0 ? 2 : spoke === 2 ? -2 : 0), cy + (spoke === 1 ? 2 : spoke === 3 ? -2 : 0), PAL.metalDark);
    }
  }
}