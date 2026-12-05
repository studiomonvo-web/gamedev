import type { App } from '../core/app';
import { drawDisc } from '../core/art';
import { haptic } from '../core/haptics';
import { chamferRect, roundRect } from '../core/draw';
import { easeOutBack, easeOutElastic } from '../core/juice';
import type { Scene } from '../core/match';
import { cupPlacements, cupWinners, standings, type CupState } from '../core/tournament';
import type { GameDef, Rect } from '../core/types';
import { designH, designW, isPortrait, safe, view } from '../core/viewport';
import {
  P,
  alpha,
  backdrop,
  button,
  drawIcon,
  fitSize,
  label,
  orb,
  panel,
  screenShade,
  title,
} from '../core/ui234';

export interface CupHooks {
  next(): void;
  restart(): void;
  menu(): void;
}

/** Gold, silver, bronze: the only three ranks that get their own token colour. */
const MEDALS = [P.yellow, '#cfd8ea', '#d9924f'] as const;

interface CupLayout {
  w: number;
  h: number;
  portrait: boolean;
  /** Title cabinet plate. */
  head: Rect;
  /** "NEXT UP" strip, only while the cup still has rounds to play. */
  next: Rect | null;
  table: Rect;
  /** Column-header strip height inside the table panel. */
  headRow: number;
  rows: Rect[];
  rowH: number;
  gap: number;
  /** Primary call to action (start round / play again). */
  cta: Rect;
  /** Final-screen secondary button. */
  menu: Rect;
  hintY: number;
}

/**
 * Cup intermission: standings between rounds and the champion table at the
 * end. Laid out from the live viewport and painted with the same cabinet
 * language as the lobby — lit plates, chamfered corners, cast shadows — so the
 * break between rounds still reads as part of the machine.
 */
export class CupScene implements Scene {
  private timer = 0;

  constructor(
    private app: App,
    private cup: CupState,
    private nextGame: GameDef | null,
    private final: boolean,
    private hooks: CupHooks,
  ) {}

  enter(): void {
    this.timer = 0;
    this.app.input.players = 1;
    this.app.input.topInset = 0;
    if (this.final) this.app.audio.cupWin();
    else this.app.audio.whoosh();
  }

  // ------------------------------------------------------------------ layout

  private layout(): CupLayout {
    const w = designW();
    const h = designH();
    const portrait = isPortrait();
    const s = safe();
    const scale = view().scale || 1;
    const pad = Math.max(16, Math.min(34, Math.min(w, h) * (portrait ? 0.036 : 0.045)));
    const insetX = Math.max(s.left, s.right) / scale;
    const top = Math.max(pad, s.top / scale + pad * 0.5);
    const bottom = h - Math.max(pad, s.bottom / scale + pad * 0.5);

    const cardW = Math.min(portrait ? 900 : 980, w - (pad + insetX) * 2);
    const headH = this.final
      ? Math.min(portrait ? 196 : 156, h * 0.26)
      : Math.min(portrait ? 150 : 118, h * 0.2);

    // "Next up" strip: the coming game gets a row of its own, with its icon.
    const stripH = portrait ? 50 : 44;
    const hasNext = !this.final && !!this.nextGame;

    const n = Math.max(1, this.cup.scores.length);
    const headRow = portrait ? 40 : 36;
    const gap = portrait ? 12 : 10;
    const btnH = portrait ? 72 : 64;
    const gapBelowTable = this.final ? 18 : 34;

    // Rows take whatever is left after the plate, the strip and the buttons;
    // a tall portrait stage then centres the whole stack instead of leaving a
    // dead band under the table.
    const room = bottom - top;
    const chrome =
      headH +
      (hasNext ? 12 + stripH : 0) +
      16 +
      headRow +
      16 +
      gapBelowTable +
      btnH +
      gap * (n - 1);
    const rowH = Math.max(40, Math.min(portrait ? 84 : 74, (room - chrome) / n));
    const tableH = headRow + n * rowH + (n - 1) * gap + 16;
    const contentH = chrome + n * rowH;
    const startY = top + Math.max(0, (room - contentH) / 2);

    const head: Rect = { x: (w - cardW) / 2, y: startY, w: cardW, h: headH };
    const next: Rect | null = hasNext
      ? { x: (w - Math.min(cardW, 560)) / 2, y: head.y + head.h + 12, w: Math.min(cardW, 560), h: stripH }
      : null;
    const tableW = cardW;
    const tableX = (w - tableW) / 2;
    const tableTop = (next ? next.y + next.h : head.y + head.h) + 16;

    const btnW = Math.min(cardW * (this.final ? 0.46 : 0.62), this.final ? 380 : 520);
    const btnY = tableTop + tableH + gapBelowTable;

    const rows: Rect[] = Array.from({ length: n }, (_, i) => ({
      x: tableX + 16,
      y: tableTop + headRow + i * (rowH + gap),
      w: tableW - 32,
      h: rowH,
    }));

    const ctaX = this.final ? w / 2 - btnW - 8 : (w - btnW) / 2;
    return {
      w,
      h,
      portrait,
      head,
      next,
      table: { x: tableX, y: tableTop, w: tableW, h: tableH },
      headRow,
      rows,
      rowH,
      gap,
      cta: { x: ctaX, y: btnY, w: btnW, h: btnH },
      menu: { x: w / 2 + 8, y: btnY, w: btnW, h: btnH },
      hintY: btnY - 16,
    };
  }

