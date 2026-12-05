/**
 * Kenney sheets are single PNGs that hold a grid of frames. `sheet` names the
 * manifest entry, `cols`/`rows` the grid and optionally the cell size. Most
 * Kenney sheets keep one pixel of padding around each cell, so the sprite is
 * drawn from the inside of a cell (`inset`) so neighbouring frames never leak.
 */
export interface Sprite {
  sheet: string;
  col: number;
  row: number;
  cols: number;
  rows: number;
  inset?: number;
  /** Draw size relative to the cell size, e.g. 0.9 leaves a small margin. */
  scale?: number;
}

const MANIFEST: Record<string, string> = {
  // Hand-drawn playfield artwork shipped from /public, not a Kenney sheet.
  'bg.grandprix': '/grandprix.jpg',
  'bg.gravitydash': '/gravitydash.jpg',
  'bg.football': '/football.jpg',
  'bg.sumo': '/sumo.jpg',
  'bg.handgrab': '/handgrab.jpg',
  'bg.speedskate': '/speedskate.jpg',
  'bg.tankduel': '/tankduel.jpg',
  // Plate behind the pre-match intro (purple backdrop with confetti corners).
  'bg.game': '/game.jpg',
  'token.red': '/assets/tokens/red.png',
  'token.blue': '/assets/tokens/blue.png',
  'token.green': '/assets/tokens/green.png',
  'token.yellow': '/assets/tokens/yellow.png',
  'car.red': '/assets/cars/red.png',
  'car.blue': '/assets/cars/blue.png',
  'car.green': '/assets/cars/green.png',
  'car.yellow': '/assets/cars/yellow.png',
  'tank.red': '/assets/tanks/red.png',
  'tank.blue': '/assets/tanks/blue.png',
  'tank.green': '/assets/tanks/green.png',
  'tank.yellow': '/assets/tanks/yellow.png',
  'tank.barrel_red': '/assets/tanks/barrel_red.png',
  'tank.barrel_blue': '/assets/tanks/barrel_blue.png',
  'tank.barrel_green': '/assets/tanks/barrel_green.png',
  'tank.barrel_yellow': '/assets/tanks/barrel_yellow.png',
  'tank.crate': '/assets/props/wood.png',
  'tank.barricade': '/assets/tanks/barricade.png',
  'sports.soccer': '/assets/sports/soccer.png',
  'sports.golf': '/assets/sports/golf.png',
  'sports.puck': '/assets/sports/puck.png',
  'sports.bowling': '/assets/sports/bowling.png',
  'sports.ball': '/assets/sports/ball.png',
  'sports.tennis': '/assets/sports/tennis.png',
  'animal.crocodile': '/assets/animals/crocodile.png',
  'animal.frog': '/assets/animals/frog.png',
  'animal.chicken': '/assets/animals/chicken.png',
  'animal.duck': '/assets/animals/duck.png',
  'animal.penguin': '/assets/animals/penguin.png',
  'animal.bear': '/assets/animals/bear.png',
  'animal.panda': '/assets/animals/panda.png',
  'animal.owl': '/assets/animals/owl.png',
  'animal.snake': '/assets/animals/snake.png',
  'animal.narwhal': '/assets/animals/narwhal.png',
  'animal.rabbit': '/assets/animals/rabbit.png',
  'animal.monkey': '/assets/animals/monkey.png',
  'animal.parrot': '/assets/animals/parrot.png',
  'space.ship_red': '/assets/space/ship_red.png',
  'space.ship_blue': '/assets/space/ship_blue.png',
  'space.ship_green': '/assets/space/ship_green.png',
  'space.ship_orange': '/assets/space/ship_orange.png',
  'space.laser': '/assets/space/laser_red.png',
  'space.laser_blue': '/assets/space/laser_blue.png',
  'space.laser_beam': '/assets/space/laser_beam_red.png',
  'space.meteor': '/assets/space/meteor.png',
  'space.meteor_small': '/assets/space/meteor_small.png',
  'space.enemy_red': '/assets/space/enemy_red.png',
  'space.enemy_blue': '/assets/space/enemy_blue.png',
  'space.enemy_green': '/assets/space/enemy_green.png',
  'space.pill_red': '/assets/space/pill_red.png',
  'space.pill_yellow': '/assets/space/pill_yellow.png',
  'space.pickup_star': '/assets/space/pickup_star.png',
  'puzzle.coin': '/assets/puzzle/coin.png',
  'puzzle.ball_blue': '/assets/puzzle/ball_blue.png',
  'puzzle.ball_grey': '/assets/puzzle/ball_grey.png',
  'prop.coin_diamond': '/assets/props/coindiamond.png',
  'prop.star_bronze': '/assets/props/starbronze.png',
  'prop.star_diamond': '/assets/props/stardiamond.png',

  // Kenney UI Pack: every sheet is a 10 x 10 style atlas of 192 x 64 buttons.
  'ui.yellow': '/assets/ui/yellow_border.png',
  'ui.blue': '/assets/ui/blue_border.png',
  'ui.green': '/assets/ui/green_border.png',
  'ui.red': '/assets/ui/red_border.png',
  'ui.grey': '/assets/ui/grey_flat.png',
  'ui.blue_gloss': '/assets/ui/blue_gloss.png',
  'ui.yellow_gloss': '/assets/ui/yellow_gloss.png',
  'ui.grey_gloss': '/assets/ui/grey_gloss.png',
  'ui.slide': '/assets/ui/slide_grey.png',
  'ui.finger': '/assets/ui/finger.png',

  // Sports ground atlases: 9 x 13 tiles per scheme (208 tiles each).
  'ground.grass': '/assets/grounds/grass.png',
  'ground.grass_mown': '/assets/grounds/grass_mown.png',
  'ground.grass_wide': '/assets/grounds/grass_wide.png',
  'ground.tarmac': '/assets/grounds/tarmac.png',
  'ground.gravel': '/assets/grounds/gravel.png',
  'ground.ice': '/assets/grounds/ice_blue.png',
  'ground.ice_red': '/assets/grounds/ice_red.png',
  'ground.beige': '/assets/grounds/beige_blue.png',
  'ground.beige_red': '/assets/grounds/beige_red.png',
  'ground.road': '/assets/grounds/road_asphalt.png',
  'ground.road_grass': '/assets/grounds/road_grass.png',
  'ground.road_dirt': '/assets/grounds/road_dirt.png',

  // Full-body party characters, one per player colour (CC0, Rgsdev).
  'character.red': '/assets/characters/red.png',
  'character.blue': '/assets/characters/blue.png',
  'character.green': '/assets/characters/green.png',
  'character.yellow': '/assets/characters/yellow.png',

  // Boardgame discs (top-down pawns).
  'chip.red': '/assets/chips/red.png',
  'chip.blue': '/assets/chips/blue.png',
  'chip.green': '/assets/chips/green.png',
  'chip.yellow': '/assets/chips/yellow.png',
  'chip.purple': '/assets/chips/purple.png',
  'dice.white': '/assets/dice/white.png',
  'dice.red': '/assets/dice/red.png',

  // Kenney Board Game Pack playing cards (CC0), used by the card covers.
  'card.back_red': '/assets/cards/back_red.png',
  'card.back_blue': '/assets/cards/back_blue.png',
  'card.spades_ace': '/assets/cards/spades_ace.png',
  'card.hearts_king': '/assets/cards/hearts_king.png',

  // Kenney Board Game Icons (CC0): crisp white pictograms that sit on the
  // dark corner stickers of each library card.
  'badge.timer': '/assets/badges/timer.png',
  'badge.hourglass': '/assets/badges/hourglass.png',
  'badge.flag': '/assets/badges/flag.png',
  'badge.hand': '/assets/badges/hand.png',
  'badge.cards': '/assets/badges/cards.png',
  'badge.puzzle': '/assets/badges/puzzle.png',
  'badge.sword': '/assets/badges/sword.png',
  'badge.spinner': '/assets/badges/spinner.png',
  'badge.burst': '/assets/badges/burst.png',
  'badge.crown': '/assets/badges/crown.png',
  'badge.token': '/assets/badges/token.png',
  'badge.pawn': '/assets/badges/pawn.png',
  'badge.apple': '/assets/badges/apple.png',
  'badge.gate': '/assets/badges/gate.png',
  'badge.rotate': '/assets/badges/rotate.png',
  'badge.arrow_right': '/assets/badges/arrow_right.png',
  'badge.hexagon': '/assets/badges/hexagon.png',
  'badge.pouch': '/assets/badges/pouch.png',
  'badge.notepad': '/assets/badges/notepad.png',
  'badge.fire': '/assets/badges/fire.png',
  'badge.target': '/assets/badges/target.png',

  // Physics props used as arena scenery.
  'prop.bush': '/assets/props/bush.png',
  'prop.cactus': '/assets/props/cactus.png',
  'prop.grass': '/assets/props/grass.png',
  'prop.rock': '/assets/props/rock.png',
  'prop.snow': '/assets/props/snow.png',
  'prop.stone': '/assets/props/stone.png',
  'prop.wood': '/assets/props/wood.png',
  'prop.alien': '/assets/props/alien.png',
  'prop.coin': '/assets/props/coingold.png',
  'prop.coin_silver': '/assets/props/coinsilver.png',
  'prop.coin_bronze': '/assets/props/coinbronze.png',
  'prop.star': '/assets/props/stargold.png',
  'prop.star_silver': '/assets/props/starsilver.png',
  'prop.cone': '/assets/props/cone.png',
  'prop.barrel': '/assets/props/barrel.png',
  'prop.tires': '/assets/props/tires.png',
  'prop.tree': '/assets/props/tree.png',
  // Sports Pack balls double as physics props.
  'prop.ball': '/assets/sports/ball.png',
  'prop.soccer': '/assets/sports/soccer.png',
  'prop.tennis': '/assets/sports/tennis.png',
  'prop.puck': '/assets/sports/puck.png',
  'prop.golf': '/assets/sports/golf.png',
  'prop.bowling': '/assets/sports/bowling.png',

  // Kenney Rolling Ball Assets (CC0-1.0), selected for physics-ball visuals.
  'rolling.red': '/assets/kenney-rolling-ball-assets/PNG/Retina/ball_red_large.png',
  'rolling.blue': '/assets/kenney-rolling-ball-assets/PNG/Retina/ball_blue_large.png',
  'rolling.red_alt': '/assets/kenney-rolling-ball-assets/PNG/Retina/ball_red_large_alt.png',
  'rolling.blue_alt': '/assets/kenney-rolling-ball-assets/PNG/Retina/ball_blue_large_alt.png',

  'fx.star': '/assets/fx/star.png',
  'fx.smoke': '/assets/fx/smoke.png',
  'fx.spark': '/assets/fx/spark.png',
  'fx.circle': '/assets/fx/circle.png',
  'fx.magic': '/assets/fx/magic.png',
  'fx.flame': '/assets/fx/flame.png',
  'fx.twirl': '/assets/fx/twirl.png',
  'fx.trace': '/assets/fx/trace.png',
  'fx.muzzle': '/assets/fx/muzzle.png',
  'fx.dust': '/assets/fx/dust.png',
};

