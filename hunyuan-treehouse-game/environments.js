const WORLD_BANDS = [
  { match: /^TK\b/, worlds: ['TK A', 'TK B'] },
  { match: /^SD\b/, worlds: ['SD 1', 'SD 2', 'SD 3', 'SD 4', 'SD 5', 'SD 6'] },
  { match: /^SMP\b/, worlds: ['SMP 7', 'SMP 8', 'SMP 9'] },
  { match: /^SMA\b/, worlds: ['SMA 10', 'SMA 11', 'SMA 12'] },
];

const PALETTES = [
  { id: 'morning-blue', sky: 0xbce7ff, water: 0x42c7ce, accent: 0xf5a623 },
  { id: 'mint-garden', sky: 0xc9f0d7, water: 0x56b894, accent: 0x328c70 },
  { id: 'storybook-rose', sky: 0xffd5c2, water: 0xf08cae, accent: 0xc05276 },
  { id: 'lavender-dusk', sky: 0xd9d3ff, water: 0x9085d6, accent: 0x6454ab },
  { id: 'clear-ocean', sky: 0xb8e6e8, water: 0x40a6be, accent: 0x21768a },
  { id: 'sunlit-citrus', sky: 0xf7ecc0, water: 0xe9bb55, accent: 0x9a6b22 },
  { id: 'forest-morning', sky: 0xc8e0b0, water: 0x7aad68, accent: 0x4c743b },
  { id: 'coral-coast', sky: 0xffcfad, water: 0xf18a66, accent: 0xb64c39 },
  { id: 'glacier-light', sky: 0xd5ecf7, water: 0x8dbed6, accent: 0x477f9b },
  { id: 'berry-twilight', sky: 0xf0d4ef, water: 0xc67eb4, accent: 0x874477 },
];

const SUBJECT_THEMES = [
  {
    id: 'numerasi',
    match: /numerasi|matematika/i,
    paletteIds: [0, 5, 1, 8, 2],
    stations: ['Pasar Angka', 'Taman Pola', 'Jembatan Ukur', 'Pojok Bilangan', 'Teras Logika'],
  },
  {
    id: 'bahasa',
    match: /bahasa|literasi|membaca/i,
    paletteIds: [3, 0, 9, 2, 1],
    stations: ['Panggung Cerita', 'Perpustakaan Mini', 'Papan Kata', 'Jalur Rima', 'Taman Membaca'],
  },
  {
    id: 'sains',
    match: /sains|\bipa(s)?\b|fisika|kimia|biologi|alam|eksplorasi/i,
    paletteIds: [4, 6, 8, 1, 0],
    stations: ['Kebun Eksperimen', 'Kolam Observasi', 'Laboratorium Alam', 'Menara Cuaca', 'Jalur Penjelajah'],
  },
  {
    id: 'sosial',
    match: /sosial|\bips\b|sejarah|geografi|ekonomi|budaya/i,
    paletteIds: [5, 2, 6, 0, 9],
    stations: ['Alun-alun Budaya', 'Pos Sejarah', 'Pasar Warga', 'Peta Nusantara', 'Balai Cerita'],
  },
  {
    id: 'seni',
    match: /seni|prakarya|kreativitas/i,
    paletteIds: [9, 3, 7, 2, 5],
    stations: ['Galeri Warna', 'Panggung Kreasi', 'Taman Bentuk', 'Studio Pola', 'Paviliun Seni'],
  },
  {
    id: 'gerak',
    match: /motorik|pjok|kesehatan|kebugaran/i,
    paletteIds: [6, 4, 0, 5, 7],
    stations: ['Lapangan Gerak', 'Lintasan Sehat', 'Arena Keseimbangan', 'Taman Permainan', 'Pos Kebugaran'],
  },
  {
    id: 'teknologi',
    match: /teknologi|informatika|riset|logika/i,
    paletteIds: [4, 8, 3, 5, 0],
    stations: ['Bengkel Ide', 'Ruang Robotika', 'Stasiun Logika', 'Meja Rancang', 'Menara Teknologi'],
  },
  {
    id: 'karakter',
    match: /nilai|pancasila|agama|karakter|kebiasaan/i,
    paletteIds: [1, 5, 2, 6, 3],
    stations: ['Balai Karakter', 'Lingkar Kebersamaan', 'Pos Kebaikan', 'Taman Tanggung Jawab', 'Ruang Refleksi'],
  },
  {
    id: 'kemandirian',
    match: /kemandirian|kehidupan|emosional|kesiapan/i,
    paletteIds: [6, 1, 2, 7, 5],
    stations: ['Pojok Karya', 'Rumah Belajar', 'Taman Pilihan', 'Pos Kerja Sama', 'Jalur Mandiri'],
  },
];

const DEFAULT_THEME = SUBJECT_THEMES[0];

function hash(value) {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) {
    result ^= value.charCodeAt(i);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

function bandForGrade(grade) {
  return WORLD_BANDS.find((band) => band.match.test(grade)) || WORLD_BANDS[1];
}

function themeForSubject(subject) {
  return SUBJECT_THEMES.find((theme) => theme.match.test(subject)) || DEFAULT_THEME;
}

export function environmentForLevel(level) {
  const grade = String(level.grade || 'SD 1');
  const subject = String(level.subject || '');
  const topic = String(level.topic || '');
  const theme = themeForSubject(subject);
  const band = bandForGrade(grade);
  const lessonNumber = Math.max(1, Math.floor(Number(level.level) || 1));
  const offset = hash(`${grade}:${subject}:${theme.id}`);
  const worldKey = band.worlds[(lessonNumber - 1 + offset) % band.worlds.length];
  const topicHash = hash(`${grade}:${subject}:${topic}`);
  const paletteOffset = hash(`${grade}:${subject}:palette`) % theme.paletteIds.length;
  const paletteId = theme.paletteIds[(topicHash + lessonNumber - 1 + paletteOffset) % theme.paletteIds.length];
  const stationOffset = topicHash % theme.stations.length;
  const stationLabels = theme.stations.map((_, index) => theme.stations[(index + stationOffset) % theme.stations.length]);

  return {
    worldKey,
    theme: theme.id,
    palette: PALETTES[paletteId],
    stationLabels,
  };
}
