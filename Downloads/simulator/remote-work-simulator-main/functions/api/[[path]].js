// API handler for the Workers entry point.
// Route: /api/* -> functions/api/[[path]].js
// Bindings: SIM_DB (D1), SIM_KV (KV). See wrangler.toml and schema.sql.

const CODE_RE = /^[A-Z0-9]{6,10}$/;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });

const err = (message, status = 400) => json({ error: message }, status);

async function body(request) {
  try {
    const text = await request.text();
    if (text.length > 250000) throw new Error("too_large");
    return text ? JSON.parse(text) : {};
  } catch (e) {
    throw new Error("invalid_json");
  }
}

function makeCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 0), 1e9) : fallback;
};
const str = (v, max, fallback = "") => String(v ?? fallback).slice(0, max);

function touch() {}


const stateOf = (row) => {
  try {
    return JSON.parse(row.data);
  } catch (e) {
    return {};
  }
};

export async function onRequest(context) {
  const { request, env, params } = context;
  try {
    const parts = ((params && params.path) || "").split("/").filter(Boolean);
    const method = request.method;
    const db = env.SIM_DB;

    // Health check — dipakai frontend untuk mendeteksi apakah backend tersedia.
    if (method === "GET" && parts[0] === "health") {
      let d1 = false;
      try {
        d1 = !!(await db.prepare("SELECT 1 AS ok").first());
      } catch (e) {}
      return json({ ok: d1, d1, service: "remote-work-sim-api" }, d1 ? 200 : 503);
    }

    // Kirim pesan ke Slack asli lewat Incoming Webhook (secret SLACK_WEBHOOK_URL).
    // Tidak butuh D1, jadi tetap jalan walau binding database belum ada.
    if (method === "POST" && parts[0] === "slack" && parts[1] === "post") {
      const hook = env.SLACK_WEBHOOK_URL;
      if (!hook) return json({ ok: false, error: "no_webhook" }, 503);
      const b = await body(request);
      const text = str(typeof b.text === "string" ? b.text : JSON.stringify(b.text || ""), 3000);
      if (!text) return err("empty");
      try {
        const r = await fetch(hook, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text }),
        });
        return json({ ok: r.ok }, r.ok ? 200 : 502);
      } catch (e) {
        return json({ ok: false, error: "webhook_failed" }, 502);
      }
    }

    if (!db) return err("bindings_missing", 503);

    if (parts[0] === "session") {
      // Buat sesi baru -> kode 6 karakter dipakai lintas device.
      if (method === "POST" && parts.length === 1) {
        const b = await body(request);
        const role = str(b.role, 16, "sup");
        const lang = str(b.lang, 2, "en") === "id" ? "id" : "en";
        const code = makeCode();
        const now = Date.now();
        const state = { role, lang, score: 0, solved: 0, miss: 0, day: 1, note: "" };
        await db
          .prepare(
            "INSERT INTO sessions (id, role, lang, data, version, created_at, updated_at) VALUES (?,?,?,?,?,?,?)"
          )
          .bind(code, role, lang, JSON.stringify(state), 1, now, now)
          .run();
        touch();
        return json({ ok: true, code, version: 1 });
      }

      const code = parts[1] || "";
      if (!CODE_RE.test(code)) return err("bad_code");

      // Muat state.
      if (method === "GET" && parts.length === 2) {
        const row = await db.prepare("SELECT data, version, updated_at FROM sessions WHERE id=?").bind(code).first();
        if (!row) return err("not_found", 404);
        touch();
        return json({ ok: true, state: stateOf(row), version: row.version, updatedAt: row.updated_at });
      }

      // Simpan state dengan optimistic concurrency (version).
      if (method === "PUT" && parts.length === 2) {
        const b = await body(request);
        const row = await db.prepare("SELECT version FROM sessions WHERE id=?").bind(code).first();
        if (!row) return err("not_found", 404);
        const expect = num(b.expectVersion, row.version);
        if (expect !== row.version) {
          const fresh = await db.prepare("SELECT data, version FROM sessions WHERE id=?").bind(code).first();
          return json({ error: "conflict", version: fresh.version, state: stateOf(fresh) }, 409);
        }
        const data = JSON.stringify(b.state || {});
        await db
          .prepare("UPDATE sessions SET data=?, version=version+1, updated_at=? WHERE id=? AND version=?")
          .bind(data, Date.now(), code, row.version)
          .run();
        touch();
        return json({ ok: true, version: row.version + 1 });
      }

      // Event telemetri (jawaban, SLA terlewat, serah terima, dll).
      if (method === "POST" && parts[2] === "event") {
        const b = await body(request);
        const row = await db.prepare("SELECT id FROM sessions WHERE id=?").bind(code).first();
        if (!row) return err("not_found", 404);
        const kind = str(b.kind, 24, "event");
        const payload = str(typeof b.payload === "string" ? b.payload : JSON.stringify(b.payload || {}), 2000);
        await db
          .prepare("INSERT INTO events (session_id, day, kind, payload, at) VALUES (?,?,?,?,?)")
          .bind(code, num(b.day, 1), kind, payload, Date.now())
          .run();
        return json({ ok: true });
      }

      if (method === "GET" && parts[2] === "events") {
        const rows = await db
          .prepare("SELECT id, day, kind, payload, at FROM events WHERE session_id=? ORDER BY id DESC LIMIT 100")
          .bind(code)
          .all();
        return json({ ok: true, events: rows.results || [] });
      }
    }

    if (method === "GET" && parts[0] === "leaderboard") {
      const rows = await db
        .prepare(
          "SELECT id AS code, role, CAST(json_extract(data,'$.score') AS INTEGER) AS score, " +
            "CAST(json_extract(data,'$.solved') AS INTEGER) AS solved, " +
            "CAST(json_extract(data,'$.miss') AS INTEGER) AS miss, updated_at " +
            "FROM sessions ORDER BY score DESC, updated_at DESC LIMIT 20"
        )
        .all();
      return json({ ok: true, rows: rows.results || [] });
    }

    // Ringkasan untuk guru/pelatih — sengaja tanpa catatan pribadi.
    if (method === "GET" && parts[0] === "sessions") {
      const rows = await db
        .prepare(
          "SELECT id AS code, role, lang, CAST(json_extract(data,'$.score') AS INTEGER) AS score, " +
            "CAST(json_extract(data,'$.solved') AS INTEGER) AS solved, " +
            "CAST(json_extract(data,'$.miss') AS INTEGER) AS miss, " +
            "CAST(json_extract(data,'$.day') AS INTEGER) AS day, updated_at " +
            "FROM sessions ORDER BY updated_at DESC LIMIT 100"
        )
        .all();
      return json({ ok: true, rows: rows.results || [] });
    }

    return err("not_found", 404);
  } catch (e) {
    const message = e && e.message ? e.message : "error";
    return err(message, message === "invalid_json" || message === "too_large" ? 400 : 500);
  }
}
