// Throwaway: prints colour profiles across the Grand Prix artwork's track.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const buf = readFileSync(new URL('../public/grandprix.png', import.meta.url));
let off = 8, w = 0, h = 0, color = 0;
const idat = [];
while (off < buf.length) {
  const len = buf.readUInt32BE(off);
  const type = buf.toString('ascii', off + 4, off + 8);
  const data = buf.subarray(off + 8, off + 8 + len);
  if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); color = data[9]; }
  else if (type === 'IDAT') idat.push(data);
  else if (type === 'IEND') break;
  off += 12 + len;
}
const ch = color === 6 ? 4 : 3;
const raw = inflateSync(Buffer.concat(idat));
const stride = w * ch;
const px = Buffer.alloc(stride * h);
for (let y = 0; y < h; y++) {
  const filter = raw[y * (stride + 1)];
  const src = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
  const cur = px.subarray(y * stride, (y + 1) * stride);
  const prev = y > 0 ? px.subarray((y - 1) * stride, y * stride) : null;
  for (let i = 0; i < stride; i++) {
    const a = i >= ch ? cur[i - ch] : 0, b = prev ? prev[i] : 0, c = prev && i >= ch ? prev[i - ch] : 0;
    let v = src[i];
    if (filter === 1) v += a;
    else if (filter === 2) v += b;
    else if (filter === 3) v += (a + b) >> 1;
    else if (filter === 4) {
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    }
    cur[i] = v & 0xff;
  }
}
const hex = (x, y) => {
  const i = y * stride + x * ch;
  return '#' + [px[i], px[i + 1], px[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
};
const row = (y, x0, x1, step) => {
  let out = `y=${y}:`;
  for (let x = x0; x <= x1; x += step) out += ` ${x}${hex(x, y)}`;
  console.log(out);
};
const col = (x, y0, y1, step) => {
  let out = `x=${x}:`;
  for (let y = y0; y <= y1; y += step) out += ` ${y}${hex(x, y)}`;
  console.log(out);
};
console.log('image', w, h, 'channels', ch);
row(493, 150, 350, 10);
row(493, 1190, 1400, 10);
col(700, 150, 310, 10);
col(700, 670, 830, 10);
