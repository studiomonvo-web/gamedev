/**
 * Flat, ink-outlined scenery sprites drawn in code: clouds, stars, gems,
 * trees, balloons, rockets and friends. They drift behind menus, covers and
 * result screens so every shell screen has a populated, hand-made backdrop.
 */
const INK = '#0c2740';

type Painter = (g: CanvasRenderingContext2D, s: number, c: string, c2: string) => void;

function outline(g: CanvasRenderingContext2D, w = 0.09, s = 1): void {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.lineWidth = Math.max(2.5, w * s);
  g.strokeStyle = INK;
  g.stroke();
}

const PAINT: Record<string, Painter> = {
  cloud(g, s, c) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(-0.32 * s, 0.05 * s, 0.26 * s, 0, Math.PI * 2);
    g.arc(0, -0.12 * s, 0.34 * s, 0, Math.PI * 2);
    g.arc(0.34 * s, 0.05 * s, 0.26 * s, 0, Math.PI * 2);
    g.rect(-0.32 * s, 0.05 * s, 0.66 * s, 0.26 * s);
    g.fill();
    outline(g, 0.09, s);
  },
  star(g, s, c) {
    g.fillStyle = c;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = (i % 2 ? 0.2 : 0.5) * s;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
    outline(g, 0.1, s);
  },
  gem(g, s, c, c2) {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(-0.5 * s, -0.1 * s);
    g.lineTo(-0.3 * s, -0.42 * s);
    g.lineTo(0.3 * s, -0.42 * s);
    g.lineTo(0.5 * s, -0.1 * s);
    g.lineTo(0, 0.5 * s);
    g.closePath();
    g.fill();
    g.fillStyle = c2;
    g.beginPath();
    g.moveTo(-0.3 * s, -0.42 * s);
    g.lineTo(0, -0.1 * s);
    g.lineTo(0.3 * s, -0.42 * s);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(-0.5 * s, -0.1 * s);
    g.lineTo(-0.3 * s, -0.42 * s);
    g.lineTo(0.3 * s, -0.42 * s);
    g.lineTo(0.5 * s, -0.1 * s);
    g.lineTo(0, 0.5 * s);
    g.closePath();
    outline(g, 0.09, s);
  },
  tree(g, s, c) {
    g.fillStyle = '#9a5b2e';
    g.beginPath();
    g.rect(-0.07 * s, 0.1 * s, 0.14 * s, 0.4 * s);
    g.fill();
    outline(g, 0.08, s);
    g.fillStyle = c;
    g.beginPath();
    g.arc(0, -0.12 * s, 0.38 * s, 0, Math.PI * 2);
    g.fill();
    outline(g, 0.09, s);
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.beginPath();
    g.arc(-0.13 * s, -0.24 * s, 0.1 * s, 0, Math.PI * 2);
    g.fill();
  },
  balloon(g, s, c) {
    g.strokeStyle = INK;
    g.lineWidth = Math.max(2, 0.04 * s);
    g.beginPath();
    g.moveTo(0, 0.3 * s);
    g.quadraticCurveTo(0.12 * s, 0.45 * s, 0, 0.6 * s);
    g.stroke();
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(0, -0.05 * s, 0.32 * s, 0.38 * s, 0, 0, Math.PI * 2);
    g.fill();
    outline(g, 0.09, s);
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, 0.31 * s);
    g.lineTo(-0.07 * s, 0.4 * s);
    g.lineTo(0.07 * s, 0.4 * s);
    g.closePath();
    g.fill();
    outline(g, 0.07, s);
    g.fillStyle = 'rgba(255,255,255,0.4)';
    g.beginPath();
    g.ellipse(-0.12 * s, -0.17 * s, 0.07 * s, 0.12 * s, 0.4, 0, Math.PI * 2);
    g.fill();
  },
  rocket(g, s, c, c2) {
    g.fillStyle = c2;
    g.beginPath();
    g.moveTo(-0.2 * s, 0.1 * s);
    g.lineTo(-0.42 * s, 0.38 * s);
    g.lineTo(-0.12 * s, 0.3 * s);
    g.closePath();
    g.moveTo(0.2 * s, 0.1 * s);
    g.lineTo(0.42 * s, 0.38 * s);
    g.lineTo(0.12 * s, 0.3 * s);
    g.closePath();
    g.fill();
    outline(g, 0.08, s);
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, -0.5 * s);
    g.quadraticCurveTo(0.32 * s, -0.2 * s, 0.2 * s, 0.35 * s);
    g.lineTo(-0.2 * s, 0.35 * s);
    g.quadraticCurveTo(-0.32 * s, -0.2 * s, 0, -0.5 * s);
    g.fill();
    outline(g, 0.09, s);
    g.fillStyle = '#9fe8ff';
    g.beginPath();
    g.arc(0, -0.1 * s, 0.1 * s, 0, Math.PI * 2);
    g.fill();
    outline(g, 0.06, s);
  },
  pad(g, s, c, c2) {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(-0.3 * s, -0.22 * s);
    g.quadraticCurveTo(0, -0.3 * s, 0.3 * s, -0.22 * s);
    g.quadraticCurveTo(0.55 * s, -0.1 * s, 0.5 * s, 0.25 * s);
    g.quadraticCurveTo(0.45 * s, 0.4 * s, 0.3 * s, 0.25 * s);
    g.lineTo(0.2 * s, 0.14 * s);
    g.lineTo(-0.2 * s, 0.14 * s);
    g.lineTo(-0.3 * s, 0.25 * s);
    g.quadraticCurveTo(-0.45 * s, 0.4 * s, -0.5 * s, 0.25 * s);
    g.quadraticCurveTo(-0.55 * s, -0.1 * s, -0.3 * s, -0.22 * s);
    g.fill();
    outline(g, 0.09, s);
    g.fillStyle = c2;
    g.fillRect(-0.34 * s, -0.08 * s, 0.2 * s, 0.06 * s);
    g.fillRect(-0.27 * s, -0.15 * s, 0.06 * s, 0.2 * s);
    g.beginPath();
    g.arc(0.2 * s, -0.04 * s, 0.05 * s, 0, Math.PI * 2);
    g.arc(0.32 * s, 0.04 * s, 0.05 * s, 0, Math.PI * 2);
    g.fill();
  },
  flower(g, s, c, c2) {
    g.fillStyle = c;
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      g.beginPath();
      g.arc(Math.cos(a) * 0.24 * s, Math.sin(a) * 0.24 * s, 0.2 * s, 0, Math.PI * 2);
      g.fill();
      outline(g, 0.07, s);
    }
    g.fillStyle = c2;
    g.beginPath();
    g.arc(0, 0, 0.16 * s, 0, Math.PI * 2);
    g.fill();
    outline(g, 0.07, s);
  },
  heart(g, s, c) {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, 0.42 * s);
    g.bezierCurveTo(-0.62 * s, -0.02 * s, -0.36 * s, -0.5 * s, 0, -0.2 * s);
    g.bezierCurveTo(0.36 * s, -0.5 * s, 0.62 * s, -0.02 * s, 0, 0.42 * s);
    g.fill();
    outline(g, 0.09, s);
  },
  coin(g, s, c, c2) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(0, 0, 0.42 * s, 0, Math.PI * 2);
    g.fill();
    outline(g, 0.1, s);
    g.strokeStyle = c2;
    g.lineWidth = Math.max(2, 0.06 * s);
    g.beginPath();
    g.arc(0, 0, 0.27 * s, 0, Math.PI * 2);
    g.stroke();
  },
  mushroom(g, s, c) {
    g.fillStyle = '#fff3d6';
    g.beginPath();
    g.rect(-0.12 * s, 0, 0.24 * s, 0.38 * s);
    g.fill();
    outline(g, 0.08, s);
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(-0.45 * s, 0.05 * s);
    g.quadraticCurveTo(0, -0.7 * s, 0.45 * s, 0.05 * s);
    g.closePath();
    g.fill();
    outline(g, 0.09, s);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(-0.14 * s, -0.12 * s, 0.07 * s, 0, Math.PI * 2);
    g.arc(0.14 * s, -0.17 * s, 0.06 * s, 0, Math.PI * 2);
    g.fill();
  },
  dice(g, s, c) {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(-0.36 * s, -0.2 * s);
    g.arcTo(-0.36 * s, -0.36 * s, -0.2 * s, -0.36 * s, 0.1 * s);
    g.arcTo(0.36 * s, -0.36 * s, 0.36 * s, -0.2 * s, 0.1 * s);
    g.arcTo(0.36 * s, 0.36 * s, 0.2 * s, 0.36 * s, 0.1 * s);
    g.arcTo(-0.36 * s, 0.36 * s, -0.36 * s, 0.2 * s, 0.1 * s);
    g.closePath();
    g.fill();
    outline(g, 0.09, s);
    g.fillStyle = INK;
    for (const [x, y] of [[-0.18, -0.18], [0.18, -0.18], [0, 0], [-0.18, 0.18], [0.18, 0.18]]) {
      g.beginPath();
      g.arc(x! * s, y! * s, 0.06 * s, 0, Math.PI * 2);
      g.fill();
    }
  },
};

