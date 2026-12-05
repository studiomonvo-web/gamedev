/**
 * Library-card cover art.
 *
 * A single 256px sprite floating on a flat tile reads like a sticker, and a
 * round ball reads like nothing at all. Each cover is instead a tiny stage:
 * a painted backdrop, a horizon, a hero sprite, a supporting sprite and a
 * white Kenney board-game pictogram on a corner sticker. The result is still
 * one canvas draw pass per card, but every game now has a readable silhouette.
 */
import type { Assets } from '../core/assets';
import { roundRect } from '../core/draw';
import type { GameDef, Rect } from '../core/types';
import { P, alpha } from '../core/ui234';

export type CardPose = 'hero' | 'duo' | 'faceoff' | 'stack' | 'track';
export type CardDecal = 'target' | 'orbit' | 'pads' | 'bumpers' | 'track' | 'clock' | 'shapes' | 'goal' | 'paint';

export interface CardArt {
  /** Hero sprite. A `badge.*` key is automatically mounted on a dark sticker. */
  main: string;
  /** Supporting sprite, tucked behind the hero. */
  accent?: string;
  /** White Kenney pictogram in the top-right corner. */
  badge?: string;
  pose?: CardPose;
  decal?: CardDecal;
  /** Multiplier on the automatic hero size. */
  scale?: number;
  /** Resting rotation in radians. */
  angle?: number;
  /** Multiplier on the automatic accent size. */
  accentScale?: number;
  accentAngle?: number;
  flipAccent?: boolean;
  /** Tint a white effect sprite, e.g. paint swirls. */
  tint?: string;
  accentTint?: string;
}

/**
 * One cover per catalog id. Everything is CC0 Kenney art already shipped in
 * `/public/assets`, plus the Board Game Pack cards and Board Game Icons
 * pictograms added alongside this file.
 */