// Animated full-body player characters: four idle frames and an eight-frame
// walk cycle per colour, generated from the CC0 Rgsdev pack.
for (const colour of ['red', 'blue', 'green', 'yellow']) {
  for (let i = 0; i < 4; i++) MANIFEST[`character.${colour}.idle${i}`] = `/assets/characters/${colour}-idle${i}.png`;
  for (let i = 0; i < 8; i++) MANIFEST[`character.${colour}.walk${i}`] = `/assets/characters/${colour}-walk${i}.png`;
}

/** Player colours in Kenney sheet order. */
export const KENNEY_ORDER = ['red', 'blue', 'green', 'yellow'] as const;

/**
 * Menu-critical sprites: the home screen and the library only paint these, so
 * they are fetched first and the boot screen lifts as soon as they are in.
 */
const CRITICAL = [
  'ui.yellow_border',
  'ui.blue_border',
  'ui.green_border',
  'ui.red_border',
  'ui.grey_flat',
  'ui.blue_gloss',
  'ui.yellow_gloss',
  'ui.grey_gloss',
  'ui.finger',
  'chip.red',
  'chip.blue',
  'chip.green',
  'chip.yellow',
  'token.red',
  'token.blue',
  'token.green',
  'token.yellow',
];

/**
 * Every sprite a game card paints as its icon. Listed literally (instead of
 * importing the game modules) so the menu never waits on effect atlases.
 */