const KINDS = Object.keys(PAINT);
const COLS: [string, string][] = [
  ['#ffffff', '#cfc4ff'],
  ['#ffd23f', '#ff9a3d'],
  ['#ff5fa8', '#ffd0e6'],
  ['#35d6d0', '#c8fffb'],
  ['#4fd16a', '#b6f5c3'],
  ['#ff7a59', '#ffd1c4'],
  ['#8fb8ff', '#e3eeff'],
];

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Draw one named sprite at (x, y), size s, tilted by rot. */
export function drawSprite(g: CanvasRenderingContext2D, kind: string, x: number, y: number, s: number, rot = 0, ci = 0): void {
  const p = PAINT[kind];
  if (!p) return;
  const [c, c2] = COLS[ci % COLS.length]!;
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  p(g, s, c, c2);
  g.restore();
}

const cache = new Map<string, HTMLCanvasElement>();

/**
 * A scatter of sprites. Painted once into an offscreen canvas and then just
 * blitted with a slow sway, so it costs one drawImage per frame instead of
 * dozens of path fills on a phone.
 */
export function drawScenery(g: CanvasRenderingContext2D, w: number, h: number, t: number, seed = 7, count = 22): void {
  const m = g.getTransform();
  const sc = Math.min(2, Math.max(0.5, Math.hypot(m.a, m.b)));
  const key = `${Math.round(w)}x${Math.round(h)}:${seed}:${count}:${Math.round(sc * 4)}`;
  let c = cache.get(key);
  if (!c) {
    if (cache.size > 6) cache.clear();
    c = document.createElement('canvas');
    c.width = Math.ceil((w + 40) * sc);
    c.height = Math.ceil((h + 40) * sc);
    const cg = c.getContext('2d');
    if (cg) {
      cg.scale(sc, sc);
      cg.translate(20, 20);
      const r = rng(seed);
      for (let i = 0; i < count; i++) {
        const near = i % 3 === 0;
        const kind = KINDS[Math.floor(r() * KINDS.length)]!;
        const x = r() * w;
        const y = r() * h;
        const s = (near ? 62 : 38) + r() * (near ? 40 : 22);
        const rot = (r() - 0.5) * 0.7;
        cg.globalAlpha = near ? 0.5 : 0.28;
        drawSprite(cg, kind, x, y, s * Math.min(1.3, Math.max(0.7, w / 1280)), rot, Math.floor(r() * COLS.length));
      }
    }
    cache.set(key, c);
  }
  g.save();
  g.drawImage(c, -20 + Math.sin(t * 0.35) * 10, -20 + Math.cos(t * 0.28) * 8, w + 40, h + 40);
  g.restore();
}


