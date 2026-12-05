import { drawField, FIELD_SHEETS, type FieldName } from './art';
import { roundRect } from './draw';
import type { GameEnv } from './types';
import { isPortrait } from './viewport';

const known = new Set<string>(Object.values(FIELD_SHEETS));

/** Sheet key ("ground.grass_mown") or short name ("mown") -> field name. */
const BY_SHEET = new Map<string, FieldName>();
for (const [name, sheet] of Object.entries(FIELD_SHEETS) as [FieldName, string][]) {
  BY_SHEET.set(sheet, name);
  BY_SHEET.set(name, name);
}

/**
 * A tall phone would otherwise show a thin slice of a landscape pitch. In
 * portrait the detailed pitch markings are swapped for broad turf so the
 * field still reads as a field while the crop fills the glass edge to edge.
 */
const PORTRAIT_FIELD: Partial<Record<FieldName, FieldName>> = {
  grass: 'wide',
  mown: 'wide',
  road: 'roadGrass',
};

/** Extra crops per field so 50 arenas do not all look identical. */
const CROPS: Record<FieldName, { zoom?: number; offsetY?: number; offsetX?: number; mirror?: boolean; shade?: number }[]> = {
  grass: [{}, { zoom: 1.5, offsetY: 0.12 }, { zoom: 2, offsetX: -0.12, mirror: true }],
  mown: [{}, { zoom: 1.6, offsetY: -0.1 }, { zoom: 2.1, offsetX: 0.14 }],
  wide: [{}, { zoom: 1.8, offsetY: 0.08, mirror: true }],
  tarmac: [{}, { zoom: 1.7, offsetX: 0.1, offsetY: -0.08 }],
  gravel: [{}, { zoom: 1.6, offsetY: 0.1 }],
  ice: [{}, { zoom: 1.8, offsetY: -0.06, mirror: true }],
  iceRed: [{}, { zoom: 1.7 }],
  beige: [{}, { zoom: 1.7, offsetY: 0.06 }],
  beigeRed: [{}, { zoom: 1.9, offsetX: -0.08 }],
  road: [{ zoom: 1.2, offsetY: 0.05 }, { zoom: 2, offsetY: 0.22 }],
  roadGrass: [{ zoom: 1.3, offsetY: 0.05 }],
  roadDirt: [{ zoom: 1.4, offsetY: 0.1 }],
};

// Restrained environment tints separate locations while keeping the playable
// surface calm enough for fast local multiplayer.
const FIELD_TINTS: Partial<Record<FieldName, string>> = {
  grass: '#2fb85a',
  mown: '#4fd06e',
  wide: '#22a052',
  tarmac: '#3a5fb8',
  gravel: '#b5835e',
  ice: '#5cc8ff',
  iceRed: '#ff6f8e',
  beige: '#f0a53a',
  beigeRed: '#ff7a4d',
  road: '#4b6fd6',
  roadGrass: '#5fc46a',
  roadDirt: '#d98a45',
};

/**
 * Hand-authored vector background layer. The old sheet remains as a harmless
 * fallback/reference for asset compatibility, but this opaque layer is what
 * players see: broad shapes, clear boundaries, and a quiet centre for action.
 */
