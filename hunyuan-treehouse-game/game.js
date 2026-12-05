import * as THREE from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from './vendor/utils/SkeletonUtils.js';
import { environmentForLevel } from './environments.js';

const $ = id => document.getElementById(id);
const GAME_BASE = new URL('./', import.meta.url);
const gameAsset = path => new URL(path, GAME_BASE).href;
const gameParams = new URLSearchParams(location.search);
const embeddedMode = gameParams.get('embedded') === '1';
const curriculumLevelId = gameParams.get('curriculumLevel');

function notifyParent(type, details = {}) {
  if (!embeddedMode || window.parent === window) return;
  window.parent.postMessage({ channel: 'nookplay-3d', type, ...details, levelId: curriculumLevelId || details.levelId }, location.origin);
}

const canvas   = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping      = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x6fd0d2);
scene.fog        = new THREE.Fog(0x6fd0d2, 48, 130);
const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.1, 400);
camera.position.set(14, 13, 20);

const hemi = new THREE.HemisphereLight(0xe4fbff, 0x9a7b52, 2.2); scene.add(hemi);
const sun  = new THREE.DirectionalLight(0xfff2d6, 1.9); sun.position.set(-14,26,14);  scene.add(sun);
const fill = new THREE.DirectionalLight(0xa9ebff, 0.6); fill.position.set(12,8,-14);  scene.add(fill);

const world = new THREE.Group();
scene.add(world);
const clock = new THREE.Clock();

/* ---- Assets ---- */
const ASSETS = {
  bigTree:'broad-canopy-shade-tree-e7c4a2', figTree:'sycamore-fig-tree-f57765',
  blossomTree:'cherry-blossom-tree-3f7ab7', clubhouse:'clubhouse-8570d2',
  schoolhouse:'one-room-schoolhouse-107ec9', townSchool:'toy-town-school-fa7bb1',
  gableHouse:'modern-gable-house-ea0247', towerHouse:'timber-tower-house-494243',
  ladder:'rustic-wooden-ladder-a40b5f', ropeLadder:'rope-ladder-baf4ac',
  ropeBridge:'rope-bridge-span-159f8c', woodBridge:'wooden-bridge-9d2308',
  slide:'playground-slide-8b764c', camper:'camper-trailer-b2f706',
  van:'pop-top-camper-van-62a322', lantern:'paper-lantern-3387e9',
  crate:'wooden-crate-e46521', barrel:'barrel-8d63c4',
  table:'pupil-table-1eebd1', sign:'trail-signpost-bd29a7',
  bush:'bush-8bb596', roundBush:'round-bush-cd2ac0',
  flowers:'flower-bed-708e73', fern:'fern-clump-90ff4b',
  vine:'hanging-vine-run-4184f3', deck:'timber-deck-tile-39324d',
  water:'standing-water-pool-daafcb', grass:'grass-terrain-blob-c4f709',
  campfire:'campfire-4390aa', book:'exercise-book-stack-266d9d',
  board:'teaching-board-7ba611', roundabout:'playground-roundabout-e4d43b',
};
const loaded = {};
const loader  = new GLTFLoader();
let characterGltf = null, mixer = null, currentAction = null;
const actions = {};

async function loadAssets() {
  const keys  = Object.keys(ASSETS);
  const total = keys.length + 1;
  let done = 0;
  await Promise.all([
    ...keys.map(async k => {
      try { loaded[k] = (await loader.loadAsync(gameAsset('models/' + ASSETS[k] + '.glb'))).scene; } catch(e) {}
      $('loading-text').textContent = 'Loading... ' + (++done) + '/' + total;
    }),
    (async () => {
      try { characterGltf = await loader.loadAsync(gameAsset('public/Character_Rigged_PBR.glb')); loaded.character = characterGltf.scene; } catch(e) {}
      $('loading-text').textContent = 'Loading... ' + (++done) + '/' + total;
    })(),
  ]);
}

function place(key, x, y, z, opts) {
  const src = loaded[key]; if (!src) return null;
  opts = opts || {};
  const g = cloneSkeleton(src);
  g.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(g);
  const sz = bb.getSize(new THREE.Vector3());
  let s = 1;
  if (opts.h) s = opts.h / Math.max(sz.y, 0.001);
  else if (opts.w) s = opts.w / Math.max(sz.x, sz.z, 0.001);
  g.scale.multiplyScalar(s); g.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(g);
  g.position.set(-(b2.min.x+b2.max.x)/2, -b2.min.y, -(b2.min.z+b2.max.z)/2);
  const h = new THREE.Group();
  h.position.set(x, y, z);
  if (opts.ry) h.rotation.y = opts.ry;
  if (opts.rz) h.rotation.z = opts.rz;
  h.add(g);
  (opts.parent || world).add(h);
  return h;
}

function ring(plats) {
  for (let i = 0; i < plats.length; i++) {
    const p = plats[i];
    const n  = p.y === 0 ? 24 : Math.max(6, Math.round(2*Math.PI*p.r/2.4));
    const tw = p.y === 0 ? 3.2 : 2.3;
    for (let j = 0; j < n; j++) {
      const a = (j/n)*Math.PI*2;
      const rr = p.y === 0 ? p.r*0.93 : p.r-0.6;
      place('deck', p.x+Math.cos(a)*rr, p.y-0.22, p.z+Math.sin(a)*rr, {w:tw, ry:-a});
    }
  }
}

let activeEnvironmentPalette = null;

function water(col) {
  place('grass', 0, -1.9, 0, {w:38});
  const pool = place('water', 0, -3.1, 0, {w:160});
  if (pool) pool.traverse(o => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    if (o.material.color) o.material.color.setHex(activeEnvironmentPalette?.water ?? col);
    if (o.material.emissive) o.material.emissive.setHex(0x081a1a);
  });
}

/* ================================================================
   14 HAND-AUTHORED WORLDS
   Each lesson rotates through a curated layout for its age band.
   ================================================================ */