const floorCache = new Map<string, HTMLCanvasElement>();

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Kind = 'grass' | 'dirt' | 'ice' | 'sand' | 'asphalt' | 'plain';
const KIND_INK: Record<Kind, [string, string]> = {
  grass: ['#1d6a38', '#e9ffd0'],
  dirt: ['#6a3a1c', '#ffe3bd'],
  ice: ['#1f6a9c', '#ffffff'],
  sand: ['#9a5420', '#fff1c8'],
  asphalt: ['#161d3a', '#b9c6ff'],
  plain: ['#3a2a5e', '#ffffff'],
};

function kindOf(key: string): Kind {
  const k = key.toLowerCase();
  if (k.includes('ice')) return 'ice';
  if (k.includes('beige')) return 'sand';
  if (k.includes('gravel') || k.includes('dirt') || k.includes('tank') || k.includes('handgrab') || k.includes('sumo')) return 'dirt';
  if (k.includes('grass') || k.includes('football')) return 'grass';
  if (k.includes('tarmac') || k.includes('road')) return 'asphalt';
  return 'plain';
}

/** One wobbly pencil/marker stroke: slightly off-straight, uneven pressure. */
function wobble(
  cg: CanvasRenderingContext2D,
  r: () => number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  amp: number,
): void {
  const mx = (x0 + x1) / 2 + (r() - 0.5) * amp * 2;
  const my = (y0 + y1) / 2 + (r() - 0.5) * amp * 2;
  cg.beginPath();
  cg.moveTo(x0 + (r() - 0.5) * 2, y0 + (r() - 0.5) * 2);
  cg.quadraticCurveTo(mx, my, x1 + (r() - 0.5) * 2, y1 + (r() - 0.5) * 2);
  cg.stroke();
}