export const CARD_ART: Record<string, CardArt> = {
  // ---------------------------------------------------------------- arcade
  snake: { main: 'animal.snake', accent: 'prop.coin', badge: 'badge.apple', pose: 'duo' },
  handgrab: { main: 'animal.duck', accent: 'prop.coin', badge: 'badge.hand', pose: 'duo' },
  grav: { main: 'space.ship_green', accent: 'space.meteor_small', badge: 'badge.rotate', pose: 'hero' },
  fly: { main: 'animal.parrot', accent: 'prop.cactus', badge: 'badge.flag', pose: 'track', decal: 'track' },
  pigeon: { main: 'animal.owl', accent: 'animal.parrot', badge: 'badge.target', pose: 'faceoff' },
  ballshoot: { main: 'tank.red', accent: 'sports.ball', badge: 'badge.target', pose: 'hero', decal: 'target' },
  frogjump: { main: 'animal.frog', accent: 'prop.grass', badge: 'badge.flag', pose: 'duo' },
  zombie: { main: 'character.green.walk2', accent: 'prop.alien', badge: 'badge.burst', pose: 'duo' },
  beecount: { main: 'animal.bear', accent: 'prop.coin', badge: 'badge.hexagon', pose: 'duo' },
  shuffle: { main: 'animal.penguin', accent: 'sports.puck', badge: 'badge.arrow_right', pose: 'duo' },

  // ----------------------------------------------------------------- court
  sumo: { main: 'animal.panda', accent: 'animal.bear', badge: 'badge.pawn', pose: 'faceoff' },
  icebounce: { main: 'animal.penguin', accent: 'sports.puck', badge: 'badge.arrow_right', pose: 'duo' },
  hockey: { main: 'animal.penguin', accent: 'sports.puck', badge: 'badge.target', pose: 'duo', decal: 'goal' },
  football: { main: 'sports.soccer', accent: 'token.blue', badge: 'badge.target', pose: 'duo', decal: 'goal' },
  curling: { main: 'prop.stone', accent: 'prop.star', badge: 'badge.target', pose: 'duo', decal: 'target' },
  pool: { main: 'sports.ball', accent: 'sports.tennis', badge: 'badge.target', pose: 'duo', decal: 'target' },
  pocketballs: { main: 'sports.tennis', accent: 'sports.ball', badge: 'badge.target', pose: 'duo', decal: 'target' },
  diamondpong: { main: 'sports.puck', accent: 'prop.star_diamond', badge: 'badge.rotate', pose: 'hero' },

  // ----------------------------------------------------------------- arena
  tank: { main: 'tank.red', accent: 'tank.barrel_red', badge: 'badge.target', pose: 'track', decal: 'track' },
  tankdm: { main: 'tank.green', accent: 'tank.yellow', badge: 'badge.target', pose: 'faceoff' },
  alien: { main: 'prop.alien', accent: 'sports.soccer', badge: 'badge.gate', pose: 'duo', decal: 'target' },
  paint: { main: 'fx.twirl', accent: 'fx.magic', badge: 'badge.burst', pose: 'duo', decal: 'paint', scale: 1.2, tint: '#ff5fa8', accentTint: '#35d6d0' },
  paintpower: { main: 'fx.magic', accent: 'fx.twirl', badge: 'badge.burst', pose: 'duo', decal: 'paint', scale: 1.2, tint: '#ff8a3d', accentTint: '#3aa4ff' },
  hamster: { main: 'animal.bear', accent: 'sports.ball', badge: 'badge.pouch', pose: 'duo', decal: 'target' },
  sushi: { main: 'dice.red', accent: 'dice.white', badge: 'badge.puzzle', pose: 'stack' },
  croc: { main: 'animal.crocodile', accent: 'prop.star', badge: 'badge.hand', pose: 'duo' },
  spike: { main: 'prop.cactus', accent: 'fx.dust', badge: 'badge.burst', pose: 'hero' },
  planebattle: { main: 'space.ship_orange', accent: 'space.ship_blue', badge: 'badge.target', pose: 'faceoff' },
  spacefighter: { main: 'space.ship_blue', accent: 'space.meteor', badge: 'badge.target', pose: 'track', decal: 'orbit' },

  // ---------------------------------------------------------------- puzzle
  matchpair: { main: 'card.back_red', accent: 'card.spades_ace', badge: 'badge.cards', pose: 'duo' },
  timer: { main: 'animal.rabbit', accent: 'prop.star', badge: 'badge.timer', pose: 'hero', decal: 'clock' },
  lightsout: { main: 'prop.star', accent: 'badge.burst', pose: 'hero', decal: 'pads' },
  shape: { main: 'prop.star_diamond', accent: 'badge.puzzle', pose: 'hero', decal: 'shapes' },
  memory: { main: 'animal.frog', accent: 'prop.star', badge: 'badge.cards', pose: 'duo', decal: 'pads' },
  pianomemory: { main: 'animal.parrot', accent: 'prop.star', badge: 'badge.notepad', pose: 'hero' },
  unicorn: { main: 'animal.rabbit', accent: 'prop.star_diamond', badge: 'badge.timer', pose: 'hero', decal: 'target' },
  knife: { main: 'animal.monkey', accent: 'prop.star', badge: 'badge.sword', pose: 'hero', decal: 'target' },
  pinball: { main: 'sports.ball', accent: 'prop.star', badge: 'badge.spinner', pose: 'hero', decal: 'bumpers' },
  minigolf: { main: 'sports.golf', accent: 'badge.flag', pose: 'duo', decal: 'track' },
  orbit: { main: 'sports.ball', accent: 'prop.star_diamond', badge: 'badge.rotate', pose: 'hero', decal: 'orbit' },
  aliranlistrik: { main: 'prop.star', accent: 'badge.burst', badge: 'badge.burst', pose: 'hero', decal: 'pads' },
  timbangan: { main: 'prop.coin', accent: 'prop.star', badge: 'badge.hexagon', pose: 'duo' },
  urutangka: { main: 'prop.star', accent: 'prop.star_diamond', badge: 'badge.arrow_right', pose: 'hero' },

  // ---------------------------------------------------------------- racing
  f1: { main: 'car.red', accent: 'badge.flag', pose: 'track', decal: 'track' },
  drift: { main: 'car.yellow', accent: 'prop.tires', badge: 'badge.rotate', pose: 'track', decal: 'track' },
  skating: { main: 'animal.penguin', accent: 'badge.flag', pose: 'track', decal: 'track' },
  slot: { main: 'car.green', accent: 'badge.timer', pose: 'track', decal: 'track' },
  cartrack: { main: 'car.blue', accent: 'prop.coin', badge: 'badge.token', pose: 'track', decal: 'track' },
  runner: { main: 'animal.rabbit', accent: 'badge.flag', pose: 'track', decal: 'track' },
  runner3: { main: 'animal.monkey', accent: 'badge.arrow_right', pose: 'track', decal: 'track' },
  loop: { main: 'car.yellow', accent: 'prop.tires', badge: 'badge.rotate', pose: 'track', decal: 'track' },
  coincar: { main: 'car.yellow', accent: 'prop.coin', badge: 'badge.token', pose: 'track', decal: 'track' },
  chase: { main: 'animal.owl', accent: 'animal.parrot', badge: 'badge.pawn', pose: 'faceoff' },
};