const WORLDS = {

  /* ---- TK A: Pulau balon + pohon raksasa, banyak bunga ---- */
  'TK A': {
    sky: 0xffcce0, water: 0xf9a8d4,
    platforms: [
      {x:0,  y:0,  z:0,  r:12},
      {x:0,  y:3,  z:0,  r:4.5},
      {x:5,  y:4,  z:3,  r:3},
      {x:-4, y:4,  z:3,  r:3},
    ],
    spots: [
      {x:0,  y:3.8,z:0,  label:'Meja Bermain',  color:0xff6b81},
      {x:5,  y:4.8,z:3,  label:'Karavan Pink',  color:0xfeca57},
      {x:-4, y:4.8,z:3,  label:'Pohon Merah',   color:0xff9ff3},
      {x:3,  y:0.5,z:-4, label:'Taman Bunga',   color:0xa29bfe},
    ],
    build(pl) {
      water(0xf9a8d4);
      ring(pl);
      place('blossomTree',  0,  -0.3, -2,  {h:11});
      place('blossomTree', -9,   0,   -5,  {h:7});
      place('blossomTree',  9,   0,    7,  {h:6});
      place('blossomTree', -6,   0,    8,  {h:5});
      place('roundabout', -3,   0,    6,  {h:1.0});
      place('slide',        3,   0,    7,  {h:2.5, ry:0.8});
      place('camper',       5,   4,    3,  {h:2.2, ry:-0.6});
      place('table',        0,   3,    2,  {h:0.65});
      place('book',         0,   3.65, 2,  {h:0.22});
      place('sign',         2,   0,    5,  {h:1.6});
      place('ladder',      -2.5, 0,    1,  {h:5,   rz:-0.12});
      place('woodBridge',   4,   0,    4,  {w:4.5, ry:-0.3});
      for (let i=0;i<6;i++) { place('flowers', -6+i*2, 0, -5+i%3, {h:0.5}); }
      for (let i=0;i<6;i++) { place('roundBush', -7+i*2.5, 0, 6, {h:0.7}); }
      for (let i=0;i<8;i++) { const a=i*0.78,r=5; place('lantern', Math.cos(a)*r, 3.5+Math.sin(i)*0.3, Math.sin(a)*r, {h:0.5}); }
      place('campfire', 7, 0, 5, {h:0.5});
    },
  },

  /* ---- TK B: Hutan jamur ajaib, platform bulat kecil-kecil ---- */
  'TK B': {
    sky: 0xd4f1c7, water: 0x6bcb77,
    platforms: [
      {x:0,  y:0,  z:0,  r:11},
      {x:-3, y:2.5,z:1,  r:4},
      {x:4,  y:2.5,z:-2, r:3.5},
      {x:0,  y:5,  z:0,  r:3},
      {x:-5, y:1.5,z:-4, r:2.5},
    ],
    spots: [
      {x:-3, y:3.3,z:1,  label:'Gubuk Hutan',  color:0x26de81},
      {x:4,  y:3.3,z:-2, label:'Meja Belajar', color:0xfeca57},
      {x:0,  y:5.8,z:0,  label:'Puncak Pohon', color:0x48dbfb},
      {x:-5, y:2.3,z:-4, label:'Api Dongeng',  color:0xfd9644},
    ],
    build(pl) {
      water(0x6bcb77);
      ring(pl);
      place('bigTree',      0,  -0.3, -1,  {h:10});
      place('bigTree',     -9,   0,    5,  {h:8});
      place('figTree',      9,   0,   -5,  {h:7});
      place('figTree',    -11,   0,   -3,  {h:6});
      place('clubhouse',   -3,   2.5,  1,  {h:2.0, ry:0.4});
      place('table',        4,   2.5, -2,  {h:0.65});
      place('book',         4,   3.15,-2,  {h:0.22});
      place('campfire',    -5,   1.5, -4,  {h:0.55});
      place('sign',         2,   0,    5,  {h:1.8});
      place('crate',       -2,   0,    4,  {h:0.7});
      place('crate',       -1.3, 0,    4.5,{h:0.55});
      place('ropeLadder',  -1,   2.5,  0,  {h:2.5});
      place('ladder',       3,   0,   -3,  {h:2.8, rz:-0.1});
      place('woodBridge',   1,   0,    4,  {w:4, ry:0.4});
      for (let i=0;i<8;i++) { place(i%2?'fern':'roundBush', -5+i*1.5, 0, 7, {h:0.7}); }
      for (let i=0;i<5;i++) { place('flowers', i*2-4, 0, -6-i%2, {h:0.5}); }
      for (let i=0;i<6;i++) { const a=(i/6)*Math.PI*2,r=5.5; place('lantern', Math.cos(a)*r, 5+Math.sin(i)*0.4, Math.sin(a)*r-0.5, {h:0.5}); }
    },
  },

  /* ---- SD 1: Treehouse pertama, satu pohon tinggi di tengah ---- */
  'SD 1': {
    sky: 0xa8edea, water: 0x40c9b0,
    platforms: [
      {x:0,  y:0,   z:0,  r:14},
      {x:0,  y:4,   z:0,  r:5},
      {x:-5, y:6,   z:-2, r:3},
      {x:5,  y:6,   z:2,  r:3},
      {x:0,  y:9,   z:0,  r:3.5},
      {x:7,  y:2,   z:4,  r:3},
    ],
    spots: [
      {x:-5, y:6.8, z:-2, label:'Rumah Pohon', color:0x2ecc71},
      {x:5,  y:6.8, z:2,  label:'Sekolah',     color:0x3498db},
      {x:0,  y:9.8, z:0,  label:'Puncak',      color:0xe74c3c},
      {x:7,  y:2.8, z:4,  label:'Caravan',     color:0xf39c12},
      {x:-3, y:0.5, z:5,  label:'Petunjuk',    color:0x9b59b6},
    ],
    build(pl) {
      water(0x40c9b0);
      ring(pl);
      place('bigTree',     0,  -0.4, -2, {h:13});
      place('figTree',   -10,   0,   -6, {h:9});
      place('blossomTree', 11,  0,   -8, {h:6});
      place('clubhouse',  -5,   6,   -2, {h:2.0, ry:0.3});
      place('schoolhouse', 5,   6,    2, {h:3.0, ry:-0.3});
      place('gableHouse',  0,   9,    0, {h:2.5, ry:0.1});
      place('camper',      7,   2,    4, {h:2.5, ry:-0.5});
      place('sign',       -3,   0,    5, {h:1.8});
      place('ladder',     -2,   0,    1, {h:6,   rz:-0.12});
      place('ladder',      2,   4,   -1, {h:3,   rz:0.15});
      place('ropeLadder', -1,   6,   -1, {h:3});
      place('ropeBridge', -2.5, 4.5,  0, {w:5.5, ry:0.1});
      place('woodBridge',  5,   0,    5, {w:4.5, ry:-0.4});
      place('table',       0,   4,    2, {h:0.7});
      place('book',        0,   4.7,  2, {h:0.25});
      place('campfire',    8,   0,    5, {h:0.6});
      place('barrel',      8,   2,    5, {h:0.75});
      for (let i=0;i<5;i++) { place(i%2?'bush':'roundBush', -6+i*2.5, 0, 6+i%2, {h:0.7}); }
      for (let i=0;i<4;i++) { place('flowers', i*3-4, 0, -6, {h:0.5}); }
      for (let i=0;i<10;i++) { const a=(i/10)*Math.PI*2,r=6; place('lantern', Math.cos(a)*r, 9.5+Math.sin(i)*0.3, Math.sin(a)*r, {h:0.5}); }
    },
  },

  /* ---- SD 2: Pulau dengan sungai melingkar, banyak jembatan ---- */
  'SD 2': {
    sky: 0xfff3b0, water: 0xf4d03f,
    platforms: [
      {x:0,   y:0,  z:0,  r:13},
      {x:-4,  y:3,  z:0,  r:4},
      {x:4,   y:3,  z:0,  r:4},
      {x:0,   y:6,  z:-2, r:3.5},
      {x:-6,  y:1,  z:-5, r:3},
      {x:6,   y:1,  z:-5, r:3},
    ],
    spots: [
      {x:-4, y:3.8, z:0,  label:'Gubuk Kiri',  color:0xf6b93b},
      {x:4,  y:3.8, z:0,  label:'Gubuk Kanan', color:0xe74c3c},
      {x:0,  y:6.8, z:-2, label:'Menara Tengah',color:0x2980b9},
      {x:-6, y:1.8, z:-5, label:'Dermaga Kiri',color:0x27ae60},
      {x:6,  y:1.8, z:-5, label:'Dermaga Kanan',color:0x8e44ad},
    ],
    build(pl) {
      water(0xf4d03f);
      ring(pl);
      place('figTree',     0,  -0.3, -2, {h:11});
      place('blossomTree',-10,   0,   4, {h:8});
      place('blossomTree', 10,   0,   6, {h:7});
      place('bigTree',    -11,   0,  -4, {h:7});
      place('clubhouse',  -4,   3,    0, {h:2.0, ry:0.5});
      place('gableHouse',  4,   3,    0, {h:2.5, ry:-0.5});
      place('towerHouse',  0,   6,   -2, {h:3.5, ry:0.2});
      place('van',        -6,   1,   -5, {h:2.3, ry:1.2});
      place('camper',      6,   1,   -5, {h:2.3, ry:-1.2});
      place('ropeBridge',  0,   3,    0, {w:7.5, ry:0});
      place('ropeBridge', -3,   0.5, -2.5,{w:4.5,ry:0.7});
      place('ropeBridge',  3,   0.5, -2.5,{w:4.5,ry:-0.7});
      place('woodBridge',  0,   0,   -6, {w:5, ry:0});
      place('ladder',     -2,   0,    1, {h:3.2, rz:-0.1});
      place('ladder',      2,   0,    1, {h:3.2, rz:0.1});
      place('board',       0,   6,   -4, {h:1.5, ry:0.1});
      place('table',      -4,   3,    1.5,{h:0.7});
      place('book',       -4,   3.7,  1.5,{h:0.25});
      place('campfire',    7,   0,    5, {h:0.6});
      place('sign',       -3,   0,    6, {h:1.9});
      for (let i=0;i<6;i++) { place(i%2?'flowers':'fern', i*2-5, 0, 6+i%3, {h:0.6}); }
      for (let i=0;i<8;i++) { const a=(i/8)*Math.PI*2,r=6; place('lantern', Math.cos(a)*r, 6.5+Math.sin(i)*0.3, Math.sin(a)*r-1, {h:0.52}); }
    },
  },

  /* ---- SD 3: Desa nelayan, platform rendah, air biru luas ---- */
  'SD 3': {
    sky: 0xc7ecee, water: 0x1e90ff,
    platforms: [
      {x:0,   y:0,  z:0,  r:12},
      {x:7,   y:0,  z:5,  r:5},
      {x:-7,  y:0,  z:5,  r:5},
      {x:0,   y:0,  z:-7, r:4},
      {x:0,   y:3,  z:0,  r:3.5},
      {x:0,   y:6,  z:0,  r:3},
    ],
    spots: [
      {x:7,  y:0.8, z:5,  label:'Dermaga Timur', color:0x48dbfb},
      {x:-7, y:0.8, z:5,  label:'Dermaga Barat', color:0x0652dd},
      {x:0,  y:0.8, z:-7, label:'Pelabuhan',     color:0xf9ca24},
      {x:0,  y:3.8, z:0,  label:'Rumah Tengah',  color:0xff4757},
      {x:0,  y:6.8, z:0,  label:'Mercusuar',     color:0x2ed573},
    ],
    build(pl) {
      water(0x1e90ff);
      ring(pl);
      place('bigTree',   0,  -0.3, -1, {h:9});
      place('figTree',  -9,   0,    1, {h:7});
      place('figTree',   9,   0,    1, {h:7});
      place('blossomTree',0,  0,  -10, {h:6});
      place('towerHouse', 0,  3,    0, {h:3.5, ry:0.2});
      place('gableHouse', 0,  6,    0, {h:2.5, ry:-0.1});
      place('camper',     7,  0,    5, {h:2.5, ry:1.0});
      place('van',       -7,  0,    5, {h:2.3, ry:-1.0});
      place('woodBridge', 3.5,0,    2.5,{w:5, ry:-0.5});
      place('woodBridge',-3.5,0,    2.5,{w:5, ry:0.5});
      place('woodBridge', 0,  0,   -3.5,{w:4.5,ry:0});
      place('ropeBridge', 0,  0,    1,  {w:5,  ry:1.57});
      place('ladder',     0,  0,    0.5,{h:3.2,rz:-0.1});
      place('ropeLadder', 0,  3,    0,  {h:3});
      place('sign',       4,  0,   -3,  {h:2});
      place('campfire',   8,  0,    6,  {h:0.6});
      place('barrel',     8,  0,    7,  {h:0.75});
      place('barrel',    -8,  0,    7,  {h:0.75});
      place('crate',     -8,  0,    5.5,{h:0.7});
      place('board',      0,  3,   -2,  {h:1.5, ry:0.1});
      for (let i=0;i<6;i++) { place('roundBush', -5+i*2, 0, -7, {h:0.75}); }
      for (let i=0;i<6;i++) { place('flowers', i*2-5, 0, 7+i%2, {h:0.5}); }
      for (let i=0;i<8;i++) { const a=(i/8)*Math.PI*2,r=5.5; place('lantern', Math.cos(a)*r, 6.5+Math.sin(i)*0.4, Math.sin(a)*r, {h:0.5}); }
    },
  },

  /* ---- SD 4: Kampung di bukit, platform bertingkat asimetris ---- */
  'SD 4': {
    sky: 0xffecd2, water: 0xe08d79,
    platforms: [
      {x:0,   y:0,  z:0,  r:14},
      {x:-4,  y:3,  z:2,  r:5},
      {x:5,   y:5,  z:-2, r:4},
      {x:-5,  y:7,  z:-3, r:3.5},
      {x:3,   y:9,  z:1,  r:3},
      {x:8,   y:1,  z:5,  r:3.5},
      {x:-8,  y:1,  z:-5, r:3},
    ],
    spots: [
      {x:-4, y:3.8, z:2,  label:'Pos Bukit',    color:0xfd9644},
      {x:5,  y:5.8, z:-2, label:'Gardu Pandang', color:0xf7b731},
      {x:-5, y:7.8, z:-3, label:'Puncak Kiri',  color:0x26de81},
      {x:3,  y:9.8, z:1,  label:'Puncak Kanan', color:0xfc5c65},
      {x:8,  y:1.8, z:5,  label:'Kandang Hewan',color:0x45aaf2},
    ],
    build(pl) {
      water(0xe08d79);
      ring(pl);
      place('bigTree',     0,  -0.4, -2, {h:12});
      place('bigTree',    -9,   0,    5, {h:8});
      place('figTree',     9,   0,   -5, {h:7});
      place('blossomTree',-11,  0,   -4, {h:6});
      place('blossomTree', 10,  0,    7, {h:5});
      place('gableHouse', -4,   3,    2, {h:3.0, ry:0.5});
      place('towerHouse',  5,   5,   -2, {h:3.5, ry:-0.4});
      place('schoolhouse',-5,   7,   -3, {h:3.0, ry:0.3});
      place('townSchool',  3,   9,    1, {h:2.5, ry:-0.2});
      place('camper',      8,   1,    5, {h:2.5, ry:-0.8});
      place('van',        -8,   1,   -5, {h:2.3, ry:1.5});
      place('ropeBridge', -1.5, 4,    1, {w:5.5, ry:0.5});
      place('ropeBridge',  1,   6,   -1, {w:6,   ry:-0.3});
      place('woodBridge',  5,   0,    4, {w:5,   ry:-0.5});
      place('woodBridge', -6,   0,   -3, {w:4.5, ry:0.8});
      place('ladder',     -2,   0,    1, {h:3.3, rz:-0.12});
      place('ladder',      3,   3,   -1, {h:4,   rz:0.2});
      place('ropeLadder', -2.5, 7,   -2, {h:3.2});
      place('board',      -4.5, 7,   -4.5,{h:1.5, ry:0.3});
      place('table',       4,   3,    3, {h:0.7});
      place('book',        4,   3.7,  3, {h:0.25});
      place('campfire',    7,   0,    6, {h:0.6});
      place('campfire',   -7,   0,   -6, {h:0.6});
      for (let i=0;i<6;i++) { place(i%3===0?'fern':i%3===1?'bush':'roundBush', -6+i*2.5, 0, 6+i%3, {h:0.8}); }
      for (let i=0;i<10;i++) { const a=i*0.63,r=6; place('vine', Math.cos(a)*r, 8.9, Math.sin(a)*r-1, {h:1.4, ry:a}); }
    },
  },

  /* ---- SD 5: Pulau terapung, platform melingkar rapi ---- */
  'SD 5': {
    sky: 0xe8daff, water: 0x9b59b6,
    platforms: [
      {x:0,  y:0,  z:0,  r:13},
      {x:0,  y:3.5,z:0,  r:5.5},
      {x:-6, y:5.5,z:0,  r:3},
      {x:6,  y:5.5,z:0,  r:3},
      {x:0,  y:8,  z:-2, r:3.5},
      {x:0,  y:11, z:-1, r:2.5},
    ],
    spots: [
      {x:-6, y:6.3,z:0,  label:'Tower Ungu',   color:0xa29bfe},
      {x:6,  y:6.3,z:0,  label:'Tower Biru',   color:0x74b9ff},
      {x:0,  y:8.8,z:-2, label:'Taman Atas',   color:0x55efc4},
      {x:0,  y:11.8,z:-1,label:'Langit Ungu',  color:0xfd79a8},
      {x:4,  y:0.5, z:-4,label:'Gerbang',      color:0xffeaa7},
    ],
    build(pl) {
      water(0x9b59b6);
      ring(pl);
      place('blossomTree',  0,  -0.3,  -2, {h:12});
      place('blossomTree', -9,   0,     5, {h:7});
      place('blossomTree',  9,   0,    -6, {h:6});
      place('figTree',    -11,   0,    -4, {h:8});
      place('towerHouse',  -6,   5.5,   0, {h:3.5, ry:0.4});
      place('towerHouse',   6,   5.5,   0, {h:3.5, ry:-0.4});
      place('gableHouse',   0,   8,    -2, {h:2.8, ry:0.1});
      place('townSchool',   0,   11,   -1, {h:2.3, ry:-0.1});
      place('ropeBridge',  -3,   5.5,   0, {w:7, ry:0});
      place('ropeBridge',   3,   5.5,   0, {w:7, ry:Math.PI});
      place('ropeBridge',   0,   8,     0, {w:5, ry:1.57});
      place('ladder',      -4,   0,    -1, {h:5.7, rz:-0.14});
      place('ladder',       4,   0,     1, {h:5.7, rz:0.14});
      place('ropeLadder',  -1,   8,    -1, {h:3.2});
      place('board',        0,   8,    -4.5,{h:1.6, ry:0.1});
      place('table',        0,   3.5,   2, {h:0.72});
      place('book',         0,   4.22,  2, {h:0.25});
      place('sign',         4,   0,    -4, {h:2});
      place('roundabout',  -3.5, 0,     5, {h:0.9});
      place('campfire',     8,   0,     5, {h:0.6});
      for (let i=0;i<12;i++) { const a=(i/12)*Math.PI*2,r=6; place('vine', Math.cos(a)*r, 10.8, Math.sin(a)*r-1, {h:1.4, ry:a}); }
      for (let i=0;i<12;i++) { const a=(i/12)*Math.PI*2,r=5.5; place('lantern', Math.cos(a)*r, 11.5+Math.sin(i)*0.4, Math.sin(a)*r-1, {h:0.52}); }
    },
  },

  /* ---- SD 6: Kota pohon, banyak rumah, penuh warna ---- */
  'SD 6': {
    sky: 0xffeaa7, water: 0xf9ca24,
    platforms: [
      {x:0,  y:0,  z:0,  r:14},
      {x:-5, y:3,  z:2,  r:4},
      {x:5,  y:3,  z:-2, r:4},
      {x:0,  y:6,  z:0,  r:5},
      {x:-7, y:7,  z:-1, r:3},
      {x:7,  y:7,  z:1,  r:3},
      {x:0,  y:11, z:0,  r:3.5},
    ],
    spots: [
      {x:-5, y:3.8, z:2,  label:'Rumah Kuning', color:0xf6e58d},
      {x:5,  y:3.8, z:-2, label:'Rumah Merah',  color:0xff7675},
      {x:-7, y:7.8, z:-1, label:'Rumah Hijau',  color:0x55efc4},
      {x:7,  y:7.8, z:1,  label:'Rumah Biru',   color:0x74b9ff},
      {x:0,  y:11.8,z:0,  label:'Istana Pohon', color:0xfdcb6e},
    ],
    build(pl) {
      water(0xf9ca24);
      ring(pl);
      place('bigTree',     0,  -0.4,  -2, {h:14});
      place('figTree',   -10,   0,    -5, {h:9});
      place('figTree',    10,   0,     6, {h:8});
      place('blossomTree',-12,  0,     3, {h:6});
      place('gableHouse', -5,   3,     2, {h:2.8, ry:0.4});
      place('gableHouse',  5,   3,    -2, {h:2.8, ry:-0.3});
      place('townSchool', -7,   7,    -1, {h:3.0, ry:0.5});
      place('schoolhouse', 7,   7,     1, {h:3.0, ry:-0.4});
      place('towerHouse',  0,   11,    0, {h:3.5, ry:0.1});
      place('clubhouse',   0,   6,     3, {h:2.0, ry:0.2});
      place('van',         9,   0,    -2, {h:2.3, ry:0.4});
      place('ropeBridge', -2.5, 3,     1, {w:5, ry:0.1});
      place('ropeBridge',  2.5, 3,    -1, {w:5, ry:-0.1});
      place('ropeBridge', -3.5, 6.5,  -0.5,{w:6.5, ry:0.4});
      place('ropeBridge',  3.5, 6.5,   0.5,{w:6.5, ry:-0.4});
      place('woodBridge',  5,   0,     5, {w:5, ry:-0.4});
      place('woodBridge', -6,   0,    -4, {w:4.5, ry:0.8});
      place('ladder',     -3,   0,     1, {h:3.2, rz:-0.1});
      place('ladder',      3,   0,    -1, {h:3.2, rz:0.1});
      place('ropeLadder',  0,   6,     1, {h:5.2});
      place('board',      -6.5, 7,    -3, {h:1.5, ry:0.5});
      place('board',       6.5, 7,    -1, {h:1.5, ry:-0.4});
      place('table',       0,   6,     1, {h:0.72});
      place('book',        0,   6.72,  1, {h:0.25});
      place('campfire',    8,   0,     5, {h:0.6});
      place('sign',       -2,   0,     6, {h:1.9});
      for (let i=0;i<8;i++) { place(i%2?'bush':'flowers', -6+i*1.8, 0, 6+i%3, {h:0.6}); }
      for (let i=0;i<12;i++) { const a=(i/12)*Math.PI*2,r=5.8; place('vine', Math.cos(a)*r, 10.8, Math.sin(a)*r-1, {h:1.4, ry:a}); }
      for (let i=0;i<14;i++) { const a=(i/14)*Math.PI*2,r=6.5; place('lantern', Math.cos(a)*r, 11.5+Math.sin(i)*0.4, Math.sin(a)*r-1, {h:0.55}); }
    },
  },

  /* ---- SMP 7: Distrik industri, platform kotak, banyak barrel/crate ---- */
  'SMP 7': {
    sky: 0xdfe6e9, water: 0x636e72,
    platforms: [
      {x:0,   y:0,  z:0,  r:14},
      {x:0,   y:4,  z:0,  r:6},
      {x:-7,  y:6,  z:0,  r:3.5},
      {x:7,   y:6,  z:0,  r:3.5},
      {x:0,   y:9,  z:-2, r:4},
      {x:9,   y:2,  z:5,  r:3},
      {x:-9,  y:2,  z:-5, r:3},
    ],
    spots: [
      {x:-7, y:6.8, z:0,  label:'Lab Kiri',    color:0x74b9ff},
      {x:7,  y:6.8, z:0,  label:'Lab Kanan',   color:0xa29bfe},
      {x:0,  y:9.8, z:-2, label:'Pusat Riset', color:0x55efc4},
      {x:9,  y:2.8, z:5,  label:'Gudang Timur',color:0xfdcb6e},
      {x:-9, y:2.8, z:-5, label:'Gudang Barat',color:0xe17055},
    ],
    build(pl) {
      water(0x636e72);
      ring(pl);
      place('bigTree',     0,  -0.3,  -2, {h:14});
      place('figTree',   -11,   0,    -4, {h:10});
      place('figTree',    11,   0,     5, {h:8});
      place('townSchool', -7,   6,     0, {h:3.2, ry:0.5});
      place('schoolhouse', 7,   6,     0, {h:3.5, ry:-0.4});
      place('gableHouse',  0,   9,    -2, {h:3.0, ry:0.1});
      place('clubhouse',   9,   2,     5, {h:2.2, ry:-0.7});
      place('clubhouse',  -9,   2,    -5, {h:2.2, ry:1.3});
      place('van',         11,  0,    -1, {h:2.5, ry:0.3});
      place('ropeBridge', -3.5, 4.8,   0, {w:7, ry:0});
      place('ropeBridge',  3.5, 4.8,   0, {w:7, ry:Math.PI});
      place('woodBridge',  5,   0,     5, {w:5, ry:-0.4});
      place('woodBridge', -7,   0,    -3, {w:4.5, ry:0.8});
      place('ladder',     -5,   4,    -1, {h:2.2, rz:-0.1});
      place('ladder',      5,   4,     1, {h:2.2, rz:0.1});
      place('ropeLadder', -2,   9,    -1, {h:4});
      place('board',      -0.5, 9,    -4, {h:1.6, ry:0.1});
      place('board',      -6.5, 6,    -2, {h:1.4, ry:0.5});
      place('table',       1,   4,     2, {h:0.72});
      place('table',      -1,   4,     2, {h:0.72});
      place('book',        1,   4.72,  2, {h:0.25});
      place('campfire',    8,   0,     6, {h:0.6});
      for (let i=0;i<5;i++) { place('barrel', 9+i*0.5, 2, 5.5+i*0.4, {h:0.8}); }
      for (let i=0;i<5;i++) { place('crate', -9-i*0.4, 2, -4.5+i*0.3, {h:0.7}); }
      for (let i=0;i<6;i++) { place(i%2?'roundBush':'fern', -5+i*2, 0, 6+i%2, {h:0.75}); }
      for (let i=0;i<8;i++) { const a=i*0.785,r=5.8; place('vine', Math.cos(a)*r, 8.8, Math.sin(a)*r-1, {h:1.5, ry:a}); }
      for (let i=0;i<16;i++) { const a=(i/16)*Math.PI*2,r=6.5; place('lantern', Math.cos(a)*r, 9.3+Math.sin(i)*0.3, Math.sin(a)*r-1, {h:0.6}); }
    },
  },

  /* ---- SMP 8: Kota air, platform tersebar di atas air ---- */
  'SMP 8': {
    sky: 0xc7ecee, water: 0x0984e3,
    platforms: [
      {x:0,   y:0,  z:0,  r:10},
      {x:9,   y:0,  z:0,  r:7},
      {x:-9,  y:0,  z:0,  r:7},
      {x:0,   y:0,  z:9,  r:6},
      {x:0,   y:4,  z:0,  r:4},
      {x:0,   y:8,  z:0,  r:3},
    ],
    spots: [
      {x:9,  y:0.8, z:0,  label:'Pulau Timur',  color:0x74b9ff},
      {x:-9, y:0.8, z:0,  label:'Pulau Barat',  color:0x0652dd},
      {x:0,  y:0.8, z:9,  label:'Pulau Utara',  color:0x00cec9},
      {x:0,  y:4.8, z:0,  label:'Pulau Tengah', color:0xfdcb6e},
      {x:0,  y:8.8, z:0,  label:'Puncak Air',   color:0xffeaa7},
    ],
    build(pl) {
      water(0x0984e3);
      ring(pl);
      place('figTree',     0,  -0.3,  -1, {h:10});
      place('bigTree',     9,   0,     2, {h:8});
      place('bigTree',    -9,   0,    -2, {h:8});
      place('blossomTree', 1,   0,     9, {h:7});
      place('townSchool',  9,   0,     0, {h:3.0, ry:1.0});
      place('schoolhouse',-9,   0,     0, {h:3.0, ry:-1.0});
      place('gableHouse',  0,   0,     9, {h:2.8, ry:0.1});
      place('towerHouse',  0,   4,     0, {h:3.5, ry:0.2});
      place('clubhouse',   0,   8,     0, {h:2.0, ry:-0.1});
      place('woodBridge',  4.5, 0,     0, {w:5.5, ry:0});
      place('woodBridge', -4.5, 0,     0, {w:5.5, ry:0});
      place('woodBridge',  0,   0,     4.5,{w:5, ry:1.57});
      place('ropeBridge',  4,   0.5,   4, {w:6, ry:0.8});
      place('ropeBridge', -4,   0.5,   4, {w:6, ry:-0.8});
      place('ladder',      0,   0,     0.5,{h:4.2, rz:-0.1});
      place('ropeLadder',  0,   4,     0,  {h:4});
      place('board',       0,   4,    -2.5,{h:1.5, ry:0.1});
      place('table',       9,   0,     1.5,{h:0.7});
      place('book',        9,   0.7,   1.5,{h:0.25});
      place('campfire',    0,   0,    10,  {h:0.6});
      place('sign',        3,   0,    -3,  {h:2});
      for (let i=0;i<4;i++) { place('barrel', 10+i*0.5, 0, 1+i*0.5, {h:0.8}); }
      for (let i=0;i<6;i++) { place(i%2?'flowers':'fern', i*2-5, 0, 10+i%2, {h:0.6}); }
      for (let i=0;i<8;i++) { const a=(i/8)*Math.PI*2,r=5.5; place('vine', Math.cos(a)*r, 7.8, Math.sin(a)*r, {h:1.5, ry:a}); }
      for (let i=0;i<10;i++) { const a=(i/10)*Math.PI*2,r=5; place('lantern', Math.cos(a)*r, 8.5+Math.sin(i)*0.3, Math.sin(a)*r, {h:0.52}); }
    },
  },

  /* ---- SMP 9: Kuil di pegunungan, platform tinggi berundak ---- */
  'SMP 9': {
    sky: 0xf8c8d4, water: 0xd63031,
    platforms: [
      {x:0,  y:0,  z:0,  r:13},
      {x:0,  y:3,  z:0,  r:6},
      {x:0,  y:6,  z:0,  r:5},
      {x:0,  y:9,  z:0,  r:4},
      {x:0,  y:12, z:0,  r:3},
      {x:8,  y:0,  z:4,  r:4},
    ],
    spots: [
      {x:0,  y:3.8, z:3,  label:'Gerbang Bawah', color:0xe84393},
      {x:0,  y:6.8, z:2,  label:'Pelataran',      color:0xff6b81},
      {x:0,  y:9.8, z:1,  label:'Aula Utama',     color:0xfeca57},
      {x:0,  y:12.8,z:0,  label:'Puncak Kuil',    color:0xffeaa7},
      {x:8,  y:0.8, z:4,  label:'Taman Batu',     color:0xa29bfe},
    ],
    build(pl) {
      water(0xd63031);
      ring(pl);
      place('blossomTree',  0,  -0.4,  -3, {h:14});
      place('blossomTree', -9,   0,    -4, {h:9});
      place('blossomTree',  9,   0,     4, {h:8});
      place('bigTree',    -11,   0,     4, {h:7});
      place('clubhouse',   0,   3,      3, {h:2.0, ry:0.1});
      place('gableHouse',  0,   6,      2, {h:2.5, ry:0.1});
      place('townSchool',  0,   9,      1, {h:3.0, ry:0.1});
      place('towerHouse',  0,  12,      0, {h:3.5, ry:0.1});
      place('camper',      8,   0,      4, {h:2.5, ry:-0.5});
      place('ladder',      1,   0,      0.5,{h:3.1, rz:-0.1});
      place('ladder',      1,   3,      0.5,{h:3.1, rz:-0.1});
      place('ladder',      1,   6,      0.5,{h:3.1, rz:-0.1});
      place('ladder',      1,   9,      0.5,{h:3.1, rz:-0.1});
      place('ropeBridge',  0,   3,      0,  {w:5, ry:1.57});
      place('ropeBridge',  0,   6,      0,  {w:5, ry:1.57});
      place('woodBridge',  5,   0,      3,  {w:5, ry:-0.5});
      place('board',       0,   9,     -3,  {h:1.6, ry:0.1});
      place('board',       0,   12,    -2,  {h:1.6, ry:0.1});
      place('table',       0,   3,      1.5,{h:0.72});
      place('book',        0,   3.72,   1.5,{h:0.25});
      place('sign',        3,   0,     -3,  {h:2.2});
      for (let i=0;i<16;i++) { const a=(i/16)*Math.PI*2,r=6; place('lantern', Math.cos(a)*r, 12.5+Math.sin(i)*0.3, Math.sin(a)*r, {h:0.6}); }
      for (let i=0;i<12;i++) { const a=i*0.52,r=5.8; place('vine', Math.cos(a)*r, 11.8, Math.sin(a)*r, {h:1.5, ry:a}); }
      for (let i=0;i<6;i++) { place('flowers', -4+i*1.5, 0, -5-i%2, {h:0.5}); }
      for (let i=0;i<4;i++) { place('roundBush', 7+i*0.6, 0, 3+i*0.5, {h:0.8}); }
    },
  },

  /* ---- SMA 10: Kampus modern, platform grid luas ---- */
  'SMA 10': {
    sky: 0xfceabb, water: 0xe17055,
    platforms: [
      {x:0,  y:0,  z:0,  r:15},
      {x:0,  y:5,  z:0,  r:7},
      {x:-8, y:7,  z:-1, r:3.5},
      {x:8,  y:7,  z:1,  r:3.5},
      {x:0,  y:11, z:-2, r:5},
      {x:0,  y:16, z:-1, r:3},
      {x:10, y:2,  z:5,  r:4},
    ],
    spots: [
      {x:-8, y:7.8, z:-1, label:'Gedung A',       color:0xffeaa7},
      {x:8,  y:7.8, z:1,  label:'Gedung B',       color:0x81ecec},
      {x:0,  y:11.8,z:-2, label:'Aula Utama',     color:0xb2bec3},
      {x:0,  y:16.8,z:-1, label:'Puncak Kampus',  color:0xfab1a0},
      {x:10, y:2.8, z:5,  label:'Pusat Olahraga', color:0xa29bfe},
    ],
    build(pl) {
      water(0xe17055);
      ring(pl);
      place('bigTree',     0,  -0.4,  -3, {h:16});
      place('figTree',   -12,   0,    -5, {h:11});
      place('figTree',    12,   0,     7, {h:9});
      place('blossomTree',-5,   0,    10, {h:7});
      place('townSchool', -8,   7,    -1, {h:4.0, ry:0.4});
      place('townSchool',  8,   7,     1, {h:3.8, ry:-0.3});
      place('gableHouse',  0,  11,    -2, {h:3.5, ry:0});
      place('towerHouse',  0,  16,    -1, {h:4.5, ry:-0.1});
      place('gableHouse', 10,   2,     5, {h:3.0, ry:-0.6});
      place('van',        12,   0,    -1, {h:2.5, ry:0.3});
      place('ropeBridge', -4,   5.8,   0, {w:8, ry:0.15});
      place('ropeBridge',  4,   5.8,   0, {w:8, ry:-0.1});
      place('ropeBridge',  0,   9,     1, {w:7, ry:1.2});
      place('woodBridge',  7,   0,     4, {w:5.5, ry:-0.4});
      place('woodBridge', -8,   0,    -4, {w:5.0, ry:0.9});
      place('ladder',     -6,   5,    -2, {h:2.2, rz:-0.1});
      place('ladder',      6,   5,     2, {h:2.2, rz:0.1});
      place('ropeLadder', -2,  11,    -1, {h:4.5});
      place('board',      -7.5, 7,    -3, {h:1.7, ry:0.4});
      place('board',       7.5, 7,    -1, {h:1.7, ry:-0.4});
      place('board',       0,  11,    -5, {h:1.8, ry:0});
      for (let i=0;i<3;i++) { place('table', -1+i, 5, 1.5+i*0.3, {h:0.72}); place('book', -1+i, 5.72, 1.5+i*0.3, {h:0.22}); }
      place('campfire',    9,   0,     5.5,{h:0.65});
      place('roundabout', -4,   0,    -5, {h:1.0});
      for (let i=0;i<8;i++) { place(i%3===0?'fern':i%3===1?'roundBush':'bush', -6+i*2, 0, 7+i%2, {h:0.9}); }
      for (let i=0;i<12;i++) { const a=i*0.52,r=6.4; place('vine', Math.cos(a)*r, 15.8, Math.sin(a)*r-1, {h:1.6, ry:a}); }
      for (let i=0;i<18;i++) { const a=(i/18)*Math.PI*2,r=7; place('lantern', Math.cos(a)*r, 16.5+Math.sin(i)*0.4, Math.sin(a)*r-1, {h:0.65}); }
    },
  },

  /* ---- SMA 11: Observatorium di puncak, langit malam ---- */
  'SMA 11': {
    sky: 0x2c3e50, water: 0x1a252f,
    platforms: [
      {x:0,  y:0,  z:0,  r:14},
      {x:0,  y:4,  z:0,  r:6},
      {x:-7, y:6,  z:2,  r:4},
      {x:7,  y:6,  z:-2, r:4},
      {x:0,  y:10, z:0,  r:5},
      {x:0,  y:15, z:0,  r:3},
    ],
    spots: [
      {x:-7, y:6.8, z:2,  label:'Teleskop Kiri',  color:0xffeaa7},
      {x:7,  y:6.8, z:-2, label:'Teleskop Kanan', color:0xdfe6e9},
      {x:0,  y:10.8,z:0,  label:'Dome Utama',     color:0x74b9ff},
      {x:0,  y:15.8,z:0,  label:'Puncak Malam',   color:0xa29bfe},
      {x:5,  y:0.5, z:-5, label:'Kebun Malam',    color:0x55efc4},
    ],
    build(pl) {
      water(0x1a252f);
      ring(pl);
      // Malam: pohon gelap
      place('figTree',     0,  -0.4,  -2, {h:14});
      place('figTree',   -11,   0,    -4, {h:10});
      place('figTree',    11,   0,     5, {h:8});
      place('bigTree',    -5,   0,    10, {h:7});
      place('towerHouse', -7,   6,     2, {h:4.0, ry:0.3});
      place('towerHouse',  7,   6,    -2, {h:3.8, ry:-0.3});
      place('townSchool',  0,  10,     0, {h:4.0, ry:0.1});
      place('gableHouse',  0,  15,     0, {h:3.0, ry:-0.1});
      place('ropeBridge', -3.5, 4.8,   1, {w:7, ry:0.1});
      place('ropeBridge',  3.5, 4.8,  -1, {w:7, ry:-0.1});
      place('ropeBridge',  0,   8,     0, {w:6, ry:1.2});
      place('woodBridge',  5,   0,    -4, {w:5, ry:-0.5});
      place('ladder',     -4,   0,     1, {h:6.2, rz:-0.12});
      place('ladder',      4,   0,    -1, {h:6.2, rz:0.12});
      place('ropeLadder',  0,  10,     0, {h:5.2});
      place('board',      -6.5, 6,     0, {h:1.6, ry:0.3});
      place('board',       0,  10,    -3, {h:1.7, ry:0.1});
      for (let i=0;i<3;i++) { place('table', -1+i, 4, 2+i*0.3, {h:0.72}); }
      place('campfire',    7,   0,     6, {h:0.6});
      place('sign',        3,   0,    -4, {h:2.2});
      // Banyak lantern = bintang buatan
      for (let i=0;i<20;i++) {
        const a=(i/20)*Math.PI*2, r=4+(i%4)*0.55;
        place('lantern', Math.cos(a)*r, 15+Math.sin(i)*1.5, Math.sin(a)*r, {h:0.4});
      }
      for (let i=0;i<10;i++) { const a=i*0.63,r=6; place('vine', Math.cos(a)*r, 14.8, Math.sin(a)*r, {h:1.5, ry:a}); }
      for (let i=0;i<6;i++) { place('roundBush', i*2-5, 0, -6+i%3, {h:0.8}); }
    },
  },

  /* ---- SMA 12: Kota futuristik, platform terpisah tinggi-tinggi ---- */
  'SMA 12': {
    sky: 0x0f0c29, water: 0x302b63,
    platforms: [
      {x:0,  y:0,  z:0,  r:12},
      {x:-8, y:4,  z:-4, r:5},
      {x:8,  y:4,  z:4,  r:5},
      {x:0,  y:8,  z:-5, r:4},
      {x:0,  y:8,  z:5,  r:4},
      {x:0,  y:14, z:0,  r:4},
      {x:-10,y:0,  z:5,  r:3},
      {x:10, y:0,  z:-5, r:3},
    ],
    spots: [
      {x:-8, y:4.8, z:-4, label:'Menara Alpha',  color:0x6c5ce7},
      {x:8,  y:4.8, z:4,  label:'Menara Beta',   color:0x00cec9},
      {x:0,  y:8.8, z:-5, label:'Node Utara',    color:0xfd79a8},
      {x:0,  y:8.8, z:5,  label:'Node Selatan',  color:0xfdcb6e},
      {x:0,  y:14.8,z:0,  label:'Core Pusat',    color:0x55efc4},
    ],
    build(pl) {
      water(0x302b63);
      ring(pl);
      place('bigTree',     0,  -0.3,  -1, {h:15});
      place('figTree',   -10,   0,    -3, {h:9});
      place('figTree',    10,   0,     3, {h:9});
      place('towerHouse', -8,   4,    -4, {h:4.5, ry:0.5});
      place('towerHouse',  8,   4,     4, {h:4.5, ry:-0.5});
      place('townSchool',  0,   8,    -5, {h:3.5, ry:0.2});
      place('townSchool',  0,   8,     5, {h:3.5, ry:-0.2});
      place('gableHouse',  0,  14,     0, {h:4.0, ry:0});
      place('clubhouse', -10,   0,     5, {h:2.5, ry:1.0});
      place('clubhouse',  10,   0,    -5, {h:2.5, ry:-1.0});
      // Long bridges crossing gaps
      place('ropeBridge', -4,   4,     0, {w:9, ry:0.3});
      place('ropeBridge',  4,   4,     0, {w:9, ry:-0.3});
      place('ropeBridge',  0,   8,     0, {w:9, ry:1.57});
      place('ropeBridge', -4,   8,    -1, {w:8, ry:0.4});
      place('ropeBridge',  4,   8,     1, {w:8, ry:-0.4});
      place('woodBridge', -5,   0,     3, {w:6, ry:0.5});
      place('woodBridge',  5,   0,    -3, {w:6, ry:-0.5});
      place('ladder',     -6,   0,    -2, {h:4.2, rz:-0.1});
      place('ladder',      6,   0,     2, {h:4.2, rz:0.1});
      place('ropeLadder',  0,   8,     0, {h:6.2});
      place('board',      -7.5, 4,    -6, {h:1.7, ry:0.5});
      place('board',       7.5, 4,     2, {h:1.7, ry:-0.5});
      place('board',       0,  14,    -2.5,{h:1.8, ry:0});
      for (let i=0;i<4;i++) { place('table', -1.5+i, 8, 7+i*0.3, {h:0.72}); }
      place('campfire',    0,   0,    -4, {h:0.6});
      place('sign',       -2,   0,    -4, {h:2.2});
      // Banyak lantern futuristik
      for (let i=0;i<22;i++) {
        const a=(i/22)*Math.PI*2, r=5+(i%5)*0.45;
        place('lantern', Math.cos(a)*r, 14+Math.sin(i)*2, Math.sin(a)*r, {h:0.5});
      }
      for (let i=0;i<14;i++) { const a=i*0.45,r=6.5; place('vine', Math.cos(a)*r, 13.8, Math.sin(a)*r, {h:1.6, ry:a}); }
      for (let i=0;i<4;i++) { place('roundBush', -3+i*2, 0, -4, {h:0.8}); }
    },
  },

};