function doodle(cg: CanvasRenderingContext2D, r: () => number, kind: Kind, x: number, y: number, ink: string): void {
  cg.save();
  cg.translate(x, y);
  cg.rotate((r() - 0.5) * 0.6);
  cg.strokeStyle = ink;
  cg.lineWidth = 2.4;
  cg.lineCap = 'round';
  cg.lineJoin = 'round';
  const sz = 9 + r() * 9;
  if (kind === 'grass') {
    // Grass tuft: three quick ticks, sometimes a tiny five-dot flower.
    if (r() < 0.78) {
      wobble(cg, r, -sz * 0.5, 0, -sz * 0.7, -sz, 2);
      wobble(cg, r, 0, 0, 0, -sz * 1.2, 2);
      wobble(cg, r, sz * 0.5, 0, sz * 0.75, -sz * 0.95, 2);
    } else {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        cg.beginPath();
        cg.arc(Math.cos(a) * sz * 0.5, Math.sin(a) * sz * 0.5, sz * 0.28, 0, Math.PI * 2);
        cg.stroke();
      }
    }
  } else if (kind === 'dirt') {
    // Pebble outline or a short crack.
    if (r() < 0.65) {
      cg.beginPath();
      cg.ellipse(0, 0, sz * 0.7, sz * 0.5, r() * 3, 0, Math.PI * 2);
      cg.stroke();
      wobble(cg, r, -sz * 0.3, -sz * 0.1, sz * 0.1, sz * 0.05, 1);
    } else {
      wobble(cg, r, -sz, 0, 0, sz * 0.3, 3);
      wobble(cg, r, 0, sz * 0.3, sz, -sz * 0.2, 3);
    }
  } else if (kind === 'ice') {
    // Scratches and a hand-drawn snow cross.
    if (r() < 0.6) {
      wobble(cg, r, -sz, 0, sz, 0, 3);
      wobble(cg, r, -sz * 0.6, sz * 0.35, sz * 0.5, sz * 0.3, 2);
    } else {
      wobble(cg, r, -sz * 0.6, 0, sz * 0.6, 0, 1);
      wobble(cg, r, 0, -sz * 0.6, 0, sz * 0.6, 1);
      wobble(cg, r, -sz * 0.4, -sz * 0.4, sz * 0.4, sz * 0.4, 1);
      wobble(cg, r, sz * 0.4, -sz * 0.4, -sz * 0.4, sz * 0.4, 1);
    }
  } else if (kind === 'sand') {
    wobble(cg, r, -sz, 0, 0, -sz * 0.3, 2);
    wobble(cg, r, 0, -sz * 0.3, sz, 0, 2);
  } else if (kind === 'asphalt') {
    for (let i = 0; i < 3; i++) {
      cg.beginPath();
      cg.arc((r() - 0.5) * sz * 1.4, (r() - 0.5) * sz, 1.4, 0, Math.PI * 2);
      cg.stroke();
    }
  } else {
    wobble(cg, r, -sz, 0, sz, 0, 3);
  }
  cg.restore();
}