/** Dark squircle + white Kenney pictogram, the card's corner badge. */
function sticker(
  g: CanvasRenderingContext2D,
  assets: Assets,
  key: string,
  x: number,
  y: number,
  d: number,
  angle: number,
  a: number,
): void {
  g.save();
  g.globalAlpha *= a;
  g.translate(x, y);
  g.rotate(angle);
  g.fillStyle = 'rgba(10,4,28,0.42)';
  roundRect(g, -d / 2 + 2, -d / 2 + 3, d, d, d * 0.28);
  g.fill();
  g.fillStyle = P.ink;
  roundRect(g, -d / 2, -d / 2, d, d, d * 0.28);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = Math.max(1.5, d * 0.05);
  roundRect(g, -d / 2 + 1.25, -d / 2 + 1.25, d - 2.5, d - 2.5, d * 0.28 - 1.25);
  g.stroke();
  g.restore();
  assets.draw(g, key, x, y, d * 0.64, angle, a);
}

/** A sprite, or a sticker if it is one of the white pictograms. */
function layer(
  g: CanvasRenderingContext2D,
  assets: Assets,
  key: string,
  x: number,
  y: number,
  size: number,
  angle: number,
  a: number,
  flip: boolean,
  tint?: string,
): boolean {
  if (key.startsWith('badge.')) {
    sticker(g, assets, key, x, y, size, angle, a);
    return true;
  }
  return tint
    ? assets.drawTinted(g, key, x, y, size, tint, angle, a, flip)
    : assets.draw(g, key, x, y, size, angle, a, flip);
}