/* ---- Active world state ---- */
let currentWorldKey  = '';
let currentPlatforms = [];
let currentSpots     = [];

function rebuildWorld(level) {
  const grade = level?.grade || 'SD 1';
  const environment = environmentForLevel(level || { grade });
  const tmpl = WORLDS[environment.worldKey] || WORLDS[grade] || WORLDS['SD 1'];
  const environmentKey = `${level?.id || grade}:${environment.worldKey}:${environment.palette.id}`;
  if (currentWorldKey === environmentKey) return;
  currentWorldKey = environmentKey;

  // Remove all except player
  const rm = [];
  world.children.forEach(c => { if (c !== player) rm.push(c); });
  rm.forEach(c => world.remove(c));
  missionBeacon = null;

  currentPlatforms = tmpl.platforms;
  currentSpots = tmpl.spots.map((spot, index) => ({
    ...spot,
    label: environment.stationLabels[index % environment.stationLabels.length],
    color: environment.palette.accent,
  }));

  scene.background.setHex(environment.palette.sky);
  scene.fog.color.setHex(environment.palette.sky);

  // Adjust hemisphere for dark worlds
  if (environment.palette.sky < 0x444444) {
    hemi.color.setHex(0x223344);
    hemi.groundColor.setHex(0x111122);
    sun.intensity = 0.5;
  } else {
    hemi.color.setHex(0xe4fbff);
    hemi.groundColor.setHex(0x9a7b52);
    sun.intensity = 1.9;
  }

  activeEnvironmentPalette = environment.palette;
  tmpl.build(tmpl.platforms);
  activeEnvironmentPalette = null;

  const gp = tmpl.platforms.find(p => p.y === 0) || tmpl.platforms[0];
  player.position.set(gp.x + 1.5, gp.y + 0.1, gp.z + 1.5);
  velocity.set(0, 0, 0); vy = 0;

  rebuildClickTargets();
}

