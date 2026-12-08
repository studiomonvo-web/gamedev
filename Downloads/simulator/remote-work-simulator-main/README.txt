REMOTE WORK SIM — Cloudflare Workers + static assets
==================================================

Struktur
--------
index.html          Auto language (EN/ID dari browser/hash)
en/index.html       Paksa English
id/index.html       Paksa Bahasa Indonesia
worker.mjs                  Worker entry point (API + static assets)
functions/api/[[path]].js   Handler API D1/KV (/api/*)
schema.sql          Skema D1 (sessions, events)
wrangler.toml       Worker entry, Assets, D1 (SIM_DB) + KV (SIM_KV)
.assetsignore       Whitelist halaman publik dan katalog skenario

Peran: Support Specialist, Virtual Assistant, Backend Support Engineer,
Backend Engineer, Customer Success Specialist. Katalog menambahkan 100 skenario
unik di 20 industri dengan kondisi, bukti, tujuan, risiko, tiga cabang keputusan,
konsekuensi, tekanan waktu, dan skor per pilihan. Filter berdasarkan peran,
industri, atau kata kunci, lalu mulai skenario langsung dari antrean. Tiap peran punya antrean tiket
live, Slack, KB, catatan serah terima, papan kelas, dan review mingguan 5 hari.

ALUR KERJA (yang dipelajari murid)
----------------------------------
1. Buka tiket dari antrean. Baca Slack channel dan artikel KB.
2. Cek diagnosa / log / jalankan perintah (atau tulis + jalankan kode untuk
   peran Backend Engineer sampai test lulus).
3. Tulis balasan asli. Sistem mengecek: salam, detail spesifik, langkah
   berikutnya/ETA, dan panjang minimal 40 karakter.
4. Pilih tindakan yang benar (A/B/C).
5. Klik Kirim. Baru setelah itu tiket dinilai dan SLA berhenti.
6. Tulis handoff note sebelum ganti hari. Jangan diam saat blocker.

Semua langkah wajib berurutan — murid tidak bisa menebak jawaban tanpa
mengerjakannya. Jam simulasi berjalan 4x lebih cepat dan bisa diubah.

BACKEND (Cloudflare Workers + Assets/D1/KV)
------------------------------------------
Frontend memanggil /api/* lewat Worker yang sama origin-nya.
Kalau /api tidak tersedia (buka file:// atau belum ada binding), aplikasi
otomatis jalan lokal pakai localStorage — jadi tidak rusak saat development.

Endpoint:
  GET    /api/health              cek D1 + KV
  POST   /api/session             buat sesi -> kode 6 karakter
  GET    /api/session/:code       muat progres
  PUT    /api/session/:code       simpan progres (version / optimistic lock)
  POST   /api/session/:code/event catat event (solve, miss, handoff, day, ...)
  GET    /api/session/:code/events
  GET    /api/leaderboard         papan peringkat kelas
  GET    /api/sessions            ringkasan semua sesi untuk pelatih

D1 menyimpan state + event. KV dipakai untuk rate limit ringan dan presence
(terakhir aktif). Kode sesi bisa dipakai lintas device: klik Copy di header,
lalu di device lain masukkan kode di kolom code dan klik Join.

DEPLOY (sekali)
---------------
1. npm install -g wrangler  (atau: npx wrangler ...)
2. npx wrangler login
3. npx wrangler d1 create remote-work-sim
   -> salin database_id ke wrangler.toml (SIM_DB)
4. npx wrangler kv namespace create SIM_KV
   -> salin id ke wrangler.toml (SIM_KV)
5. npx wrangler d1 execute remote-work-sim --file=schema.sql --remote
6. Build TIDAK wajib: script `npm run build` sengaja dibuat no-op (selalu sukses)
   supaya pipeline/Workers Builds tidak pernah gagal di tahap build.
   Validasi manual (opsional): `npm run validate`.
   Aset publik bersumber dari root; `.assetsignore` hanya mengizinkan
   `index.html`, `en/index.html`, `id/index.html`, dan `scenarios.js`,
   jadi file kode/API tidak dipublikasikan.
7. Deploy Worker: `npm run deploy` (atau `npx wrangler deploy`).
   Untuk Workers Builds, gunakan repo ini dengan perintah deploy `npx wrangler deploy`
   dan biarkan perintah build default (no-op); Wrangler membaca
   `main = "worker.mjs"` dan `[assets]` langsung dari wrangler.toml.
   App tetap jalan penuh tanpa /api (localStorage), jadi aman walau binding belum ada.
8. Di Workers > Settings > Bindings, pastikan binding SIM_DB dan SIM_KV
   terpasang dan gunakan ID resource yang benar di wrangler.toml.
9. Cek https://remote-work-simulator.<subdomain>.workers.dev/api/health -> {"ok":true,...}

Catatan: kode sesi bersifat rahasia seperti kata sandi — siapa pun yang
punya kode bisa melanjutkan progres. Lembar "Papan kelas" sengaja hanya
menampilkan kode, peran, skor, dan waktu, bukan catatan pribadi.

TAMPILAN EXCEL + SLACK ASLI (BARU)
---------------------------------
- Antrean Tiket kini tampil sebagai lembar spreadsheet: header kolom A–H,
  nomor baris, formula bar (klik sel untuk melihat isinya), dan pewarnaan
  kondisional SLA. Klik dua kali baris (atau nomor baris) untuk membuka tiket.
- Slack kini punya tampilan realistis (avatar, jam, reaksi, indikator menulis,
  topik channel) dan tombol "Send to real Slack".

INTEGRASI SLACK ASLI (Incoming Webhook)
---------------------------------------
1. Buat Incoming Webhook di Slack: https://api.slack.com/messaging/webhooks
   -> salin URL-nya (https://hooks.slack.com/services/...).
2. Simpan sebagai secret Worker (JANGAN commit URL-nya):
     npx wrangler secret put SLACK_WEBHOOK_URL
   (tempel URL saat diminta). Untuk Workers Builds, set juga di
   Settings > Variables and Secrets dengan tipe Secret.
3. Di app, buka channel Slack, ketik pesan, lalu klik "Send to real Slack".
   Endpoint POST /api/slack/post akan meneruskan pesan ke channel webhook.
   Kalau SLACK_WEBHOOK_URL belum diset atau app dibuka lokal (tanpa Worker),
   pesan disimpan lokal dan app memberi tahu lewat toast.
