const X = require('xlsx');
const fs = require('fs');
const wb1 = X.readFile('materi_pembelajaran_1400_level_terpisah.xlsx');
const wb2 = X.readFile('roadmap_1400_level_edugame.xlsx');
const materi = {};
for (const s of wb1.SheetNames) {
  if (s === 'Panduan') continue;
  const rows = X.utils.sheet_to_json(wb1.Sheets[s], { defval: null });
  for (const r of rows) materi[r['ID Level']] = r;
}
const master = X.utils.sheet_to_json(wb2.Sheets['Level Master'], { defval: null });
const levels = master.map(r => {
  const m = materi[r['ID Level']] || {};
  return {
    id: r['ID Level'],
    grade: r['Grade'],
    jenjang: r['Jenjang/Fase'],
    level: r['Level'],
    subject: r['Mata Pelajaran / Domain'],
    unit: r['Unit'],
    topic: r['Topik / Materi'],
    objective: r['Tujuan Pembelajaran'],
    core: r['Materi Inti'],
    mission: r['Ide Misi / Gameplay'],
    evidence: r['Bukti Penguasaan'],
    difficulty: r['Kesulitan'],
    status: r['Status Konten'],
    contextualExample: m['Contoh Kontekstual'] || null,
    question: m['Pertanyaan Cek Pemahaman'] || null,
    answer: m['Jawaban Acuan'] || null,
    discussion: m['Pembahasan'] || null,
    activity: m['Aktivitas Game'] || null,
    mastery: m['Kriteria Penguasaan'] || null
  };
});
fs.writeFileSync('levels.json', JSON.stringify({ total: levels.length, levels }, null, 2));
console.log('levels:', levels.length);