/* ---- Level data ---- */
let allLevels  = [];
let currentIdx = 0;
const doneLevels = new Set();

async function fetchLevels() {
  try {
    const d = await fetch(gameAsset('levels.json')).then(r => r.json());
    allLevels = d.levels || [];
    const requestedId = new URLSearchParams(location.search).get('level');
    if (requestedId) {
      const requestedIndex = allLevels.findIndex(level => level.id === requestedId);
      if (requestedIndex >= 0) currentIdx = requestedIndex;
    }
  } catch(e) { allLevels = []; }
}

function currentLevel() { return allLevels[currentIdx] || null; }
function spotForLevel(idx) { return currentSpots[idx % Math.max(currentSpots.length, 1)]; }

/* ---- Mission beacon ---- */
let missionBeacon  = null;
const missionSpotPos = new THREE.Vector3();

function createBeacon(spot) {
  if (missionBeacon) { world.remove(missionBeacon); missionBeacon = null; }

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.4, 0.13, 8, 40),
    new THREE.MeshBasicMaterial({ color: spot.color, transparent: true, opacity: 0.9 })
  );
  ring.rotation.x = Math.PI / 2;

  const pts = [];
  for (let i = 0; i < 50; i++) {
    const a = Math.random()*Math.PI*2, r = Math.random()*1.3;
    pts.push(Math.cos(a)*r, Math.random()*3.5, Math.sin(a)*r);
  }
  const ptGeo = new THREE.BufferGeometry();
  ptGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const particles = new THREE.Points(ptGeo,
    new THREE.PointsMaterial({ color: spot.color, size: 0.14, transparent: true, opacity: 0.75 })
  );

  const c2 = document.createElement('canvas');
  c2.width = 256; c2.height = 64;
  const ctx = c2.getContext('2d');
  ctx.fillStyle = '#00000099';
  if (ctx.roundRect) { ctx.roundRect(4,4,248,56,12); ctx.fill(); }
  else { ctx.fillRect(4,4,248,56); }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(spot.label, 128, 38);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c2), transparent: true }));
  sprite.scale.set(3.2, 0.8, 1);
  sprite.position.y = 4;

  missionBeacon = new THREE.Group();
  missionBeacon.add(ring); missionBeacon.add(particles); missionBeacon.add(sprite);
  missionBeacon.position.set(spot.x, spot.y + 0.3, spot.z);
  missionSpotPos.set(spot.x, spot.y, spot.z);
  world.add(missionBeacon);
}