function drawIllustratedField(g: CanvasRenderingContext2D, a: { x: number; y: number; w: number; h: number }, name: FieldName): void {
  const { x, y, w, h } = a;
  const edge = Math.max(8, Math.min(w, h) * 0.025);
  const cx = x + w / 2;
  const cy = y + h / 2;
  g.save();
  roundRect(g, x, y, w, h, 10);
  g.clip();

  const base: Record<FieldName, string> = {
    grass: '#3fbf6a', mown: '#56c978', wide: '#2aa85c',
    tarmac: '#4a6fcf', gravel: '#c98f63', ice: '#5fcdf0', iceRed: '#ff7a96',
    beige: '#f5b043', beigeRed: '#ff8a52', road: '#5577e0',
    roadGrass: '#6cc86f', roadDirt: '#e0955a',
  };
  g.fillStyle = base[name];
  g.fillRect(x, y, w, h);

  // Broad material marks, kept away from the centre so moving objects read.
  if (name === 'grass' || name === 'mown' || name === 'wide') {
    g.globalAlpha = 0.5;
    g.fillStyle = '#7ee39a';
    for (let i = 0; i < 7; i++) g.fillRect(x, y + i * h / 7, w, h / 22);
    g.globalAlpha = 1;
    g.fillStyle = '#2e9e52';
    for (const [px, py, r] of [[x + edge * 2, y + edge * 2, edge * 1.7], [x + w - edge * 2, y + h - edge * 2, edge * 1.9], [x + w - edge * 2, y + edge * 2, edge * 1.3]]) {
      g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#6fd98c';
    }
  } else if (name === 'ice' || name === 'iceRed') {
    g.strokeStyle = name === 'ice' ? 'rgba(55,145,180,.38)' : 'rgba(160,72,88,.32)';
    g.lineWidth = Math.max(3, edge * 0.5);
    g.beginPath(); g.arc(cx, cy, Math.min(w, h) * 0.19, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(cx, y); g.lineTo(cx, y + h); g.stroke();
    g.globalAlpha = 0.35;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(x + i * w / 5, y); g.lineTo(x + (i + 1) * w / 5, y + h); g.stroke(); }
    g.globalAlpha = 1;
  } else if (name === 'tarmac' || name === 'road' || name === 'roadGrass' || name === 'roadDirt') {
    g.fillStyle = name === 'roadGrass' ? '#8fd47a' : '#7a94e8';
    g.fillRect(x, y, edge * 2.2, h);
    g.fillRect(x + w - edge * 2.2, y, edge * 2.2, h);
    g.strokeStyle = '#f3d66b'; g.lineWidth = Math.max(3, edge * 0.42); g.setLineDash([edge * 1.3, edge * 1.1]);
    g.beginPath(); g.moveTo(cx, y + edge * 1.2); g.lineTo(cx, y + h - edge * 1.2); g.stroke(); g.setLineDash([]);
    g.strokeStyle = '#ef8b57'; g.lineWidth = Math.max(3, edge * 0.6);
    g.strokeRect(x + edge * 2.5, y + edge * 1.5, w - edge * 5, h - edge * 3);
  } else {
    // Sand/beige: restrained dune bands with three deliberate shell markers.
    g.strokeStyle = name === 'beigeRed' ? 'rgba(135,66,60,.3)' : 'rgba(145,101,45,.3)';
    g.lineWidth = Math.max(3, edge * 0.45);
    for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x + w * (0.22 + i * 0.28), y + h * (0.1 + (i % 2) * 0.78), edge * 2.4, 0.2, Math.PI - 0.2); g.stroke(); }
    g.fillStyle = name === 'beigeRed' ? '#a95c54' : '#a8753d';
    for (const [px, py] of [[x + edge * 3, y + h * .2], [x + w - edge * 3, y + h * .78], [x + w * .84, y + h * .16]]) { g.beginPath(); g.arc(px, py, edge * .65, 0, Math.PI * 2); g.fill(); }
  }

  g.strokeStyle = 'rgba(36, 26, 77, .7)';
  g.lineWidth = Math.max(5, edge * 0.6);
  g.strokeRect(x + edge * 0.6, y + edge * 0.6, w - edge * 1.2, h - edge * 1.2);
  g.restore();
}

/**
 * Paint the arena turf. `field` may be a Kenney sheet key ("ground.grass") or a
 * field name ("grass"); anything else returns false so callers can keep the
 * plain colour fallback.
 */
export function drawArenaField(env: GameEnv, g: CanvasRenderingContext2D, field: string): boolean {
  const key = BY_SHEET.get(field.startsWith('ground.') ? field : `ground.${field}`);
  if (!key || !known.has(FIELD_SHEETS[key])) return false;
  const name = isPortrait() ? (PORTRAIT_FIELD[key] ?? key) : key;
  const crops = CROPS[name] ?? [{}];
  // Stable per-game pick so a arena keeps the same crop across frames.
  let hash = 0;
  for (let i = 0; i < field.length; i++) hash = (hash * 31 + field.charCodeAt(i)) | 0;
  const crop = crops[Math.abs(hash) % crops.length] ?? {};
  const sheetPainted = drawField(env.assets, g, env.arena, name, {
    radius: 0,
    shade: 0.04,
    tint: FIELD_TINTS[name],
    tintAlpha: 0.42,
    ...crop,
  });
  drawIllustratedField(g, env.arena, name);
  return sheetPainted;
}