/**
 * Hand-drawn floor treatment. Over whatever surface the arena uses it lays:
 * a loose coloured-pencil wash (uneven hatching in two tones), pencil doodles
 * that suit the ground (tufts, pebbles, scratches), and paper grain. All of it
 * is painted once per arena size into an offscreen canvas and blitted, and it
 * stays faint and line-only so nothing reads as a pickup.
 */
export function drawPlayfulFloor(g: CanvasRenderingContext2D, a: { x: number; y: number; w: number; h: number }, seed: string): void {
  if (a.w < 40 || a.h < 40) return;
  const m = g.getTransform();
  const sc = Math.min(2, Math.max(0.5, Math.hypot(m.a, m.b)));
  const key = `${Math.round(a.w)}x${Math.round(a.h)}:${seed}:${Math.round(sc * 4)}`;
  let c = floorCache.get(key);
  if (!c) {
    if (floorCache.size > 10) floorCache.clear();
    c = document.createElement('canvas');
    c.width = Math.ceil(a.w * sc);
    c.height = Math.ceil(a.h * sc);
    const cg = c.getContext('2d');
    if (cg) {
      cg.scale(sc, sc);
      const r = rng(hashStr(seed));
      const kind = kindOf(seed);
      const [ink, paper] = KIND_INK[kind];
      cg.lineCap = 'round';
      // Pencil hatching: long uneven diagonal strokes, light then dark.
      for (let pass = 0; pass < 2; pass++) {
        cg.strokeStyle = pass === 0 ? paper : ink;
        cg.globalAlpha = pass === 0 ? 0.16 : 0.09;
        const step = pass === 0 ? 13 : 19;
        for (let d = -a.h; d < a.w; d += step + r() * 6) {
          cg.lineWidth = 2 + r() * 3;
          const len = a.h * (0.5 + r() * 0.5);
          const y0 = r() * (a.h - len);
          wobble(cg, r, d + y0 * 0.45, y0, d + (y0 + len) * 0.45, y0 + len, 6);
        }
      }
      // Doodles in dark pencil.
      cg.globalAlpha = 0.34;
      const n = Math.round((a.w * a.h) / 15000);
      for (let i = 0; i < n; i++) doodle(cg, r, kind, r() * a.w, r() * a.h, ink);
      // Paper grain.
      for (let i = 0; i < (a.w * a.h) / 90; i++) {
        cg.globalAlpha = 0.05 + r() * 0.07;
        cg.fillStyle = r() > 0.5 ? '#ffffff' : '#000000';
        cg.fillRect(r() * a.w, r() * a.h, 1.4, 1.4);
      }
    }
    floorCache.set(key, c);
  }
  g.drawImage(c, a.x, a.y, a.w, a.h);
}