function animateBeacon(t) {
  if (!missionBeacon) return;
  missionBeacon.position.y = missionSpotPos.y + 0.3 + Math.sin(t*2.5)*0.28;
  missionBeacon.rotation.y += 0.02;
  missionBeacon.children[0].material.opacity = 0.6 + Math.sin(t*3)*0.3;
}

/* ---- Player ---- */
const player = new THREE.Object3D();
player.position.set(1.5, 0.1, 1.5);
world.add(player);

function buildPlayer() {
  const h = place('character', 0, 0, 0, { h: 1.8, parent: player });
  if (!h || !characterGltf) return;
  mixer = new THREE.AnimationMixer(h.children[0]);
  characterGltf.animations.forEach(clip => { actions[clip.name] = mixer.clipAction(clip); });
  if (actions.Idle) { actions.Idle.play(); currentAction = actions.Idle; }
}
function playAction(name) {
  const next = actions[name];
  if (!next || next === currentAction) return;
  if (currentAction) currentAction.fadeOut(0.15);
  next.reset().fadeIn(0.15).play();
  currentAction = next;
}

/* ---- Input ---- */
const pressed = {};
addEventListener('keydown', e => {
  pressed[e.code] = true;
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.code === 'Space' && player.onGround && !isModalOpen()) {
    vy = 9.5; player.onGround = false; playAction('Jump'); beep(520, 0.09);
  }
});
addEventListener('keyup',  e => { pressed[e.code] = false; });
addEventListener('blur',   () => { for (const k in pressed) pressed[k] = false; });

