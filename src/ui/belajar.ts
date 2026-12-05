import type { App } from '../core/app';
import {
  GRADES,
  gradeStars,
  learningFormatForLevel,
  levelInfo,
  starsOf,
  subjectColor,
  subjectIcon,
  subjectsOf,
  type LevelInfo,
} from '../core/curriculum';
import { buildLesson, drawLessonToken, lessonTokenAt, type Lesson } from '../core/lesson';
import type { Scene } from '../core/match';
import type { Rect } from '../core/types';
import { designH, designW, safe } from '../core/viewport';
import { P, backdrop, drawIcon, fitSize, label, panel, roundButton, title } from '../core/ui234';

export interface BelajarHooks {
  /** Leave the education flow and return to the shell. */
  exit(): void;
  /** Open the level: runs its mini-game with the lesson's objects swapped in. */
  play(gameId: string, lesson: Lesson, level: LevelInfo): void;
  /** Launch the matching 3D environment for alternating curriculum levels. */
  play3D(level: LevelInfo): void;
}

type BScreen = 'grades' | 'subjects' | 'levels';

/** Levels per subject, straight from the 10-domain x 10-level map. */
const PER_SUBJECT = 10;

/**
 * NookPlay Belajar - grade -> subject -> level picker. There is no separate
 * lesson screen: opening a level drops straight into that level's mini-game,
 * where the coins, stars and targets are redrawn as the topic's content (see
 * `lesson.ts`). The material lives inside the game, not beside it.
 */
export class BelajarScene implements Scene {
  private screen: BScreen = 'grades';
  private grade = 0;
  private subject = 0;
  private t = 0;
  private enterT = 0;

  constructor(
    private app: App,
    private hooks: BelajarHooks,
  ) {}

  enter(): void {
    this.app.input.players = 1;
    this.app.input.topInset = 0;
    this.enterT = 0;
  }

  update(dt: number): void {
    const input = this.app.input;
    input.beginFrame(dt);
    this.t += dt;
    this.enterT += dt;

    if (input.escapePressed() || this.press(this.backRect())) {
      this.app.audio.back();
      this.back();
      input.endFrame();
      return;
    }

    if (this.screen === 'grades') {
      this.gradeRects().forEach((r, i) => this.press(r) && this.openGrade(i));
    } else if (this.screen === 'subjects') {
      this.subjectRects().forEach((r, i) => this.press(r) && this.openSubject(i));
    } else {
      this.levelRects().forEach((r, i) => this.press(r) && this.openLevel(i));
    }
    input.endFrame();
  }

  // ------------------------------------------------------------------ layout

  private backRect(): Rect {
    const s = safe();
    const d = 58;
    return { x: 20 + s.left, y: s.top + 16, w: d, h: d };
  }

  private headY(): number {
    return safe().top + 16 + 29;
  }

  private area(): Rect {
    const w = designW();
    const h = designH();
    const s = safe();
    const pad = Math.min(46, w * 0.035);
    const top = s.top + 16 + 78;
    const bottom = h - Math.max(24, s.bottom + 20);
    return { x: pad, y: top, w: w - pad * 2, h: bottom - top };
  }