const MENU_ICONS = [
  'animal.bear', 'animal.crocodile', 'animal.duck', 'animal.frog', 'animal.monkey', 'animal.owl',
  'animal.panda', 'animal.parrot', 'animal.penguin', 'animal.rabbit', 'animal.snake',
  'badge.apple', 'badge.arrow_right', 'badge.burst', 'badge.cards', 'badge.crown', 'badge.fire',
  'badge.flag', 'badge.gate', 'badge.hand', 'badge.hexagon', 'badge.hourglass', 'badge.notepad',
  'badge.pawn', 'badge.pouch', 'badge.puzzle', 'badge.rotate', 'badge.spinner', 'badge.sword',
  'badge.target', 'badge.timer', 'badge.token',
  'card.back_blue', 'card.back_red', 'card.hearts_king', 'card.spades_ace',
  'car.blue', 'car.green', 'car.red', 'car.yellow',
  'character.green.walk2',
  'chip.red', 'dice.red', 'dice.white',
  'fx.dust', 'fx.magic', 'fx.spark', 'fx.twirl',
  'prop.alien', 'prop.cactus', 'prop.coin', 'prop.cone', 'prop.grass', 'prop.rock', 'prop.star',
  'prop.star_diamond', 'prop.stone', 'prop.tires',
  'space.meteor', 'space.meteor_small', 'space.pickup_star', 'space.ship_blue', 'space.ship_green',
  'space.ship_orange',
  'sports.ball', 'sports.bowling', 'sports.golf', 'sports.puck', 'sports.soccer', 'sports.tennis',
  'tank.barrel_red', 'tank.green', 'tank.red', 'tank.yellow', 'token.blue',
];