let clickTargets = [];
function rebuildClickTargets() {
  clickTargets.forEach(d => world.remove(d));
  clickTargets = [];
  const invis = new THREE.MeshBasicMaterial({ visible: false });
  currentPlatforms.forEach(p => {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, 0.2, 24), invis);
    disc.position.set(p.x, p.y - 0.1, p.z);
    world.add(disc); clickTargets.push(disc);
  });
}

const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
let yaw = 0.7, pitch = 0.42, dist = 22, dragging = false, lastX = 0, lastY = 0;
let pointerStart = null, moveTarget = null;

canvas.addEventListener('pointerdown', e => {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  pointerStart = { x: e.clientX, y: e.clientY, t: performance.now() };
  canvas.setPointerCapture(e.pointerId); initAudio();
});
canvas.addEventListener('pointermove', e => {
  if (!dragging) return;
  yaw -= (e.clientX - lastX) * 0.005;
  pitch = THREE.MathUtils.clamp(pitch + (e.clientY - lastY) * 0.004, -0.15, 1.3);
  lastX = e.clientX; lastY = e.clientY;
});
canvas.addEventListener('pointerup', e => {
  dragging = false;
  if (pointerStart && Math.hypot(e.clientX - pointerStart.x, e.clientY - pointerStart.y) < 7
      && performance.now() - pointerStart.t < 500 && !isModalOpen()) {
    ndc.set((e.clientX/innerWidth)*2-1, -(e.clientY/innerHeight)*2+1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(clickTargets, false)[0];
    if (hit) { moveTarget = new THREE.Vector3(hit.point.x, 0, hit.point.z); beep(600, 0.07); }
  }
  pointerStart = null;
});
canvas.addEventListener('pointercancel', () => { dragging = false; pointerStart = null; });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  dist = THREE.MathUtils.clamp(dist + e.deltaY * 0.012, 4, 36);
}, { passive: false });