  // ------------------------------------------------------------------- input

  update(dt: number): void {
    this.timer += dt;
    const input = this.app.input;
    input.beginFrame(dt);
    const L = this.layout();
    if (!this.final) {
      if (this.timer > 0.5 && input.anyPressed()) {
        this.app.audio.click();
        haptic('tap');
        this.hooks.next();
      }
    } else {
      if (this.timer > 0.8 && input.pressedIn(L.cta)) {
        this.app.audio.click();
        haptic('medium');
        this.hooks.restart();
      }
      if (this.timer > 0.8 && input.pressedIn(L.menu)) {
        this.app.audio.back();
        haptic('tap');
        this.hooks.menu();
      }
    }
    input.endFrame();
  }

  // -------------------------------------------------------------------- draw

  draw(g: CanvasRenderingContext2D): void {
    const L = this.layout();
    backdrop(g, L.w, L.h, this.timer);
    this.drawHead(g, L);
    if (L.next) this.drawNext(g, L.next);
    this.drawTable(g, L);
    if (this.final) this.drawFinalButtons(g, L);
    else this.drawContinue(g, L);
    screenShade(g, L.w, L.h);
  }

  /** Cabinet plate: eyebrow line, display title, round pips or the winners. */
  private drawHead(g: CanvasRenderingContext2D, L: CupLayout): void {
    const r = L.head;
    const cx = r.x + r.w / 2;
    const pop = easeOutBack(Math.min(1, this.timer / 0.34), 1.35);
    g.save();
    g.globalAlpha *= Math.min(1, pop * 1.2);
    g.translate(0, (1 - pop) * 18);

    panel(g, r.x, r.y, r.w, r.h, {
      fill: P.night,
      rim: P.nightLite,
      rimWidth: 3,
      radius: 12,
      shadow: 12,
      gloss: false,
    });
    // Colour spine on the left: the one accent every cabinet plate carries.
    g.fillStyle = this.final ? P.yellow : P.orange;
    roundRect(g, r.x + 7, r.y + 20, 5, r.h - 40, 2.5);
    g.fill();

    if (this.final) {
      const winners = cupWinners(this.cup);
      const players = this.app.players();
      const names = winners.map((pi) => players[pi]?.name?.toUpperCase() ?? '').join('  &  ');
      const namePop = easeOutElastic(Math.min(1, this.timer / 0.9));
      label(g, 'FINAL TABLE', cx, r.y + r.h * 0.18, Math.min(14, r.h * 0.11), P.cream, 'center', 0);
      title(
        g,
        'CUP CHAMPION',
        cx,
        r.y + r.h * 0.4,
        Math.min(L.portrait ? 40 : 34, r.h * 0.2),
        P.yellow,
        'center',
        5,
        P.ink,
      );
      // Trophy dots + names: the payoff line of the whole cup.
      const dotR = Math.min(20, r.h * 0.1);
      winners.forEach((pi, i) => {
        const hop = Math.max(0, Math.sin(this.timer * 3.4 - i * 0.6)) * 5;
        drawDisc(
          this.app.assets,
          g,
          pi,
          cx + (i - (winners.length - 1) / 2) * (dotR * 3.4),
          r.y + r.h * 0.63 - hop,
          dotR,
          0,
          '',
        );
      });
      g.save();
      g.translate(cx, r.y + r.h * 0.84);
      g.scale(namePop, namePop);
      const nameSize = fitSize(g, names, Math.min(28, r.h * 0.135), r.w - 90);
      title(g, names, 0, 0, nameSize, P.paper, 'center', 4, P.ink);
      g.restore();
      label(g, `AFTER ${this.cup.rounds.length} ROUNDS`, cx, r.y + r.h * 0.95, 11, P.cream, 'center', 0);
    } else {
      label(
        g,
        `ROUND ${this.cup.current} / ${this.cup.rounds.length} COMPLETE`,
        cx,
        r.y + r.h * 0.24,
        Math.min(15, r.h * 0.13),
        P.cream,
        'center',
        0,
      );
      title(
        g,
        'STANDINGS',
        cx,
        r.y + r.h * 0.54,
        Math.min(L.portrait ? 44 : 36, r.h * 0.28),
        P.yellow,
        'center',
        4,
        P.ink,
      );
      this.drawPips(g, L, cx, r.y + r.h * 0.83);
    }
    g.restore();
  }