/** Loading progress pushed to the boot screen. */
export interface LoadProgress {
  loaded: number;
  total: number;
}

export class Assets {
  // Private fields (not TypeScript `private`) so a test double may spread the
  // prototype without losing the bound receiver inside `frame`.
  #images = new Map<string, HTMLImageElement>();
  #failed = new Set<string>();
  #progress: LoadProgress = { loaded: 0, total: 0 };
  /** White pictograms tinted once per colour, then reused every frame. */
  #tinted = new Map<string, HTMLCanvasElement>();

  /**
   * Loads every sheet. `onMenuReady` fires once the sprites the menu needs are
   * decoded so the first frame can paint without waiting for effect atlases.
   */
  async loadAll(onMenuReady?: () => void): Promise<void> {
    const entries = Object.entries(MANIFEST);
    const critical = new Set([...CRITICAL, ...MENU_ICONS]);
    const first = entries.filter(([key]) => critical.has(key));
    const rest = entries.filter(([key]) => !critical.has(key));
    this.#progress = { loaded: 0, total: entries.length };
    await this.loadBatch(first);
    onMenuReady?.();
    // The rest is only needed once a match starts; never delay a frame for it.
    void this.loadBatch(rest);
  }

  get loaded(): LoadProgress {
    return this.#progress;
  }

  /** Fetches a batch in parallel; each image decodes off the critical path. */
  private loadBatch(entries: [string, string][]): Promise<void> {
    return Promise.all(entries.map(([key, src]) => this.load(key, src))).then(() => undefined);
  }