let vy = 0;
const velocity = new THREE.Vector3(), moveDir = new THREE.Vector3();
let focus = null;

function isModalOpen() {
  return !$('quiz').classList.contains('hidden') || !$('panel').classList.contains('hidden');
}

function updatePlayer(dt) {
  const f = (pressed.KeyW||pressed.ArrowUp?1:0)   - (pressed.KeyS||pressed.ArrowDown?1:0);
  const s = (pressed.KeyD||pressed.ArrowRight?1:0) - (pressed.KeyA||pressed.ArrowLeft?1:0);
  if (f || s) {
    moveTarget = null;
    moveDir.set(-Math.sin(yaw)*f + Math.cos(yaw)*s, 0, -Math.cos(yaw)*f - Math.sin(yaw)*s).normalize();
  } else if (moveTarget) {
    moveDir.subVectors(moveTarget, player.position); moveDir.y = 0;
    const d = moveDir.length();
    if (d < 0.3) { moveTarget = null; moveDir.set(0,0,0); velocity.x = 0; velocity.z = 0; }
    else moveDir.divideScalar(d);
  } else { moveDir.set(0,0,0); }

  const spd = pressed.ShiftLeft ? 9 : 5.8;
  velocity.x = THREE.MathUtils.damp(velocity.x, moveDir.x * spd, 9, dt);
  velocity.z = THREE.MathUtils.damp(velocity.z, moveDir.z * spd, 9, dt);

  const prevY = player.position.y;
  vy -= 22 * dt;
  player.position.x += velocity.x * dt;
  player.position.z += velocity.z * dt;
  player.position.y += vy * dt;

  const maxR = ((currentPlatforms[0] && currentPlatforms[0].r) || 14) + 1;
  const rad = Math.hypot(player.position.x, player.position.z);
  if (rad > maxR) { player.position.x *= maxR/rad; player.position.z *= maxR/rad; }

  player.onGround = false;
  if (vy <= 0) {
    for (const p of currentPlatforms) {
      if (Math.hypot(player.position.x - p.x, player.position.z - p.z) > p.r - 0.15) continue;
      if (prevY >= p.y - 0.12 && player.position.y <= p.y) {
        player.position.y = p.y; vy = 0; player.onGround = true; break;
      }
    }
  }
  if (player.position.y < -8) {
    const gp = currentPlatforms.find(p => p.y === 0) || currentPlatforms[0];
    player.position.set(gp.x+1.5, gp.y+0.1, gp.z+1.5);
    velocity.set(0,0,0); vy = 0; toast('Balik ke treehouse!');
  }
  if (moveDir.lengthSq() > 0.01) {
    const tgt = Math.atan2(moveDir.x, moveDir.z);
    let diff = tgt - player.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    player.rotation.y += diff * Math.min(1, dt * 12);
  }
}

/* ---- HUD & audio ---- */
let stars = 0, levelsDone = 0;

function updateHUD() {
  $('star-val').textContent = stars;
  const lv = currentLevel();
  $('level-badge').textContent = lv ? lv.id    : '--';
  $('grade-badge').textContent = lv ? lv.grade : '';
}

function toast(text, dur) {
  const t = $('toast'); t.textContent = text; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), dur || 1700);
}

let audioCtx = null;
function initAudio() {
  if (!audioCtx) try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e) {}
}
function beep(freq, dur, type) {
  if (!audioCtx) return;
  dur = dur || 0.12; type = type || 'sine';
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.09, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + dur);
}

/* ---- Mission brief ---- */
function showMissionBrief(lv, spot) {
  $('mission-id').textContent    = lv.id;
  $('mission-topic').textContent = lv.topic;
  $('mission-desc').textContent  = lv.mission || lv.activity || 'Jelajahi area dan selesaikan tantangan!';
  $('mission-spot').textContent  = 'Tuju: ' + spot.label;
  $('mission-panel').classList.remove('hidden');
  clearTimeout(showMissionBrief._t);
  showMissionBrief._t = setTimeout(() => $('mission-panel').classList.add('hidden'), 4500);
}

/* ---- Quiz ---- */
const quiz = $('quiz');
let quizAnswered = false;
let quizCorrect = false;

const FAKES = ['Membaca cepat saja','Mengabaikan konteks','Menyalin tanpa memahami',
               'Bertanya tanpa mencoba','Mengandalkan hafalan','Melewati instruksi'];

function showChallenge(lv) {
  quizAnswered = false;
  quizCorrect = false;
  $('quiz-strand').textContent = (lv.subject || lv.grade) + ' - Level ' + lv.level;
  $('quiz-word').textContent   = lv.question || ('Topik: ' + lv.topic);

  const correctAns = String(lv.answer);
  const num = Number(correctAns);
  const d1 = !isNaN(num) && num > 0
    ? String(num + Math.ceil(num*0.3+2))
    : FAKES[(currentIdx)   % FAKES.length];
  const d2 = !isNaN(num) && num > 0
    ? String(Math.max(0, num - Math.ceil(num*0.3+2)))
    : FAKES[(currentIdx+2) % FAKES.length];

  const opts = [
    { text: correctAns, correct: true },
    { text: d1, correct: false },
    { text: d2, correct: false },
  ].sort(() => Math.random() - 0.5);

  const box = $('quiz-options'); box.innerHTML = '';
  opts.forEach(opt => {
    const b = document.createElement('button');
    b.className = 'opt'; b.textContent = opt.text;
    b.onclick = () => {
      if (quizAnswered) return; quizAnswered = true;
      Array.from(box.children).forEach(c => {
        if (c.textContent === correctAns) c.classList.add('correct');
        else if (c === b) c.classList.add('wrong');
      });
      if (opt.correct) {
        quizCorrect = true;
        stars += 20; levelsDone++; doneLevels.add(lv.id); updateHUD();
        $('quiz-result').textContent = 'Benar! +20 bintang. ' + (lv.discussion || '');
        beep(880, 0.16);
      } else {
        $('quiz-result').textContent = 'Belum tepat. Jawaban: ' + correctAns + '. ' + (lv.discussion || '');
        beep(220, 0.18, 'triangle');
      }
    };
    box.appendChild(b);
  });
  $('quiz-result').textContent = '';
  quiz.classList.remove('hidden');
  beep(700, 0.1);
}

$('quiz-next').onclick  = () => {
  if (!quizAnswered) { $('quiz-result').textContent = 'Pilih jawaban dulu!'; return; }
  if (embeddedMode) {
    notifyParent('level-complete', { levelId: currentLevel()?.id, correct: quizCorrect });
    return;
  }
  quiz.classList.add('hidden');
  advanceLevel();
};
$('quiz-close').onclick = () => {
  if (embeddedMode) {
    notifyParent('level-exit', { levelId: currentLevel()?.id });
    return;
  }
  quiz.classList.add('hidden');
};

/* ---- Level progression ---- */
function advanceLevel() {
  if (currentIdx < allLevels.length - 1) currentIdx++;
  else { toast('Semua level selesai!', 3000); currentIdx = 0; }
  activateCurrentLevel();
}

function activateCurrentLevel() {
  const lv = currentLevel();
  if (!lv) return;
  rebuildWorld(lv);
  const spot = spotForLevel(currentIdx);
  createBeacon(spot);
  updateHUD();
  showMissionBrief(lv, spot);
}