function decal(g: CanvasRenderingContext2D, kind: CardDecal, r: Rect, t: number, hot: boolean, a: number): void {
  const cx = r.x + r.w / 2;
  const ground = r.y + r.h * 0.84;
  const unit = Math.min(r.w, r.h);
  g.save();
  g.globalAlpha *= a;
  if (kind === 'target') {
    const cy = ground - r.h * 0.3;
    const radii = [unit * 0.42, unit * 0.3, unit * 0.18];
    radii.forEach((rad, i) => {
      g.strokeStyle = `rgba(255,255,255,${0.14 + i * 0.07})`;
      g.lineWidth = Math.max(1.5, unit * 0.018);
      g.beginPath();
      g.arc(cx, cy, rad, 0, Math.PI * 2);
      g.stroke();
    });
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.beginPath();
    g.arc(cx, cy, unit * 0.07, 0, Math.PI * 2);
    g.fill();
  } else if (kind === 'orbit') {
    const cy = ground - r.h * 0.36;
    g.strokeStyle = 'rgba(255,255,255,0.26)';
    g.lineWidth = Math.max(1.5, unit * 0.018);
    g.beginPath();
    g.ellipse(cx, cy, r.w * 0.4, r.h * 0.18, -0.24, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.beginPath();
    g.ellipse(cx, cy, r.w * 0.3, r.h * 0.12, 0.18, 0, Math.PI * 2);
    g.stroke();
  } else if (kind === 'pads') {
    const colors = [P.yellow, P.cyan, P.pink, P.green];
    const d = unit * 0.16;
    const ox = r.w * 0.21;
    const oy = r.h * 0.2;
    colors.forEach((color, i) => {
      const x = cx + (i % 2 === 0 ? -ox : ox);
      const y = ground - r.h * 0.52 + (i < 2 ? -oy : oy);
      g.fillStyle = 'rgba(10,4,28,0.3)';
      roundRect(g, x - d / 2 + 1, y - d / 2 + 2, d, d, d * 0.28);
      g.fill();
      g.fillStyle = alpha(color, hot ? 0.95 : 0.75);
      roundRect(g, x - d / 2, y - d / 2, d, d, d * 0.28);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.lineWidth = Math.max(1, d * 0.08);
      roundRect(g, x - d / 2 + 1, y - d / 2 + 1, d - 2, d - 2, d * 0.24);
      g.stroke();
    });
  } else if (kind === 'bumpers') {
    const spots: [number, number, string][] = [
      [-r.w * 0.24, ground - r.h * 0.4, P.pink],
      [r.w * 0.24, ground - r.h * 0.42, P.cyan],
      [0, ground - r.h * 0.62, P.orange],
    ];
    for (const [dx, y, color] of spots) {
      const rad = unit * 0.1;
      g.fillStyle = 'rgba(10,4,28,0.35)';
      g.beginPath();
      g.arc(cx + dx + 2, y + 3, rad, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = alpha(color, 0.9);
      g.beginPath();
      g.arc(cx + dx, y, rad, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.lineWidth = Math.max(1.2, rad * 0.16);
      g.beginPath();
      g.arc(cx + dx, y, rad * 0.72, 0, Math.PI * 2);
      g.stroke();
    }
  } else if (kind === 'paint') {
    const blobs: [number, number, number, string][] = [
      [-r.w * 0.31, ground - r.h * 0.26, unit * 0.17, P.pink],
      [r.w * 0.29, ground - r.h * 0.52, unit * 0.13, P.cyan],
      [r.w * 0.04, ground - r.h * 0.16, unit * 0.19, P.yellow],
      [-r.w * 0.16, ground - r.h * 0.62, unit * 0.1, P.green],
    ];
    for (const [dx, y, rad, color] of blobs) {
      g.fillStyle = alpha(color, 0.62);
      g.beginPath();
      g.ellipse(cx + dx, y, rad, rad * 0.72, dx * 0.003, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.4)';
      g.lineWidth = Math.max(1, rad * 0.1);
      g.stroke();
    }
  } else if (kind === 'track') {
    const vanishX = cx;
    const vanishY = ground - r.h * 0.52;
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = Math.max(1.2, unit * 0.014);
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx + side * r.w * 0.5, ground + 2);
      g.lineTo(vanishX + side * r.w * 0.06, vanishY);
      g.stroke();
    }
    g.setLineDash([unit * 0.05, unit * 0.05]);
    for (let i = 0; i < 3; i++) {
      const y = ground - r.h * (0.08 + i * 0.14);
      const spread = r.w * (0.22 - i * 0.055);
      g.beginPath();
      g.moveTo(cx - spread, y);
      g.lineTo(cx + spread, y);
      g.stroke();
    }
    g.setLineDash([]);
  } else if (kind === 'clock') {
    const cy = ground - r.h * 0.38;
    const rad = unit * 0.31;
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.beginPath();
    g.arc(cx, cy, rad, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.42)';
    g.lineWidth = Math.max(2, unit * 0.025);
    g.beginPath();
    g.arc(cx, cy, rad, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = Math.max(1, unit * 0.012);
    for (let i = 0; i < 12; i++) {
      const a2 = (i / 12) * Math.PI * 2;
      const inner = rad * (i % 3 === 0 ? 0.74 : 0.82);
      g.beginPath();
      g.moveTo(cx + Math.cos(a2) * inner, cy + Math.sin(a2) * inner);
      g.lineTo(cx + Math.cos(a2) * rad * 0.9, cy + Math.sin(a2) * rad * 0.9);
      g.stroke();
    }
    const hand = (angle: number, len: number, width: number): void => {
      g.strokeStyle = '#ffffff';
      g.lineWidth = width;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(angle) * len, cy + Math.sin(angle) * len);
      g.stroke();
    };
    hand(-Math.PI / 3 + Math.sin(t * 1.4) * 0.04, rad * 0.48, Math.max(2, rad * 0.07));
    hand(Math.PI / 7, rad * 0.66, Math.max(1.5, rad * 0.045));
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(cx, cy, Math.max(2, rad * 0.07), 0, Math.PI * 2);
    g.fill();
  } else if (kind === 'shapes') {
    const cy = ground - r.h * 0.4;
    const rad = unit * 0.11;
    const items: [number, number, string, 'circle' | 'square' | 'triangle' | 'diamond'][] = [
      [-r.w * 0.28, cy - r.h * 0.14, P.yellow, 'circle'],
      [r.w * 0.26, cy - r.h * 0.1, P.cyan, 'square'],
      [-r.w * 0.16, cy + r.h * 0.16, P.pink, 'triangle'],
      [r.w * 0.2, cy + r.h * 0.18, P.green, 'diamond'],
    ];
    for (const [dx, y, color, shape] of items) {
      g.save();
      g.translate(cx + dx, y);
      g.rotate(shape === 'diamond' ? Math.PI / 4 : 0);
      g.fillStyle = alpha(color, 0.8);
      g.strokeStyle = 'rgba(255,255,255,0.65)';
      g.lineWidth = Math.max(1, rad * 0.12);
      g.beginPath();
      if (shape === 'circle') g.arc(0, 0, rad, 0, Math.PI * 2);
      else if (shape === 'square') g.rect(-rad * 0.8, -rad * 0.8, rad * 1.6, rad * 1.6);
      else if (shape === 'triangle') {
        g.moveTo(0, -rad);
        g.lineTo(rad * 0.9, rad * 0.75);
        g.lineTo(-rad * 0.9, rad * 0.75);
        g.closePath();
      } else {
        g.moveTo(0, -rad);
        g.lineTo(rad, 0);
        g.lineTo(0, rad);
        g.lineTo(-rad, 0);
        g.closePath();
      }
      g.fill();
      g.stroke();
      g.restore();
    }
  } else if (kind === 'goal') {
    const gy = ground - r.h * 0.04;
    const gw = r.w * 0.42;
    const gh = r.h * 0.4;
    g.strokeStyle = 'rgba(255,255,255,0.38)';
    g.lineWidth = Math.max(2, unit * 0.025);
    g.strokeRect(cx - gw / 2, gy - gh, gw, gh);
    g.strokeStyle = 'rgba(255,255,255,0.16)';
    g.lineWidth = Math.max(1, unit * 0.012);
    for (let i = 1; i < 5; i++) {
      g.beginPath();
      g.moveTo(cx - gw / 2 + (gw / 5) * i, gy - gh);
      g.lineTo(cx - gw / 2 + (gw / 5) * i, gy);
      g.stroke();
    }
    for (let i = 1; i < 4; i++) {
      g.beginPath();
      g.moveTo(cx - gw / 2, gy - gh + (gh / 4) * i);
      g.lineTo(cx + gw / 2, gy - gh + (gh / 4) * i);
      g.stroke();
    }
  }
  g.restore();
}

/**
 * Paint one cover. Returns false when the hero sprite is missing, so the
 * caller can fall back to the old star glyph.
 */
export function drawCardArt(
  g: CanvasRenderingContext2D,
  assets: Assets,
  def: GameDef,
  art: CardArt | undefined,
  r: Rect,
  t: number,
  hot: boolean,
  reveal: number,
  hover: { x: number; y: number },
): boolean {
  const cx = r.x + r.w / 2;
  const ground = r.y + r.h * 0.84;
  const px = Math.max(-1, Math.min(1, (hover.x - cx) / Math.max(1, r.w * 0.5)));
  const mainKey = art?.main ?? def.icon;
  if (!mainKey) return false;

  g.save();
  g.beginPath();
  roundRect(g, r.x, r.y, r.w, r.h, Math.min(22, r.w * 0.1));
  g.clip();

  // A fan of light rays behind the hero.
  g.save();
  g.translate(cx, ground);
  g.globalAlpha *= hot ? 0.13 : 0.08;
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI + (i / 6) * Math.PI;
    g.save();
    g.rotate(a);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(-r.w * 0.05, -r.h * 0.9);
    g.lineTo(r.w * 0.05, -r.h * 0.9);
    g.closePath();
    g.fill();
    g.restore();
  }
  g.restore();

  if (art?.decal) decal(g, art.decal, r, t, hot, 1);

  // Contact shadow under the hero.
  const s = Math.min(r.w * 0.4, r.h * 0.62) * (art?.scale ?? 1);
  g.fillStyle = 'rgba(10,4,28,0.34)';
  g.beginPath();
  g.ellipse(cx, ground - 1, s * 0.46, s * 0.13, 0, 0, Math.PI * 2);
  g.fill();

  const pose = art?.pose ?? 'hero';
  // Unity-style card art sits still. The only motion is a small, smooth
  // hover response: a breath of scale and a lean toward the pointer.
  const hoverPop = 1 + (hot ? reveal * 0.045 : 0);
  let mx = cx;
  let my = ground - s * 0.5;
  let ax = cx + r.w * 0.24;
  let ay = ground - s * 0.28;
  let as = s * 0.58;
  if (pose === 'duo') {
    mx = cx - r.w * 0.1;
    my = ground - s * 0.46;
    ax = cx + r.w * 0.2;
    ay = ground - s * 0.3;
    as = s * 0.64;
  } else if (pose === 'faceoff') {
    mx = cx - r.w * 0.18;
    my = ground - s * 0.44;
    ax = cx + r.w * 0.18;
    ay = ground - s * 0.44;
    as = s * 0.8;
  } else if (pose === 'stack') {
    mx = cx + r.w * 0.04;
    my = ground - s * 0.38;
    ax = cx - r.w * 0.12;
    ay = ground - s * 0.82;
    as = s * 0.6;
  } else if (pose === 'track') {
    mx = cx + r.w * 0.06;
    my = ground - s * 0.44;
    ax = cx - r.w * 0.24;
    ay = ground - s * 0.24;
    as = s * 0.56;
  }
  // No idle bob, no vertical parallax: cards stay planted like a mobile-game
  // collection screen. Hover adds a tiny lean and a soft scale instead.
  const mainAngle = (art?.angle ?? 0) + (hot ? px * 0.05 * reveal : 0);
  const accentAngle = (art?.accentAngle ?? 0) - (hot ? px * 0.035 * reveal : 0);
  const accentSize = as * (art?.accentScale ?? 1) * hoverPop;

  let ok = true;
  if (art?.accent) {
    ok =
      layer(
        g,
        assets,
        art.accent,
        ax,
        ay,
        accentSize,
        accentAngle,
        0.98,
        art.flipAccent ?? false,
        art.accentTint,
      ) && ok;
  }
  ok =
    layer(
      g,
      assets,
      mainKey,
      mx,
      my,
      s * hoverPop,
      mainAngle,
      1,
      false,
      art?.tint,
    ) && ok;

  // Corner pictogram sticker.
  if (art?.badge) {
    const d = Math.min(34, r.w * 0.17, r.h * 0.32);
    sticker(
      g,
      assets,
      art.badge,
      r.x + r.w - d * 0.9,
      r.y + d * 0.9,
      d,
      hot ? -0.1 * reveal : 0,
      1,
    );
  }

  g.restore();
  return ok;
}