  private load(key: string, src: string): Promise<void> {
    return new Promise<void>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.#images.set(key, img);
        this.done(resolve);
      };
      img.onerror = () => {
        this.#failed.add(key);
        this.done(resolve);
      };
      img.src = src;
    });
  }

  private done(resolve: () => void): void {
    this.#progress = { ...this.#progress, loaded: this.#progress.loaded + 1 };
    resolve();
  }

  get(key: string): HTMLImageElement | undefined {
    return this.#images.get(key);
  }

  has(key: string): boolean {
    return this.#images.has(key);
  }

  get failures(): string[] {
    return [...this.#failed];
  }

  /** Source rectangle of a sheet sprite, in image pixels. */
  frame(sprite: Sprite): { img: HTMLImageElement; sx: number; sy: number; sw: number; sh: number } | null {
    const img = this.#images.get(sprite.sheet);
    if (!img) return null;
    const cw = img.width / sprite.cols;
    const ch = img.height / sprite.rows;
    const inset = sprite.inset ?? 1;
    return {
      img,
      sx: sprite.col * cw + inset,
      sy: sprite.row * ch + inset,
      sw: cw - inset * 2,
      sh: ch - inset * 2,
    };
  }

  /** Draw a sheet sprite centred at x,y, scaled so its long side matches `size`. */
  drawSprite(
    g: CanvasRenderingContext2D,
    sprite: Sprite,
    x: number,
    y: number,
    size: number,
    angle = 0,
    alpha = 1,
    flipX = false,
  ): boolean {
    const f = this.frame(sprite);
    if (!f) return false;
    const k = (size / Math.max(f.sw, f.sh)) * (sprite.scale ?? 1);
    const w = f.sw * k;
    const h = f.sh * k;
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    if (flipX) g.scale(-1, 1);
    g.globalAlpha *= alpha;
    if (f.sw > 0 && f.sh > 0 && w > 0 && h > 0) {
      g.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, -w / 2, -h / 2, w, h);
    }
    g.restore();
    return true;
  }

  /** Nine-slice a sheet sprite so buttons and panels keep crisp borders. */
  drawNine(
    g: CanvasRenderingContext2D,
    sprite: Sprite,
    x: number,
    y: number,
    w: number,
    h: number,
    slice = 10,
    alpha = 1,
  ): boolean {
    const f = this.frame(sprite);
    if (!f || f.sw <= slice * 2 || f.sh <= slice * 2) return false;
    const s = Math.min(slice, w / 2, h / 2);
    const sw = f.sw - slice * 2;
    const sh = f.sh - slice * 2;
    const dw = w - s * 2;
    const dh = h - s * 2;
    g.save();
    g.globalAlpha *= alpha;
    const part = (sx: number, sy: number, swp: number, shp: number, dx: number, dy: number, dwp: number, dhp: number): void => {
      if (swp > 0 && shp > 0 && dwp > 0 && dhp > 0) g.drawImage(f.img, sx, sy, swp, shp, dx, dy, dwp, dhp);
    };
    part(f.sx, f.sy, slice, slice, x, y, s, s);
    part(f.sx + slice, f.sy, sw, slice, x + s, y, dw, s);
    part(f.sx + slice + sw, f.sy, slice, slice, x + s + dw, y, s, s);
    part(f.sx, f.sy + slice, slice, sh, x, y + s, s, dh);
    part(f.sx + slice, f.sy + slice, sw, sh, x + s, y + s, dw, dh);
    part(f.sx + slice + sw, f.sy + slice, slice, sh, x + s + dw, y + s, s, dh);
    part(f.sx, f.sy + slice + sh, slice, slice, x, y + s + dh, s, s);
    part(f.sx + slice, f.sy + slice + sh, sw, slice, x + s, y + s + dh, dw, s);
    part(f.sx + slice + sw, f.sy + slice + sh, slice, slice, x + s + dw, y + s + dh, s, s);
    g.restore();
    return true;
  }

  /** Draw an image centred at x,y with a target height, preserving aspect. */
  draw(g: CanvasRenderingContext2D, key: string, x: number, y: number, size: number, angle = 0, alpha = 1, flipX = false): boolean {
    const img = this.#images.get(key);
    if (!img) return false;
    const s = size / Math.max(img.width, img.height);
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    if (flipX) g.scale(-1, 1);
    // Multiply, never overwrite: the caller may be fading a whole card in.
    g.globalAlpha *= alpha;
    const dw = img.width * s;
    const dh = img.height * s;
    if (img.width > 0 && img.height > 0 && dw > 0 && dh > 0) {
      g.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    }
    g.restore();
    return true;
  }

  /**
   * Draw a white pictogram (Kenney board-game icon) in an arbitrary colour.
   * The tinted copy is cached per key+colour so the per-frame cost is one
   * `drawImage`, not a canvas composite.
   */
  drawTinted(
    g: CanvasRenderingContext2D,
    key: string,
    x: number,
    y: number,
    size: number,
    color: string,
    angle = 0,
    alpha = 1,
    flipX = false,
  ): boolean {
    const img = this.#images.get(key);
    if (!img) return false;
    const cacheKey = `${key}|${color}`;
    let tinted = this.#tinted.get(cacheKey);
    if (!tinted && typeof document !== 'undefined') {
      tinted = document.createElement('canvas');
      tinted.width = img.width;
      tinted.height = img.height;
      const c = tinted.getContext('2d');
      if (!c) return this.draw(g, key, x, y, size, angle, alpha, flipX);
      c.drawImage(img, 0, 0);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = color;
      c.fillRect(0, 0, tinted.width, tinted.height);
      this.#tinted.set(cacheKey, tinted);
    }
    if (!tinted) return this.draw(g, key, x, y, size, angle, alpha, flipX);
    const s = size / Math.max(tinted.width, tinted.height);
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    if (flipX) g.scale(-1, 1);
    g.globalAlpha *= alpha;
    const dw = tinted.width * s;
    const dh = tinted.height * s;
    if (tinted.width > 0 && tinted.height > 0 && dw > 0 && dh > 0) {
      g.drawImage(tinted, -dw / 2, -dh / 2, dw, dh);
    }
    g.restore();
    return true;
  }
}