function checkMissionProximity() {
  if (isModalOpen() || !missionBeacon) return;
  if (player.position.distanceTo(missionSpotPos) < 2.6) {
    const lv = currentLevel(); if (!lv) return;
    world.remove(missionBeacon); missionBeacon = null;
    toast('Jawab tantangan!');
    setTimeout(() => showChallenge(lv), 400);
  }
}

/* ---- Panels ---- */
const panel = $('panel');
function openPanel(title, html) {
  $('panel-title').textContent = title;
  $('panel-body').innerHTML    = html;
  panel.classList.remove('hidden');
}
$('panel-close').onclick = () => panel.classList.add('hidden');

$('menu-btn').onclick = () => {
  if (embeddedMode) {
    notifyParent('level-exit', { levelId: currentLevel()?.id });
    return;
  }
  initAudio();
  const lv = currentLevel() || {};
  openPanel('Treehouse Quest',
    '<p><b>' + (lv.id||'--') + '</b> - ' + (lv.grade||'') + '</p>' +
    '<p style="margin:4px 0 2px"><b>' + (lv.topic||'') + '</b></p>' +
    '<p style="font-size:12px;color:#2b9a9a">' + (lv.mission||lv.activity||'') + '</p>' +
    '<hr style="margin:10px 0;border-color:#ddd">' +
    '<p>Bintang: <b>' + stars + '</b> | Selesai: <b>' + levelsDone + '</b>/' + allLevels.length + '</p>' +
    '<p style="font-size:11px;color:#888;margin-top:6px">WASD gerak - SPACE lompat - SHIFT lari - DRAG lihat<br>Dekati lingkaran cahaya untuk tantangan!</p>' +
    '<button class="btn" id="skip-btn">Lewati level</button>' +
    '<button class="btn" id="reset-btn" style="margin-top:4px">Mulai ulang</button>'
  );
  $('skip-btn').onclick  = () => { panel.classList.add('hidden'); advanceLevel(); };
  $('reset-btn').onclick = () => location.reload();
};

$('settings-btn').onclick = () => {
  openPanel('Pengaturan',
    '<p>Grafis: <b id="q-label">' + (renderer.getPixelRatio()>1.2?'Tinggi':'Ringan') + '</b></p>' +
    '<button class="btn" id="quality-btn">Toggle kualitas</button>' +
    '<p style="font-size:12px;margin-top:10px;color:#888">Polyfork 3D - 1400 level kurikulum</p>'
  );
  $('quality-btn').onclick = () => {
    const high = renderer.getPixelRatio() > 1.2;
    renderer.setPixelRatio(high ? 1 : Math.min(devicePixelRatio||1, 1.5));
    renderer.setSize(innerWidth, innerHeight);
    $('q-label').textContent = high ? 'Ringan' : 'Tinggi';
  };
};

/* ---- Level selector ---- */
const GRADE_ORDER = ['TK A','TK B','SD 1','SD 2','SD 3','SD 4','SD 5','SD 6',
                     'SMP 7','SMP 8','SMP 9','SMA 10','SMA 11','SMA 12'];

async function openLevelSelector() {
  initAudio();
  openPanel('Pilih Grade', '<p style="color:#888;font-size:12px">Loading...</p>');

  const html = GRADE_ORDER.map(g => {
    const tmpl = WORLDS[g];
    if (!tmpl) return '';
    const col = '#' + (tmpl.sky).toString(16).padStart(6,'0');
    const textCol = tmpl.sky < 0x444444 ? '#fff' : '#123b3a';
    const gradeLevels = allLevels.filter(l => l.grade === g);
    const total = gradeLevels.length;
    const done  = gradeLevels.filter(l => doneLevels.has(l.id)).length;
    return '<button data-g="' + g + '" style="margin:3px;padding:8px 14px;border-radius:9px;border:none;background:' + col + ';color:' + textCol + ';cursor:pointer;font-weight:800;font-size:13px;display:inline-block">' +
      g + '<br><small style="font-weight:600;opacity:.75">' + done + '/' + total + '</small></button>';
  }).join('');

  $('panel-body').innerHTML = html;

  $('panel-body').querySelectorAll('button[data-g]').forEach(b => {
    b.onclick = async () => {
      const g = b.dataset.g;

      // Lompat ke level pertama grade ini
      const firstIdx = allLevels.findIndex(l => l.grade === g);
      if (firstIdx >= 0) {
        currentIdx = firstIdx;
        activateCurrentLevel();
      }

      // Tampilkan list level
      const subLevels = allLevels.filter(l => l.grade === g);
      $('panel-title').textContent = g + ' - Pilih Level';
      const rows = subLevels.map(l =>
        '<div data-id="' + l.id + '" style="padding:7px 4px;border-bottom:1px solid #eee;cursor:pointer;display:flex;justify-content:space-between">' +
        '<div><b style="color:#2b9a9a">' + l.id + '</b> <span style="font-size:13px">' + l.topic + '</span>' +
        '<br><small style="color:#999">' + l.subject + ' - ' + (l.difficulty||'--') + '</small></div>' +
        '<span style="font-size:12px">' + (doneLevels.has(l.id) ? '[v]' : '') + '</span></div>'
      ).join('');
      $('panel-body').innerHTML =
        '<p style="font-size:12px;color:#2b9a9a;font-weight:700;margin-bottom:8px">World ' + g + ' dimuat!</p>' +
        '<div style="max-height:52vh;overflow-y:auto">' + rows + '</div>';

      $('panel-body').querySelectorAll('div[data-id]').forEach(row => {
        row.onclick = () => {
          const idx = allLevels.findIndex(x => x.id === row.dataset.id);
          if (idx >= 0) {
            currentIdx = idx;
            activateCurrentLevel();
            panel.classList.add('hidden');
            toast('Misi ' + row.dataset.id);
          }
        };
      });
    };
  });
}

const lvlBtn = document.createElement('button');
lvlBtn.textContent = 'Level';
lvlBtn.style.cssText = 'position:fixed;bottom:16px;left:16px;z-index:5;padding:8px 14px;border-radius:10px;border:none;background:#123b3a;color:#fff;cursor:pointer;font-family:inherit;font-weight:800;font-size:13px;box-shadow:0 4px 12px #0004';
document.body.appendChild(lvlBtn);
if (embeddedMode) {
  lvlBtn.hidden = true;
  $('menu-btn').setAttribute('aria-label', 'Kembali ke Belajar');
  $('quiz-next').textContent = 'Kembali ke Materi ▶';
}
lvlBtn.onclick = openLevelSelector;

/* ---- View buttons ---- */
const views = {
  upper   : { yaw:0.4,  pitch:0.25, dist:12, point: new THREE.Vector3(0,12,-1) },
  mid     : { yaw:1.4,  pitch:0.3,  dist:12, point: new THREE.Vector3(0,7,0)  },
  ground  : { yaw:-0.8, pitch:0.22, dist:11, point: new THREE.Vector3(6,2,3)  },
  overview: { yaw:0.7,  pitch:0.5,  dist:36, point: new THREE.Vector3(0,8,-1) },
};
document.querySelectorAll('.view-btn').forEach(btn => {
  btn.onclick = () => {
    const v = views[btn.dataset.view];
    yaw = v.yaw; pitch = v.pitch; dist = v.dist;
    focus = { point: v.point, until: clock.elapsedTime + 3.5 };
    document.querySelectorAll('.view-btn').forEach(b => b.classList.toggle('active', b === btn));
    toast(btn.dataset.view + ' view');
  };
});

/* ---- Render loop ---- */
const camTarget = new THREE.Vector3(), desiredCam = new THREE.Vector3();
let started = false;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t  = clock.elapsedTime;

  updatePlayer(dt);
  if (mixer) {
    mixer.update(dt);
    const moving = Math.hypot(velocity.x, velocity.z) > 0.5;
    playAction(!player.onGround ? 'Jump' : (pressed.ShiftLeft && moving) ? 'Run' : moving ? 'Walk' : 'Idle');
  }
  animateBeacon(t);
  checkMissionProximity();

  const useFocus = focus && t < focus.until;
  camTarget.copy(useFocus ? focus.point : player.position);
  camTarget.y += useFocus ? 0 : 1.3;
  desiredCam.set(
    camTarget.x + Math.sin(yaw)*Math.cos(pitch)*dist,
    camTarget.y + Math.sin(pitch)*dist + 1.5,
    camTarget.z + Math.cos(yaw)*Math.cos(pitch)*dist
  );
  camera.position.lerp(desiredCam, 1 - Math.exp(-11*dt));
  camera.lookAt(camTarget);
  $('compass-arrow').style.transform = 'rotate(' + (-yaw) + 'rad)';
  renderer.render(scene, camera);

  if (!started) { started = true; setTimeout(() => $('loading').classList.add('done'), 300); }
}

/* ---- Boot ---- */
(async () => {
  await loadAssets();
  await fetchLevels();
  if (allLevels.length === 0) allLevels = [{
    id:'DEMO-1', grade:'SD 1', level:1, subject:'Demo', topic:'Contoh Level',
    mission:'Dekati cahaya untuk mulai!', question:'Berapa 2+3?',
    answer:'5', discussion:'2+3=5.', difficulty:'Mudah',
  }];
  rebuildWorld(allLevels[0]);
  buildPlayer();
  activateCurrentLevel();
  updateHUD();
  animate();
})();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