  private grid(area: Rect, cols: number, rows: number, gap: number): Rect[] {
    const cw = (area.w - gap * (cols - 1)) / cols;
    const ch = (area.h - gap * (rows - 1)) / rows;
    const out: Rect[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        out.push({ x: area.x + c * (cw + gap), y: area.y + r * (ch + gap), w: cw, h: ch });
      }
    }
    return out;
  }

  private gradeRects(): Rect[] {
    return this.grid(this.area(), 7, 2, 14).slice(0, GRADES.length);
  }

  private subjectRects(): Rect[] {
    const a = this.area();
    const gap = 14;
    const cols = 5;
    const cw = (a.w - gap * (cols - 1)) / cols;
    const ch = Math.min(190, (a.h - gap) / 2);
    return Array.from({ length: 10 }, (_, i) => ({
      x: a.x + (i % cols) * (cw + gap),
      y: a.y + Math.floor(i / cols) * (ch + gap),
      w: cw,
      h: ch,
    }));
  }

  private levelRects(): Rect[] {
    return this.grid(this.area(), 5, 2, 16).slice(0, PER_SUBJECT);
  }

  // ------------------------------------------------------------------ actions

  private openGrade(i: number): void {
    this.app.audio.click();
    this.grade = i;
    this.screen = 'subjects';
    this.enterT = 0;
  }

  private openSubject(i: number): void {
    this.app.audio.click();
    this.subject = i;
    this.screen = 'levels';
    this.enterT = 0;
  }

  private openLevel(i: number): void {
    this.app.audio.click();
    const level = levelInfo(this.grade, this.subject * PER_SUBJECT + i + 1);
    if (learningFormatForLevel(level.n) === '3D') {
      this.hooks.play3D(level);
      return;
    }
    this.hooks.play(level.gameId, buildLesson(level), level);
  }

  private back(): void {
    if (this.screen === 'levels') this.screen = 'subjects';
    else if (this.screen === 'subjects') this.screen = 'grades';
    else this.hooks.exit();
    this.enterT = 0;
  }

  private press(r: Rect): boolean {
    return this.app.input.pressedIn(r);
  }

  // -------------------------------------------------------------------- draw

  draw(g: CanvasRenderingContext2D): void {
    backdrop(g, designW(), designH(), this.t);
    g.save();
    g.globalAlpha = Math.min(1, this.enterT / 0.35);
    if (this.screen === 'grades') this.drawGrades(g);
    else if (this.screen === 'subjects') this.drawSubjects(g);
    else this.drawLevels(g);
    g.restore();
    this.drawBack(g);
  }

  private drawBack(g: CanvasRenderingContext2D): void {
    const r = this.backRect();
    roundButton(g, r.x + r.w / 2, r.y + r.h / 2, r.w, 'back', { fill: P.nightLite, iconColor: P.cream });
  }

  private stars(g: CanvasRenderingContext2D, cx: number, cy: number, size: number, count: number): void {
    const gap = size * 1.15;
    for (let i = 0; i < 3; i++) {
      drawIcon(g, 'star', cx + (i - 1) * gap, cy, size, i < count ? P.yellow : 'rgba(8,34,54,0.22)', 2);
    }
  }

  private header(g: CanvasRenderingContext2D, main: string, sub: string): void {
    const w = designW();
    title(g, main, w / 2, this.headY(), 40, '#ffffff', 'center', 7, P.ink);
    if (sub) label(g, sub, w / 2, this.headY() + 34, 18, P.inkSoft, 'center', 3, P.ink);
  }

  private drawGrades(g: CanvasRenderingContext2D): void {
    this.header(g, 'PILIH JENJANG', 'NOOKPLAY BELAJAR');
    this.gradeRects().forEach((r, i) => {
      const gr = GRADES[i];
      if (!gr) return;
      panel(g, r.x, r.y, r.w, r.h, { fill: subjectColor(gr.name), radius: 20, shadow: 8 });
      label(g, gr.name, r.x + r.w / 2, r.y + r.h * 0.36, fitSize(g, gr.name, 30, r.w - 20), '#ffffff', 'center', 5, P.ink);
      label(g, gr.phase, r.x + r.w / 2, r.y + r.h * 0.56, 14, 'rgba(255,255,255,0.9)', 'center', 3, P.ink);
      this.stars(g, r.x + r.w / 2, r.y + r.h * 0.78, 15, Math.round((gradeStars(i) / 100) * 3));
    });
  }

  private drawSubjects(g: CanvasRenderingContext2D): void {
    const gr = GRADES[this.grade];
    this.header(g, gr ? gr.name : '', 'PILIH MATA PELAJARAN');
    const subjects = subjectsOf(this.grade);
    this.subjectRects().forEach((r, i) => {
      const name = subjects[i];
      if (!name) return;
      panel(g, r.x, r.y, r.w, r.h, { fill: subjectColor(name), radius: 20, shadow: 8 });
      drawIcon(g, subjectIcon(name), r.x + r.w / 2, r.y + r.h * 0.32, Math.min(58, r.w * 0.34), '#ffffff', 3);
      label(g, name, r.x + r.w / 2, r.y + r.h * 0.66, fitSize(g, name, 20, r.w - 20), '#ffffff', 'center', 4, P.ink);
      label(g, '10 LEVEL', r.x + r.w / 2, r.y + r.h * 0.82, 13, 'rgba(255,255,255,0.92)', 'center', 3, P.ink);
    });
  }

  private drawLevels(g: CanvasRenderingContext2D): void {
    const gr = GRADES[this.grade];
    const subjects = subjectsOf(this.grade);
    this.header(g, gr ? gr.name : '', subjects[this.subject] ?? '');
    this.levelRects().forEach((r, i) => {
      const level = levelInfo(this.grade, this.subject * PER_SUBJECT + i + 1);
      const stars = starsOf(level.id);
      panel(g, r.x, r.y, r.w, r.h, { fill: level ? subjectColor(level.subject) : P.night, radius: 18, shadow: 7 });
      // A live preview of the object the game will use for this level.
      const lesson = buildLesson(level);
      const preview = lessonTokenAt(lesson, 0);
      if (preview) drawLessonToken(g, preview, r.x + 46, r.y + r.h * 0.5, Math.min(62, r.h * 0.5), 0, 1);
      const format = learningFormatForLevel(level.n);
      const levelLabel = `LEVEL ${i + 1} · ${format}`;
      label(g, levelLabel, r.x + r.w - 16, r.y + r.h * 0.34, fitSize(g, levelLabel, 20, r.w - 24), '#ffffff', 'right', 4, P.ink);
      label(g, level.topic, r.x + r.w - 16, r.y + r.h * 0.6, fitSize(g, level.topic, 14, r.w - 100), 'rgba(255,255,255,0.92)', 'right', 3, P.ink);
      this.stars(g, r.x + r.w - 16 - 20 * 1.15 * 2, r.y + r.h * 0.84, 13, stars);
    });
    const a = this.area();
    const formatHint = 'Level ganjil 2D · genap 3D · topik dan progres sama';
    label(g, formatHint, a.x + a.w / 2, a.y - 14, fitSize(g, formatHint, 16, a.w - 16), P.cream, 'center', 3, P.ink);
  }
}
