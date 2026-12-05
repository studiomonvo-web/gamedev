/* Treehouse Quest — static server + curriculum + levels API
   node server.js  →  http://localhost:3000               */
const http = require('http');
const fs   = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js'  : 'text/javascript; charset=utf-8',
  '.css' : 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb' : 'model/gltf-binary',
  '.png' : 'image/png',
  '.jpg' : 'image/jpeg',
  '.svg' : 'image/svg+xml',
  '.ico' : 'image/x-icon',
};

let _curriculum = null;
function getCurriculum() {
  if (!_curriculum)
    _curriculum = JSON.parse(fs.readFileSync(path.join(ROOT, 'curriculum.json'), 'utf8'));
  return _curriculum;
}

let _levels = null;
function getLevels() {
  if (!_levels)
    _levels = JSON.parse(fs.readFileSync(path.join(ROOT, 'levels.json'), 'utf8'));
  return _levels;
}

const server = http.createServer((req, res) => {
  const url  = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const send = (code, ct, body) => {
    res.writeHead(code, { 'Content-Type': ct, 'Cache-Control': 'no-store' });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
  };

  /* ── API: curriculum ─────────────────────────────────── */
  if (url.pathname === '/api/curriculum') {
    const d      = getCurriculum();
    const stage  = Number(url.searchParams.get('stage'))  || d.stage;
    const strand = url.searchParams.get('strand');
    const qs     = d.questions.filter(q => !strand || q.strand === strand);
    return send(200, MIME['.json'], { framework: d.framework, stage, strands: d.strands, questions: qs });
  }

  /* ── API: levels (from levels.json / Excel export) ───── */
  if (url.pathname === '/api/levels') {
    const d     = getLevels();
    const grade = url.searchParams.get('grade');
    const from  = Number(url.searchParams.get('from'))  || 0;
    const size  = Number(url.searchParams.get('size'))  || 20;
    let list    = grade ? d.levels.filter(l => l.grade === grade) : d.levels;
    return send(200, MIME['.json'], {
      total  : list.length,
      from,
      levels : list.slice(from, from + size),
    });
  }

  /* ── API: single level by id ─────────────────────────── */
  if (url.pathname === '/api/level') {
    const d  = getLevels();
    const id = url.searchParams.get('id');
    const lv = d.levels.find(l => l.id === id);
    if (!lv) return send(404, MIME['.json'], { error: 'not found' });
    return send(200, MIME['.json'], lv);
  }

  /* ── Static files ────────────────────────────────────── */
  let filePath = path.join(ROOT, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!filePath.startsWith(ROOT)) return send(403, 'text/plain', 'Forbidden');

  fs.readFile(filePath, (err, buf) => {
    if (err) return send(404, 'text/plain', 'Not found');
    res.writeHead(200, {
      'Content-Type'  : MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control' : 'no-cache',
    });
    res.end(buf);
  });
});

server.listen(PORT, () =>
  console.log(`\n🌳  Treehouse Quest  →  http://localhost:${PORT}\n`));