  /** One pip per cup round: played rounds are lit, the next one blinks. */
  private drawPips(g: CanvasRenderingContext2D, L: CupLayout, cx: number, cy: number): void {
    const n = this.cup.rounds.length;
    const w = Math.min(30, Math.max(16, (L.head.w * 0.5) / n - 6));
    const h = 8;
    const gap = 6;
    const total = n * w + (n - 1) * gap;
    const blink = 0.55 + 0.45 * Math.sin(this.timer * 5);
    for (let i = 0; i < n; i++) {
      const x = cx - total / 2 + i * (w + gap);
      const played = i < this.cup.current;
      const live = i === this.cup.current;
      g.fillStyle = played ? P.yellow : live ? alpha(P.orange, blink) : P.nightLite;
      roundRect(g, x, cy - h / 2, w, h, h / 2);
      g.fill();
      g.strokeStyle = 'rgba(4,2,10,0.45)';
      g.lineWidth = 1.5;
      g.stroke();
    }
  }

  /** Coming attraction: name, icon and a chevron, so the break has momentum. */
  private drawNext(g: CanvasRenderingContext2D, r: Rect): void {
    const def = this.nextGame;
    if (!def) return;
    const cy = r.y + r.h / 2;
    panel(g, r.x, r.y, r.w, r.h, {
      fill: P.nightDeep,
      rim: P.nightLite,
      rimWidth: 2,
      radius: 8,
      shadow: 4,
      gloss: false,
    });
    g.fillStyle = P.orange;
    g.fillRect(r.x + 6, r.y + 10, 4, r.h - 20);
    label(g, 'NEXT UP', r.x + 20, cy, Math.min(13, r.h * 0.3), P.orange, 'left');
    const name = def.name.toUpperCase();
    const nameX = r.x + 20 + Math.min(150, r.w * 0.28);
    label(g, name, nameX, cy, fitSize(g, name, Math.min(18, r.h * 0.4), r.w * 0.45), P.paper, 'left');
    const iconD = r.h * 0.72;
    if (def.icon) this.app.assets.draw(g, def.icon, r.x + r.w - iconD * 0.9, cy, iconD);
    drawIcon(g, 'right', r.x + r.w - iconD * 1.8, cy, iconD * 0.5, P.cream, 2.5);
  }

  private drawTable(g: CanvasRenderingContext2D, L: CupLayout): void {
    const t = L.table;
    panel(g, t.x, t.y, t.w, t.h, {
      fill: P.nightDeep,
      rim: P.nightLite,
      rimWidth: 3,
      radius: 10,
      shadow: 10,
      gloss: false,
    });

    // Column header strip, in place of a browser-style table head.
    const cy = t.y + L.headRow * 0.55;
    g.save();
    g.fillStyle = alpha(P.ink, 0.55);
    roundRect(g, t.x + 10, t.y + 6, t.w - 20, L.headRow - 6, 4);
    g.fill();
    g.restore();
    const inner = t.x + 16;
    const innerW = t.w - 32;
    const small = Math.min(12, L.headRow * 0.36);
    label(g, 'RANK', inner + 40, cy, small, P.cream);
    label(g, 'PLAYER', inner + 126, cy, small, P.cream, 'left');
    label(g, 'POINTS', inner + innerW - 60, cy, small, P.cream);

    const players = this.app.players();
    const order = standings(this.cup);
    const places = cupPlacements(this.cup);
    const best = Math.max(1, ...this.cup.scores);
    order.forEach((pi, row) => {
      const p = players[pi];
      const r = L.rows[row];
      if (!p || !r) return;
      const slide = easeOutBack(Math.min(1, Math.max(0, (this.timer - 0.1 - row * 0.07) / 0.35)), 2);
      g.save();
      g.globalAlpha *= Math.min(1, slide * 1.4);
      g.translate((1 - slide) * 60, 0);
      this.drawRow(g, r, pi, row, places[pi] ?? row, p.name, p.color, this.cup.scores[pi] ?? 0, best);
      g.restore();
    });
  }

