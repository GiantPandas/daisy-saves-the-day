// ============================================================
// The scene: sunny corner lot. Static parts (sky ramp, house,
// streets, fence, yard props) are pre-rendered once to
// offscreen canvases; sun rays, clouds, birds and chimney
// smoke are animated on top each frame.
// ============================================================
'use strict';

const World = {
  bg: null,
  theme: 'sunny', // sunny | snowy — the second level
  clouds: [
    { x0: 40, y: 34, s: 1.0, spd: 3.2 },
    { x0: 210, y: 58, s: 0.7, spd: 2.1 },
    { x0: 350, y: 22, s: 1.2, spd: 4.0 },
  ],

  snowy() { return this.theme === 'snowy'; },

  // Scene color lookup: winter overrides fall back to the sunny palette.
  C(key) {
    return (this.snowy() && WINTER_MAP[key]) || PAL[key];
  },

  init() {
    this.bg = document.createElement('canvas');
    this.bg.width = VW; this.bg.height = VH;
    const ctx = this.bg.getContext('2d');
    const rnd = mulberry32(20261213);

    this._buildSky();
    this._distant(ctx, rnd);
    this._streetAndWalk(ctx, rnd);
    this._crossStreet(ctx);
    this._lawn(ctx, rnd);
    this._house(ctx);
    this._fence(ctx);
    this._tree(ctx, rnd);
    this._props(ctx, rnd);
  },

  // ---------- distant land behind everything ----------
  _distant(ctx, rnd) {
    px(ctx, 0, LAYOUT.horizonY - 6, VW, 6, this.C('haze'));
    // the far field receding from the horizon down to our lawn line
    px(ctx, 0, LAYOUT.horizonY, VW, LAYOUT.lawnTopY - LAYOUT.horizonY, this.C('grass'));
    px(ctx, 0, LAYOUT.horizonY, VW, 9, this.C('treeLine'));
    for (let x = 0; x < VW; x += 2) {
      plot(ctx, x, LAYOUT.horizonY + 9 + (x % 4), this.C('treeLine'));
      plot(ctx, x + 1, LAYOUT.horizonY + 10 + ((x + 2) % 4), this.C('grass'));
    }
    // distant bushes for depth
    for (let i = 0; i < 26; i++) {
      const x = rnd() * VW;
      const y = 148 + rnd() * 34;
      blob(ctx, x, y, 3 + rnd() * 4, 2 + rnd() * 2, rnd() < 0.5 ? this.C('treeLine') : this.C('treeLineDark'));
      if (this.snowy()) plot(ctx, x, y - 2, PAL.snow); // snow dusting
    }
    for (let i = 0; i < 110; i++) {
      const x = rnd() * VW, y = 146 + rnd() * 48;
      plot(ctx, x, y, this.C('grassDark'));
      if (i % 3 === 0) px(ctx, x, y, 2, 1, this.C('grassDark'));
    }
    // tiny wildflowers dotting the far field
    if (!this.snowy()) {
      for (let i = 0; i < 16; i++) {
        plot(ctx, rnd() * VW, 152 + rnd() * 40, rnd() < 0.5 ? '#ffffff' : PAL.sunMid);
      }
    }
    // tree line blobs — evergreens in winter, with snow caps on top;
    // varied heights and a few gaps keep the wall from reading flat
    for (let x = -6; x < VW + 6; x += 7) {
      if (rnd() < 0.13) continue; // breathing gaps in the canopy
      const h = 5 + rnd() * 12;
      blob(ctx, x, LAYOUT.horizonY - 4 - h / 2, 5, h / 2 + 2, this.C('treeLineDark'));
      if (this.snowy()) {
        plot(ctx, x - 1, LAYOUT.horizonY - 6 - h, PAL.snow);
        plot(ctx, x + 1, LAYOUT.horizonY - 5 - h, PAL.snow);
      }
    }
    for (let x = -2; x < VW + 4; x += 11) {
      const h = 4 + rnd() * 8;
      blob(ctx, x, LAYOUT.horizonY - 5 - h / 2, 4, h / 2 + 1, this.C('treeLine'));
      plot(ctx, x - 1, LAYOUT.horizonY - 6 - h, this.C('grassLite')); // lit crown
      plot(ctx, x + 1, LAYOUT.horizonY - 5 - h, this.C('grassLite'));
      if (this.snowy()) plot(ctx, x, LAYOUT.horizonY - 7 - h, PAL.snow);
    }
    // neighbor house peeking on the far left
    px(ctx, 0, 156, 40, LAYOUT.houseBaseY - 156, PAL.neighborWall);
    for (let y = 140; y < 158; y++) {
      const hw = Math.round((y - 140) * 1.4);
      px(ctx, 20 - hw, y, hw * 2 + 1, 1, this.snowy() ? PAL.snow : PAL.neighborRoof);
    }
    px(ctx, 6, 164, 8, 8, PAL.windowGlow);
    px(ctx, 5, 163, 10, 1, PAL.trim);
  },

  // ---------- the perpendicular street (makes it a corner lot) ----------
  _crossStreet(ctx) {
    for (let y = LAYOUT.horizonY; y < 246; y++) {
      const t = (y - LAYOUT.horizonY) / (246 - LAYOUT.horizonY);
      const x0 = lerp(448, 416, t);
      const x1 = lerp(464, 478, t);
      // sidewalks hugging the road
      const sw = Math.round(7 * (0.35 + t));
      px(ctx, x0 - sw, y, sw, 1, this.C('concrete'));
      px(ctx, x0 - sw, y, 1, 1, this.C('curb'));
      px(ctx, x1, y, Math.round(sw * 0.8), 1, this.C('concrete'));
      // asphalt
      px(ctx, x0, y, Math.round(x1 - x0), 1, this.C('asphalt'));
      if (this.snowy()) { // plow drifts hugging the road edges
        px(ctx, x0, y, 2, 1, PAL.snowShade);
        px(ctx, x1 - 2, y, 2, 1, PAL.snowShade);
      }
      // center dashes
      if (Math.floor(y / 6) % 2 === 0) {
        const w = Math.max(1, Math.round(1 + t * 2));
        px(ctx, (x0 + x1) / 2 - w / 2, y, w, 1, PAL.line);
      }
    }
    // zebra stripes where it meets the main street (drawn over asphalt)
    for (let x = 421; x <= 471; x += 9) px(ctx, x, 250, 3, 16, PAL.line);
    px(ctx, 416, 245, 62, 1, PAL.concreteShade); // far curb of the intersection
  },

  // ---------- main street + sidewalk ----------
  _streetAndWalk(ctx, rnd) {
    px(ctx, 0, LAYOUT.streetTopY, VW, VH - LAYOUT.streetTopY, this.C('asphalt'));
    px(ctx, 0, LAYOUT.streetTopY, VW, 2, this.C('asphaltDark'));
    for (let x = 4; x < VW; x += 18) px(ctx, x, 256, 10, 3, PAL.line);
    // cracks + manhole
    linePix(ctx, 90, 250, 110, 266, this.C('asphaltDark'));
    linePix(ctx, 300, 262, 330, 252, this.C('asphaltDark'));
    blob(ctx, 210, 263, 5, 3, PAL.metalDark);
    blob(ctx, 210, 263, 3, 2, PAL.metal);
    if (this.snowy()) { // icy sheen patches on the plowed road
      blob(ctx, 130, 259, 16, 3, '#7f8da6');
      blob(ctx, 330, 263, 20, 3, '#7f8da6');
      plot(ctx, 124, 258, '#dfe9f6');
      plot(ctx, 336, 262, '#dfe9f6');
    }

    px(ctx, 0, 232, VW, 14, this.C('concrete'));
    px(ctx, 0, 232, VW, 2, this.C('curb'));
    for (let x = 12; x < VW; x += 26) px(ctx, x, 234, 1, 12, this.C('crack'));
    linePix(ctx, 60, 236, 74, 244, this.C('crack'));
    linePix(ctx, 350, 235, 338, 245, this.C('crack'));
    // weeds in the slab joints (snow creep in winter)
    for (let i = 0; i < 14; i++) {
      const x = Math.floor(rnd() * VW);
      plot(ctx, x, 233, this.C('grassDark'));
      plot(ctx, x + 1, 232, this.C('grass'));
    }
    if (this.snowy()) { // plowed bank along the curb edge
      for (let x = 0; x < VW; x += 4) px(ctx, x, 244 + (x % 3 === 0 ? 0 : 1), 4, 2, PAL.snow);
    }
  },

  // ---------- the lovely lawn ----------
  _lawn(ctx, rnd) {
    // the lot ends where the crossing sidewalk begins
    px(ctx, 0, LAYOUT.lawnTopY, 416, 232 - LAYOUT.lawnTopY, this.C('grass'));
    // mowing texture: seeded tufts and dry patches (snow sparkle in winter)
    for (let i = 0; i < 420; i++) {
      const x = Math.floor(rnd() * 410);
      const y = 200 + Math.floor(rnd() * 31);
      const c = rnd() < 0.5 ? this.C('grassDark') : this.C('grassLite');
      if (rnd() < 0.7) plot(ctx, x, y, c);
      else px(ctx, x, y, 2, 1, c);
    }
    for (let i = 0; i < 5; i++) {
      blob(ctx, rnd() * 400, 206 + rnd() * 22, 4, 2, this.C('grassLite'));
    }
    // walkway from the porch to the sidewalk
    px(ctx, 116, LAYOUT.lawnTopY, 18, 232 - LAYOUT.lawnTopY, this.C('concrete'));
    for (let y = 204; y < 232; y += 7) px(ctx, 116, y, 18, 1, this.C('crack'));
    px(ctx, 116, LAYOUT.lawnTopY, 1, 34, this.C('concreteShade'));
    px(ctx, 133, LAYOUT.lawnTopY, 1, 34, this.C('concreteShade'));
    if (this.snowy()) { // shoveled clean, snow piled in ridges at the edges
      px(ctx, 113, LAYOUT.lawnTopY, 3, 34, PAL.snow);
      px(ctx, 134, LAYOUT.lawnTopY, 3, 34, PAL.snow);
    }
  },

  // ---------- the house ----------
  _house(ctx) {
    const bx = 52, bw = 150, topY = 132, baseY = LAYOUT.houseBaseY;
    const snowy = this.snowy();
    // roof mass (iconic triangle) — shingles in summer, snow load in winter
    const peakX = bx + bw / 2, peakY = 104;
    for (let y = peakY; y < topY; y++) {
      const hw = Math.round(((y - peakY) / (topY - peakY)) * (bw / 2 + 6));
      px(ctx, peakX - hw, y, hw * 2 + 1, 1, snowy ? PAL.snowCover : PAL.roof);
    }
    for (let y = peakY + 3; y < topY; y += 4) {
      const hw = Math.round(((y - peakY) / (topY - peakY)) * (bw / 2 + 6));
      px(ctx, peakX - hw, y, hw * 2 + 1, 1, snowy ? PAL.snowShade : PAL.roofDark);
    }
    // ridge + bargeboard highlights (snow edges in winter)
    px(ctx, peakX - 10, peakY, 20, 2, snowy ? '#ffffff' : PAL.roofLite);
    linePix(ctx, peakX, peakY, peakX - bw / 2 - 6, topY, snowy ? PAL.snowShade : PAL.roofLite);
    linePix(ctx, peakX, peakY, peakX + bw / 2 + 6, topY, snowy ? PAL.snowShade : PAL.roofLite);
    // eaves fascia (+ icicles in winter)
    px(ctx, bx - 8, topY - 2, bw + 16, 3, PAL.trim);
    if (snowy) {
      for (let x = bx - 6; x < bx + bw + 6; x += 6) {
        px(ctx, x, topY + 1, 1, 2 + ((x * 5) % 3), '#dff0fb');
      }
    }

    // chimney piercing the right slope
    px(ctx, 168, 96, 12, 36, PAL.chimney);
    px(ctx, 177, 96, 3, 36, PAL.chimneyDark);
    px(ctx, 166, 94, 16, 4, PAL.chimneyDark);
    px(ctx, 168, 98, 2, 2, PAL.chimneyDark);
    if (snowy) px(ctx, 165, 91, 18, 3, PAL.snow);

    // walls
    px(ctx, bx, topY, bw, baseY - topY, PAL.wall);
    px(ctx, bx + bw - 6, topY, 6, baseY - topY, PAL.wallShade);
    px(ctx, bx, topY, 3, baseY - topY, PAL.trim);
    px(ctx, bx + bw - 3, topY, 3, baseY - topY, PAL.trim);
    // eave shadow + faint siding seams give the flat wall depth
    ctx.globalAlpha = 0.45;
    px(ctx, bx + 3, topY + 1, bw - 6, 2, PAL.wallShade);
    for (let y = topY + 9; y < baseY - 5; y += 11) px(ctx, bx + 3, y, bw - 6, 1, PAL.wallShade);
    ctx.globalAlpha = 1;
    // foundation
    px(ctx, bx, baseY - 4, bw, 4, PAL.crack);

    // door with awning + porch steps
    px(ctx, 112, 164, 28, 4, snowy ? PAL.snowShade : PAL.roofDark);
    px(ctx, 112, 164, 28, 1, PAL.trim);
    if (snowy) px(ctx, 111, 161, 30, 3, PAL.snow);
    px(ctx, 118, 170, 16, 28, PAL.doorDark);
    px(ctx, 120, 172, 12, 26, PAL.door);
    plot(ctx, 130, 184, PAL.knob);
    px(ctx, 122, 174, 8, 6, PAL.windowGlow); // door window
    px(ctx, 114, baseY, 24, 4, PAL.porch);
    px(ctx, 111, baseY + 4, 30, 4, PAL.porchShade);

    // windows helper
    const win = (x, y, box) => {
      px(ctx, x - 4, y, 4, 16, PAL.shutter);
      px(ctx, x + 18, y, 4, 16, PAL.shutter);
      px(ctx, x - 1, y - 1, 20, 18, PAL.trim);
      px(ctx, x, y, 18, 16, PAL.windowGlow);
      px(ctx, x + 8, y, 2, 16, PAL.trim);
      px(ctx, x, y + 7, 18, 2, PAL.trim);
      px(ctx, x - 2, y + 16, 22, 2, PAL.trim);
      if (box) {
        px(ctx, x - 1, y + 18, 20, 5, PAL.wood);
        if (this.snowy()) {
          px(ctx, x - 1, y + 15, 20, 3, PAL.snow); // the box rests under snow
        } else {
          for (let i = 0; i < 3; i++) {
            px(ctx, x + 1 + i * 6, y + 15, 4, 3, '#e23b5a');
            plot(ctx, x + 2 + i * 6, y + 14, '#ff6b84');
          }
        }
      }
    };
    win(66, 142, false);
    win(152, 142, false);
    win(66, 162, true);
    win(152, 162, false);
  },

  // ---------- white picket fence in front of the house ----------
  _fence(ctx) {
    const y0 = 184, y1 = LAYOUT.houseBaseY;
    px(ctx, 4, 188, 400, 2, PAL.fenceShade);
    px(ctx, 4, 194, 400, 2, PAL.fenceShade);
    for (let x = 6; x < 404; x += 6) {
      if (x > 112 && x < 136) continue; // gap at the walkway
      px(ctx, x, y0 + 1, 3, y1 - y0 - 1, PAL.fence);
      plot(ctx, x + 1, y0, PAL.fence);
      px(ctx, x + 2, y0 + 1, 1, y1 - y0 - 1, PAL.fenceShade);
    }
    // soft contact shadow where the fence meets the lawn
    ctx.globalAlpha = 0.28;
    px(ctx, 4, y1, 400, 2, this.C('grassDark'));
    ctx.globalAlpha = 1;
  },

  // ---------- shade tree (butterfly habitat) ----------
  _tree(ctx, rnd) {
    px(ctx, 36, 150, 7, 48, PAL.wood);
    px(ctx, 41, 150, 2, 48, PAL.woodDark);
    linePix(ctx, 40, 160, 52, 148, PAL.wood);
    linePix(ctx, 40, 170, 28, 158, PAL.wood);
    if (this.snowy()) {
      // snow-capped evergreen: three stacked tiers, heavy snow on each edge
      const cx = 40;
      for (let tier = 0; tier < 3; tier++) {
        const baseY = 152 - tier * 13; // 152, 139, 126
        const hw = 25 - tier * 7;      // 25, 18, 11
        for (let r = 0; r < 12; r++) {
          const w2 = Math.round(hw * (r / 11));
          px(ctx, cx - w2, baseY - 12 + r, w2 * 2 + 1, 1,
            r >= 9 ? PAL.treeLineDark : PAL.treeLine);
        }
        // snow clumps heavy on the branch edges + a shaded underside line
        px(ctx, cx - hw - 1, baseY - 3, 4, 3, PAL.snow);
        px(ctx, cx + hw - 3, baseY - 3, 4, 3, PAL.snow);
        px(ctx, cx - hw + 2, baseY - 1, Math.round(hw * 2) - 3, 1, PAL.snowShade);
      }
      px(ctx, cx - 2, 112, 4, 3, PAL.snow); // snowy tip
      for (let i = 0; i < 7; i++) {
        plot(ctx, 22 + rnd() * 36, 118 + rnd() * 30, '#ffffff');
      }
    } else {
      blob(ctx, 40, 142, 28, 17, PAL.treeLineDark);
      blob(ctx, 38, 137, 23, 13, PAL.treeLine);
      for (let i = 0; i < 7; i++) {
        blob(ctx, 22 + rnd() * 36, 126 + rnd() * 14, 3, 2, PAL.grassLite);
      }
    }
  },

  // ---------- yard props: doghouse, bowl, ball, sign, mailbox, etc ----------
  _props(ctx, rnd) {
    // doghouse
    px(ctx, 348, 218, 20, 12, PAL.wood);
    px(ctx, 364, 218, 4, 12, PAL.woodDark);
    for (let y = 212; y < 219; y++) {
      const hw = Math.round((y - 211) * 2.2);
      px(ctx, 358 - hw, y, hw * 2 + 1, 1, this.snowy() ? PAL.snow : PAL.roofDark);
    }
    blob(ctx, 357, 226, 4, 4, '#4a3320');
    drawBoneIcon(ctx, 353, 218, PAL.fur, null);

    // water bowl + ball
    blob(ctx, 376, 228, 5, 2, PAL.metalDark);
    blob(ctx, 376, 227, 4, 1, this.C('water'));
    if (this.snowy()) plot(ctx, 375, 227, '#ffffff'); // frozen over
    blob(ctx, 390, 227, 3, 3, PAL.hydrant);
    px(ctx, 388, 226, 5, 1, PAL.fur);
    if (this.snowy()) blob(ctx, 390, 229, 4, 2, PAL.snow); // ball half-buried

    // corner mailbox
    px(ctx, 424, 232, 3, 8, PAL.woodDark);
    px(ctx, 420, 226, 11, 6, PAL.metalDark);
    px(ctx, 420, 226, 11, 2, PAL.metal);
    px(ctx, 429, 224, 2, 3, PAL.hydrant);
    if (this.snowy()) px(ctx, 419, 224, 13, 2, PAL.snow);

    // sprinkler head in the lawn (arcs animate on top)
    px(ctx, 179, 222, 3, 6, PAL.metalDark);
    plot(ctx, 180, 221, PAL.metal);

    // stop sign at the corner
    px(ctx, 407, 214, 2, 18, PAL.metalDark);
    blob(ctx, 408, 211, 5, 5, PAL.hydrant);
    plot(ctx, 404, 211, PAL.fur); plot(ctx, 412, 211, PAL.fur);
    plot(ctx, 408, 207, PAL.fur); plot(ctx, 408, 215, PAL.fur);
    if (this.snowy()) px(ctx, 404, 205, 9, 2, PAL.snow);

    // fire hydrant on the sidewalk (slim and tall, not squat)
    px(ctx, 93, 243, 9, 2, PAL.concreteShade);   // base plate
    px(ctx, 95, 233, 6, 10, PAL.hydrant);        // barrel
    px(ctx, 99, 233, 2, 10, PAL.hydrantDark);    // shaded side
    px(ctx, 95, 240, 6, 1, PAL.hydrantDark);     // base ring
    blob(ctx, 98, 232, 3.5, 2.5, PAL.hydrant);   // dome
    px(ctx, 97, 228, 3, 3, PAL.hydrantDark);     // pentagon nut
    plot(ctx, 98, 228, PAL.metal);
    blob(ctx, 93, 237, 2, 2, PAL.hydrantDark);   // side nozzles
    blob(ctx, 103, 237, 2, 2, PAL.hydrantDark);
    plot(ctx, 92, 237, PAL.metal);
    plot(ctx, 104, 237, PAL.metal);
    px(ctx, 95, 236, 6, 1, PAL.hydrantDark);     // mid flange
    if (this.snowy()) {
      blob(ctx, 98, 230, 3, 1.5, PAL.snow);      // cap on the dome
      px(ctx, 95, 235, 6, 1, PAL.snowShade);     // dusting on the flange
    }

    // street lamp on the left
    px(ctx, 14, 206, 3, 38, PAL.metalDark);
    px(ctx, 14, 204, 10, 3, PAL.metalDark);
    blob(ctx, 24, 209, 2, 2, PAL.sunMid);
    if (this.snowy()) px(ctx, 14, 203, 10, 1, PAL.snow);

    // hedge bordering the crossing sidewalk
    blob(ctx, 408, 224, 7, 6, this.C('treeLineDark'));
    blob(ctx, 406, 218, 6, 5, this.C('treeLine'));
    plot(ctx, 404, 216, this.C('grassLite'));
    plot(ctx, 410, 220, this.C('grassLite'));
    if (this.snowy()) {
      blob(ctx, 406, 215, 5, 2.5, PAL.snow);
      blob(ctx, 410, 221, 4, 2, PAL.snow);
    }

    if (this.snowy()) {
      // wind-drifted mounds where the flowers used to be...
      for (let i = 0; i < 8; i++) {
        const x = 14 + rnd() * 390;
        const y = 204 + rnd() * 24;
        blob(ctx, x, y, 4 + rnd() * 5, 2, PAL.snow);
        plot(ctx, x - 2, y + 2, PAL.snowShade);
      }
      // ...and the snowman, proudly on duty
      this._snowman(ctx);
    } else {
      // flowers: daisies by the tree, tulips along the fence line
      for (let i = 0; i < 9; i++) {
        drawFlower(ctx, 18 + Math.floor(rnd() * 60), 206 + Math.floor(rnd() * 22), 'daisy');
      }
      for (let i = 0; i < 14; i++) {
        const x = 210 + Math.floor(rnd() * 190);
        if (x > 112 && x < 140) continue;
        const kinds = ['tulipR', 'tulipY', 'tulipP'];
        drawFlower(ctx, x, 203 + Math.floor(rnd() * 6), kinds[Math.floor(rnd() * 3)]);
      }
    }
  },

  // ---------- the winter level's snowman ----------
  _snowman(ctx) {
    const x = 300;
    blob(ctx, x, 229, 5, 2, PAL.snowDeep);      // contact shadow on the snow
    // shade rims first (slightly larger, offset down), snow stacked on top
    blob(ctx, x, 225, 7.5, 6.5, PAL.snowShade); // body rim
    blob(ctx, x, 224, 7, 6, PAL.snow);
    blob(ctx, x, 215, 5.5, 5, PAL.snowShade);   // head rim
    blob(ctx, x, 214, 5, 4.5, PAL.snow);
    plot(ctx, x - 2, 213, PAL.eye);                // coal eyes
    plot(ctx, x + 2, 213, PAL.eye);
    px(ctx, x + 3, 215, 3, 1, '#e8722f');          // carrot nose
    plot(ctx, x + 5, 215, '#c95f22');
    px(ctx, x - 4, 217, 9, 2, PAL.sweater);        // scarf, Daisy-red
    px(ctx, x + 3, 218, 2, 4, PAL.sweaterDark);
    plot(ctx, x, 222, PAL.eye);                    // coal buttons
    plot(ctx, x, 225, PAL.eye);
    linePix(ctx, x - 6, 217, x - 12, 210, PAL.woodDark); // stick arms
    linePix(ctx, x + 6, 217, x + 12, 209, PAL.woodDark);
    plot(ctx, x - 12, 209, PAL.woodDark);
    plot(ctx, x + 12, 208, PAL.woodDark);
  },

  // ---------- animated sky ----------
  drawSky(ctx, t) {
    ctx.drawImage(this.sky, 0, 0);

    // sun: breathing halo, shimmering rays, then the disc
    const sx = 398, sy = 44;
    ctx.globalAlpha = 0.32 + Math.sin(t * 0.8) * 0.12;
    ringPix(ctx, sx, sy, 18, this.C('sunRay'));
    ctx.globalAlpha = 0.16;
    ringPix(ctx, sx, sy, 21, this.C('sunRay'));
    ctx.globalAlpha = 1;
    for (let i = 0; i < 12; i++) {
      const a = t * 0.12 + (i * Math.PI) / 6;
      const r1 = 25 + Math.sin(t * 0.9 + i * 1.7) * 3;
      linePix(ctx, sx + Math.cos(a) * 17, sy + Math.sin(a) * 17,
                   sx + Math.cos(a) * r1, sy + Math.sin(a) * r1, this.C('sunRay'));
    }
    blob(ctx, sx, sy, 15, 15, this.C('sunMid'));
    blob(ctx, sx, sy, 11, 11, this.C('sunCore'));

    // drifting clouds
    for (const c of this.clouds) {
      const x = ((c.x0 + t * c.spd) % (VW + 90)) - 45;
      const y = c.y, s = c.s;
      blob(ctx, x, y + 2 * s, 10 * s, 4 * s, PAL.cloudShade);
      blob(ctx, x - 7 * s, y + 2 * s, 6 * s, 3 * s, PAL.cloudShade);
      blob(ctx, x + 7 * s, y + 2 * s, 7 * s, 3 * s, PAL.cloudShade);
      blob(ctx, x - 11 * s, y + 1 * s, 4 * s, 2 * s, PAL.cloudShade); // trailing shade lobe
      blob(ctx, x, y, 10 * s, 4 * s, PAL.cloud);
      blob(ctx, x - 7 * s, y, 6 * s, 3 * s, PAL.cloud);
      blob(ctx, x + 7 * s, y, 7 * s, 3 * s, PAL.cloud);
      blob(ctx, x + 2 * s, y - 3 * s, 5 * s, 2.5 * s, PAL.cloud); // top puff
    }

    // occasional bird flock crossing the sky
    const cyc = t % 19;
    if (cyc < 8) {
      const bx = -20 + (cyc / 8) * (VW + 40);
      for (let i = 0; i < 3; i++) {
        const x = bx + i * 9, y = 46 + i * 5 + Math.sin(t * 6 + i) * 2;
        const up = Math.sin(t * 10 + i * 2) > 0;
        plot(ctx, x, y, PAL.bird);
        plot(ctx, x - 1, y + (up ? -1 : 1), PAL.bird);
        plot(ctx, x + 1, y + (up ? -1 : 1), PAL.bird);
      }
    }
  },

  // Baked sky: a 13-step staircase ramp between the four anchor colors.
  // Small steps keep it reading as one smooth gradient instead of hard
  // bands with dotted seams (rebuilt whenever the theme changes).
  _buildSky() {
    this.sky = document.createElement('canvas');
    this.sky.width = VW; this.sky.height = LAYOUT.horizonY;
    const ctx = this.sky.getContext('2d');
    const anchors = [this.C('skyTop'), this.C('skyMid'), this.C('skyLow'), this.C('skyHorizon')];
    const cols = [];
    for (let s = 0; s < anchors.length - 1; s++) {
      for (let k = 0; k < 4; k++) cols.push(mixHex(anchors[s], anchors[s + 1], k / 4));
    }
    cols.push(anchors[anchors.length - 1]);
    const H = this.sky.height, n = cols.length;
    for (let i = 0; i < n; i++) {
      const y0 = Math.round((i * H) / n), y1 = Math.round(((i + 1) * H) / n);
      px(ctx, 0, y0, VW, y1 - y0, cols[i]);
    }
  },

  // ---------- chimney smoke (drawn after the static layer) ----------
  drawSmoke(ctx, t) {
    const n = this.snowy() ? 6 : 4; // the chimney works harder in winter
    for (let k = 0; k < n; k++) {
      const p = ((t * 0.45) + k * 0.25) % 1;
      const x = 174 + Math.sin(p * 7 + k * 2) * 3 + p * 8;
      const y = 92 - p * 30;
      const r = 2 + p * 3;
      ctx.globalAlpha = clamp(1 - p * 0.9, 0, 1);
      blob(ctx, x, y, r, r * 0.8, PAL.smoke);
      ctx.globalAlpha = 1;
    }
  },

  // ---------- sprinkler arcs (animated over the static layer) ----------
  drawSprinkler(ctx, t) {
    if (this.snowy()) return; // frozen solid until spring
    const cyc = t % 9;
    if (cyc >= 3.2) return; // rests between waterings
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 16; i++) {
        const p = ((i / 16) + cyc * 1.1) % 1;
        const dx = side * (4 + p * 34);
        const dy = -p * (1 - p) * 46 - 2;
        px(ctx, 180 + dx, 222 + dy, 1, 1, p > 0.75 ? PAL.fur : PAL.water);
      }
    }
  },

  // ---------- falling snow (drawn above the entities) ----------
  drawWeather(ctx, t) {
    if (!this.snowy()) return;
    for (let i = 0; i < 52; i++) {
      const sx = (i * 137.5) % VW;
      const sy = (i * 89.3) % VH;
      const fall = 13 + (i % 5) * 6;
      const y = (sy + t * fall) % VH;
      const x = (sx + t * (5 + (i % 3) * 4) + Math.sin(t * 1.3 + i * 2.1) * 9 + VH * 2) % VW;
      ctx.globalAlpha = 0.35 + (i % 3) * 0.2;
      const big = i % 9 === 0;
      px(ctx, x, y, big ? 2 : 1, big ? 2 : 1, i % 7 === 0 ? PAL.snowDeep : '#ffffff');
      ctx.globalAlpha = 1;
    }
  },

  draw(ctx, t) {
    this.drawSky(ctx, t);
    ctx.drawImage(this.bg, 0, 0);
    this.drawSmoke(ctx, t);
    this.drawSprinkler(ctx, t);
  },
};