// Curated extraction from local Kenney asset packs into public/assets.
// Source zips are downloaded by scripts/fetch-kenney.sh into .assetsrc (not committed).
import { cp, mkdir, access, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';

const SRC = '.assetsrc';
const OUT = 'public/assets';

const plan = [
  // Boardgame player tokens (top-down discs) - one per player colour.
  ['boardgame-pack/PNG/Pieces (Red)/pieceRed_border00.png', 'tokens/red.png'],
  ['boardgame-pack/PNG/Pieces (Blue)/pieceBlue_border00.png', 'tokens/blue.png'],
  ['boardgame-pack/PNG/Pieces (Green)/pieceGreen_border00.png', 'tokens/green.png'],
  ['boardgame-pack/PNG/Pieces (Yellow)/pieceYellow_border00.png', 'tokens/yellow.png'],

  // Top-down racing cars.
  ['racing-pack/PNG/Cars/car_red_1.png', 'cars/red.png'],
  ['racing-pack/PNG/Cars/car_blue_1.png', 'cars/blue.png'],
  ['racing-pack/PNG/Cars/car_green_1.png', 'cars/green.png'],
  ['racing-pack/PNG/Cars/car_yellow_1.png', 'cars/yellow.png'],

  // Tanks.
  ['top-down-tanks-remastered/PNG/Default size/tankBody_red.png', 'tanks/red.png'],
  ['top-down-tanks-remastered/PNG/Default size/tankBody_blue.png', 'tanks/blue.png'],
  ['top-down-tanks-remastered/PNG/Default size/tankBody_green.png', 'tanks/green.png'],
  ['top-down-tanks-remastered/PNG/Default size/tankBody_dark.png', 'tanks/yellow.png'],
  ['top-down-tanks-remastered/PNG/Default size/tankRed_barrel1.png', 'tanks/barrel_red.png'],
  ['top-down-tanks-remastered/PNG/Default size/tankBlue_barrel1.png', 'tanks/barrel_blue.png'],
  ['top-down-tanks-remastered/PNG/Default size/tankGreen_barrel1.png', 'tanks/barrel_green.png'],
  ['top-down-tanks-remastered/PNG/Default size/tankDark_barrel1.png', 'tanks/barrel_yellow.png'],
  ['top-down-tanks-remastered/PNG/Default size/crateWood.png', 'tanks/crate.png'],
  ['top-down-tanks-remastered/PNG/Default size/barricadeMetal.png', 'tanks/barricade.png'],

  // Sports equipment.
  ['sports-pack/PNG/Equipment/ball_soccer1.png', 'sports/soccer.png'],
  ['sports-pack/PNG/Equipment/ball_golf.png', 'sports/golf.png'],
  ['sports-pack/PNG/Equipment/ball_puck.png', 'sports/puck.png'],
  ['sports-pack/PNG/Equipment/ball_bowling3.png', 'sports/bowling.png'],
  ['sports-pack/PNG/Equipment/ball_generic1.png', 'sports/ball.png'],
  ['sports-pack/PNG/Equipment/ball_tennis2.png', 'sports/tennis.png'],

  // Animals used as distinct game mascots / hazards.
  ['animal-pack-remastered/PNG/Round/crocodile.png', 'animals/crocodile.png'],
  ['animal-pack-remastered/PNG/Round/frog.png', 'animals/frog.png'],
  ['animal-pack-remastered/PNG/Round/chicken.png', 'animals/chicken.png'],
  ['animal-pack-remastered/PNG/Round/duck.png', 'animals/duck.png'],
  ['animal-pack-remastered/PNG/Round/penguin.png', 'animals/penguin.png'],
  ['animal-pack-remastered/PNG/Round/bear.png', 'animals/bear.png'],
  ['animal-pack-remastered/PNG/Round/panda.png', 'animals/panda.png'],
  ['animal-pack-remastered/PNG/Round/owl.png', 'animals/owl.png'],
  ['animal-pack-remastered/PNG/Round/snake.png', 'animals/snake.png'],
  ['animal-pack-remastered/PNG/Round/narwhal.png', 'animals/narwhal.png'],
  ['animal-pack-remastered/PNG/Round/rabbit.png', 'animals/rabbit.png'],
  ['animal-pack-remastered/PNG/Round/monkey.png', 'animals/monkey.png'],
  ['animal-pack-remastered/PNG/Round/parrot.png', 'animals/parrot.png'],

  // Space.
  ['space-shooter-remastered/PNG/playerShip1_red.png', 'space/ship_red.png'],
  ['space-shooter-remastered/PNG/playerShip1_blue.png', 'space/ship_blue.png'],
  ['space-shooter-remastered/PNG/playerShip1_green.png', 'space/ship_green.png'],
  ['space-shooter-remastered/PNG/playerShip1_orange.png', 'space/ship_orange.png'],
  ['space-shooter-remastered/PNG/Lasers/laserRed01.png', 'space/laser_red.png'],
  ['space-shooter-remastered/PNG/Lasers/laserBlue01.png', 'space/laser_blue.png'],
  ['space-shooter-remastered/PNG/Meteors/meteorBrown_big1.png', 'space/meteor.png'],
  ['space-shooter-remastered/PNG/Meteors/meteorGrey_small1.png', 'space/meteor_small.png'],

  // Puzzle tiles & pips.
  ['puzzle-pack-1/PNG/Default/ballBlue.png', 'puzzle/ball_blue.png'],
  ['puzzle-pack-1/PNG/Default/ballGrey.png', 'puzzle/ball_grey.png'],
  ['puzzle-pack-2/PNG/Coins/coin_01.png', 'puzzle/coin.png'],

  // Effects.
  ['particle-pack/PNG (Transparent)/star_01.png', 'fx/star.png'],
  ['particle-pack/PNG (Transparent)/smoke_01.png', 'fx/smoke.png'],
  ['particle-pack/PNG (Transparent)/spark_01.png', 'fx/spark.png'],

  // --- UI atlas: 10 states x 10 styles, one 192x64 button each (Kenney UI Pack).
  ...['blue', 'green', 'grey', 'red', 'yellow'].map((c) => [
    `ui-pack/PNG/${c[0].toUpperCase()}${c.slice(1)}/Default/button_rectangle_flat.png`,
    `ui/${c}_flat.png`,
  ]),
  ...['blue', 'green', 'grey', 'red', 'yellow'].map((c) => [
    `ui-pack/PNG/${c[0].toUpperCase()}${c.slice(1)}/Default/button_rectangle_border.png`,
    `ui/${c}_border.png`,
  ]),
  ['ui-pack/PNG/Blue/Default/button_rectangle_depth_gloss.png', 'ui/blue_gloss.png'],
  ['ui-pack/PNG/Yellow/Default/button_rectangle_depth_gloss.png', 'ui/yellow_gloss.png'],
  ['ui-pack/PNG/Grey/Default/button_rectangle_depth_gloss.png', 'ui/grey_gloss.png'],
  ['ui-pack/PNG/Grey/Default/slide_horizontal_grey.png', 'ui/slide_grey.png'],
  ['ui-pack/PNG/Yellow/Default/slide_horizontal_color.png', 'ui/slide_yellow.png'],

  // --- Ground tiles: 208 tiles in 10 sport schemes, laid out 9x13 per scheme.
  ['sports-pack/Tilesheet/groundGrass.png', 'grounds/grass.png'],
  ['sports-pack/Tilesheet/groundGrass_mown.png', 'grounds/grass_mown.png'],
  ['sports-pack/Tilesheet/groundGrass_mownWide.png', 'grounds/grass_wide.png'],
  ['sports-pack/Tilesheet/groundTarmac.png', 'grounds/tarmac.png'],
  ['sports-pack/Tilesheet/groundGravel.png', 'grounds/gravel.png'],
  ['sports-pack/Tilesheet/groundIce_blue.png', 'grounds/ice_blue.png'],
  ['sports-pack/Tilesheet/groundIce_red.png', 'grounds/ice_red.png'],
  ['sports-pack/Tilesheet/groundBeige_blue.png', 'grounds/beige_blue.png'],
  ['sports-pack/Tilesheet/groundBeige_red.png', 'grounds/beige_red.png'],
  ['sports-pack/Tilesheet/groundBeige_white.png', 'grounds/beige_white.png'],

  // --- Player characters are no longer the Kenney Sports Pack busts.
  // They are the CC0 full-body characters by Rgsdev in public/assets/characters
  // (see characters/CREDITS.txt). Kept out of the .assetsrc copy plan so this
  // script cannot silently restore the old half-body sprites.

  // --- Boardgame chip atlas (six chips per colour: button, faces, sides).
  ...['Red', 'Blue', 'Green', 'Yellow', 'Purple'].map((c) => [
    `boardgame-pack/PNG/Pieces (${c})/piece${c}_border00.png`,
    `chips/${c.toLowerCase()}.png`,
  ]),
  ['boardgame-pack/PNG/Dice/dieWhite_border1.png', 'dice/white.png'],
  ['boardgame-pack/PNG/Dice/dieRed_border1.png', 'dice/red.png'],

  // --- Racing tiles: asphalt, grass and dirt road in one atlas.
  ['racing-pack/PNG/Tiles/Asphalt road/road_asphalt01.png', 'grounds/road_asphalt.png'],
  ['racing-pack/PNG/Tiles/Grass/land_grass01.png', 'grounds/road_grass.png'],
  ['racing-pack/PNG/Tiles/Dirt road/road_dirt01.png', 'grounds/road_dirt.png'],
  ['racing-pack/PNG/Objects/cone_straight.png', 'props/cone.png'],
  ['racing-pack/PNG/Objects/barrel_red.png', 'props/barrel.png'],
  ['racing-pack/PNG/Objects/tires_red.png', 'props/tires.png'],
  ['racing-pack/PNG/Objects/tree_large.png', 'props/tree.png'],

  // --- Space shooter extras.
  ['space-shooter-remastered/PNG/Effects/fire00.png', 'space/laser_beam_red.png'],
  ['space-shooter-remastered/PNG/Effects/star1.png', 'space/pickup_star.png'],
  ['space-shooter-remastered/PNG/Enemies/enemyRed1.png', 'space/enemy_red.png'],
  ['space-shooter-remastered/PNG/Enemies/enemyBlue1.png', 'space/enemy_blue.png'],
  ['space-shooter-remastered/PNG/Enemies/enemyGreen1.png', 'space/enemy_green.png'],
  ['space-shooter-remastered/PNG/Power-ups/pill_red.png', 'space/pill_red.png'],
  ['space-shooter-remastered/PNG/Power-ups/pill_yellow.png', 'space/pill_yellow.png'],

  // --- Effects (Kenney Particle Pack).
  ['particle-pack/PNG (Transparent)/circle_01.png', 'fx/circle.png'],
  ['particle-pack/PNG (Transparent)/magic_01.png', 'fx/magic.png'],
  ['particle-pack/PNG (Transparent)/flame_01.png', 'fx/flame.png'],
  ['particle-pack/PNG (Transparent)/twirl_01.png', 'fx/twirl.png'],
  ['particle-pack/PNG (Transparent)/trace_01.png', 'fx/trace.png'],
  ['particle-pack/PNG (Transparent)/muzzle_01.png', 'fx/muzzle.png'],
  ['particle-pack/PNG (Transparent)/dirt_01.png', 'fx/dust.png'],

  // --- Physics props (Kenney Physics Assets) used as arena scenery.
  ...[
    'bush',
    'cactus',
    'coinBronze',
    'coinDiamond',
    'coinGold',
    'coinSilver',
    'grass',
    'rock',
    'snow',
    'starBronze',
    'starDiamond',
    'starGold',
    'starSilver',
  ].map((n) => [`physics-assets/PNG/Other/${n}.png`, `props/${n.toLowerCase()}.png`]),
  ['physics-assets/PNG/Aliens/alienGreen_round.png', 'props/alien.png'],
  ['physics-assets/PNG/Stone elements/elementStone016.png', 'props/stone.png'],
  ['physics-assets/PNG/Wood elements/elementWood012.png', 'props/wood.png'],

  // --- Touch prompt (input-prompts).
  ['input-prompts/Touch/Default/touch_finger_one.png', 'ui/finger.png'],
];

let copied = 0;
const missing = [];
for (const [from, to] of plan) {
  const src = join(SRC, from);
  const dst = join(OUT, to);
  try {
    await access(src);
    await mkdir(dirname(dst), { recursive: true });
    await cp(src, dst);
    copied++;
  } catch (err) {
    missing.push(`${from} <- ${err.code || err.message}`);
  }
}
console.log(`copied ${copied}/${plan.length}`);
if (missing.length) console.log('missing:\n' + missing.join('\n'));