  /** One standing: medal, seat token, name, live share bar and the points chip. */
  private drawRow(
    g: CanvasRenderingContext2D,
    r: Rect,
    pi: number,
    row: number,
    place: number,
    name: string,
    color: string,
    points: number,
    best: number,
  ): void {
    const lead = place === 0 && this.final;
    const cy = r.y + r.h / 2;
    panel(g, r.x, r.y, r.w, r.h, {
      fill: lead ? P.nightLite : row % 2 === 0 ? P.night : P.nightDeep,
      rim: lead ? P.yellow : P.nightLite,
      rimWidth: lead ? 3 : 2,
      radius: 8,
      shadow: lead ? 6 : 3,
      gloss: false,
    });
    // Seat colour spine.
    g.fillStyle = color;
    roundRect(g, r.x + 6, r.y + 8, 6, r.h - 16, 3);
    g.fill();

    if (lead) {
      // Slow gold sheen across the champion row.
      g.save();
      chamferRect(g, r.x, r.y, r.w, r.h, 8);
      g.clip();
      const k = (this.timer * 0.35) % 1;
      const sx = r.x - r.w * 0.4 + r.w * 1.5 * k;
      g.globalAlpha *= 0.1;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(sx, r.y);
      g.lineTo(sx + r.w * 0.16, r.y);
      g.lineTo(sx + r.w * 0.04, r.y + r.h);
      g.lineTo(sx - r.w * 0.12, r.y + r.h);
      g.closePath();
      g.fill();
      g.restore();
    }

    // Rank token: gold / silver / bronze, plain violet below the podium.
    const medalR = Math.min(19, r.h * 0.28);
    orb(g, r.x + 40, cy, medalR, MEDALS[place] ?? P.nightLite);
    label(
      g,
      String(place + 1),
      r.x + 40,
      cy + 1,
      medalR * (place > 2 ? 1.05 : 1.15),
      place > 2 ? P.paper : P.ink,
    );

    drawDisc(this.app.assets, g, pi, r.x + 96, cy, Math.min(17, r.h * 0.27), 0, '');
    const nameSize = fitSize(g, name.toUpperCase(), Math.min(r.h * 0.36, 24), r.w * 0.4);
    label(g, name.toUpperCase(), r.x + 128, cy - r.h * 0.13, nameSize, P.paper, 'left');

    // Share bar: how far this seat is from the leader, as one glance.
    const chipW = Math.min(96, r.h * 1.5);
    const chipX = r.x + r.w - 16 - chipW;
    const bx = r.x + 128;
    const bw = Math.max(24, chipX - bx - 14);
    const bh = Math.max(5, Math.min(9, r.h * 0.11));
    const by = cy + r.h * 0.2;
    g.fillStyle = 'rgba(8,4,20,0.66)';
    roundRect(g, bx, by, bw, bh, bh / 2);
    g.fill();
    const frac = Math.max(0, Math.min(1, points / best));
    if (frac > 0.01) {
      g.fillStyle = color;
      roundRect(g, bx, by, Math.max(bh, bw * frac), bh, bh / 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.45)';
      roundRect(g, bx, by, Math.max(bh, bw * frac), Math.max(2, bh * 0.4), bh / 2);
      g.fill();
    }

    // Points chip: the number the cup is actually about.
    const chipH = Math.min(44, r.h * 0.62);
    panel(g, chipX, cy - chipH / 2, chipW, chipH, {
      fill: lead ? P.yellow : P.ink,
      rim: lead ? P.ink : P.nightLite,
      rimWidth: 2,
      radius: 6,
      shadow: 3,
      gloss: false,
    });
    label(
      g,
      String(points),
      chipX + chipW / 2,
      cy + 1,
      Math.min(chipH * 0.62, 30),
      lead ? P.ink : P.yellow,
      'center',
      0,
    );
    if (chipH >= 38) {
      label(g, 'PTS', chipX + chipW / 2, cy + chipH * 0.3, chipH * 0.22, lead ? P.ink : P.cream);
    }
  }

  private drawContinue(g: CanvasRenderingContext2D, L: CupLayout): void {
    const r = L.cta;
    const blink = 0.5 + 0.5 * Math.sin(this.timer * 4);
    g.save();
    g.globalAlpha = 0.4 + blink * 0.45;
    label(g, 'CONTINUE', L.w / 2, L.hintY, 12, P.cream);
    g.restore();
    button(g, r.x, r.y, r.w, r.h, `START ROUND ${this.cup.current + 1}`, {
      fill: P.yellow,
      textColor: P.ink,
      icon: 'play',
      size: Math.min(24, r.h * 0.38),
      sweep: (this.timer * 0.5) % 1,
    });
  }

  private drawFinalButtons(g: CanvasRenderingContext2D, L: CupLayout): void {
    button(g, L.cta.x, L.cta.y, L.cta.w, L.cta.h, 'PLAY AGAIN', {
      fill: P.yellow,
      textColor: P.ink,
      icon: 'play',
      size: Math.min(22, L.cta.h * 0.36),
      sweep: (this.timer * 0.5) % 1,
    });
    button(g, L.menu.x, L.menu.y, L.menu.w, L.menu.h, 'MENU', {
      fill: P.night,
      textColor: P.cream,
      rim: P.nightLite,
      icon: 'home',
      iconColor: P.cream,
      size: Math.min(22, L.menu.h * 0.36),
    });
  }
}
