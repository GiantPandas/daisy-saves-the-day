// ============================================================
// Small hand-authored pixel maps (hearts, ice cream, sparkle).
// Characters & dog are drawn procedurally in entities.js so they
// can animate smoothly; these bits stay as fixed maps.
// ============================================================
'use strict';

const SPRITES = {
  HEART: [
    '.XX.XX.',
    'XXXXXXX',
    'XXXXXXX',
    '.XXXXX.',
    '..XXX..',
    '...X...',
  ],
  HEART_PAL: { X: PAL.heart },

  ICE_CREAM: [
    '...R...',
    '..VVV..',
    '.SVVVS.',
    '.VVSVV.',
    '..VVV..',
    '.WWWWW.',
    '..WWW..',
    '..WWW..',
    '...W...',
  ],
  ICE_CREAM_PAL: {
    R: '#e23b3b',
    V: '#fff3d6',
    S: '#ff7fa8',
    W: '#e0a458',
  },

  SPARKLE: [
    '..X..',
    '.XXX.',
    'XXXXX',
    '.XXX.',
    '..X..',
  ],

  BONE: [
    'XX...XX',
    'XXXXXXX',
    '.XXXXX.',
    'XXXXXXX',
    'XX...XX',
  ],
};

// Pixel bone icon for the HUD (drawn as two knob pairs + shaft).
function drawBoneIcon(ctx, x, y, c, shade) {
  blob(ctx, x + 1, y + 1, 1.6, 1.6, c);
  blob(ctx, x + 1, y + 3, 1.6, 1.6, c);
  blob(ctx, x + 7, y + 1, 1.6, 1.6, c);
  blob(ctx, x + 7, y + 3, 1.6, 1.6, c);
  px(ctx, x + 1, y + 1, 7, 2, c);
  if (shade) px(ctx, x + 1, y + 3, 7, 1, shade);
}

// A little pixel daisy / tulip cluster flower for the lawn.
function drawFlower(ctx, x, y, kind) {
  // stem + leaf
  px(ctx, x, y - 4, 1, 4, PAL.grassDark);
  px(ctx, x + 1, y - 2, 1, 1, PAL.grass);
  if (kind === 'daisy') {
    px(ctx, x - 1, y - 6, 3, 1, PAL.fur);
    px(ctx, x, y - 7, 1, 3, PAL.fur);
    plot(ctx, x, y - 6, PAL.sunMid);
  } else if (kind === 'tulipR') {
    px(ctx, x - 1, y - 6, 3, 2, '#e23b5a');
    plot(ctx, x - 1, y - 7, '#ff6b84');
  } else if (kind === 'tulipY') {
    px(ctx, x - 1, y - 6, 3, 2, '#ffb02e');
    plot(ctx, x + 1, y - 7, '#ffd76a');
  } else { // tulipP
    px(ctx, x - 1, y - 6, 3, 2, '#a05ad9');
    plot(ctx, x, y - 7, '#c98bff');
  }
}