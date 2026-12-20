import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  buildClearSessionCookie,
  buildSessionCookie,
  checkLoginRateLimit,
  clearFailedLogin,
  createSessionToken,
  getAuthConfig,
  loadLocalEnv,
  recordFailedLogin,
  verifyAdminCredentials,
  verifyRequestAuth,
} from "./auth.mjs";
import { getGithubSyncConfig, publishSnapshotToGithub } from "./githubSync.mjs";

export const DEFAULT_SETTINGS = {
  campusTitle: "Uganda Christian University Main Campus",
  heroHeadline: "Navigate Uganda Christian University",
  heroSubtitle:
    "Navigate the Mukono Main Campus with ease. Find lecture halls, administrative offices, sports courts, hostels, and walkways in interactive 3D.",
  domainLabel: "map.ucu.ac.ug",
  copyrightText: "© 2026 Uganda Christian University",
  baseLawnColor: "#5d8e3e",
  sunBrightness: 1.42,
  defaultCameraView: "3d", // "3d" | "top"
  showFloatingTags: true,
  enableShadows: true,
};

const MIME_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
};

const EXT_TO_MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
};

export class SqliteCampusStore {
  constructor(projectRoot) {
    this.projectRoot = projectRoot;
    loadLocalEnv(projectRoot);
    this.dataDir = path.join(projectRoot, "server-data");
    this.uploadsDir = path.join(this.dataDir, "uploads");
    this.dbPath = path.join(this.dataDir, "ucu-map.sqlite");

    fs.mkdirSync(this.uploadsDir, { recursive: true });
    this.db = new DatabaseSync(this.dbPath);
    this.initSchema();
    this.seedIfEmpty();
    this.sseClients = new Set();
    // Flush any accumulated WAL frames cleanly on startup
    try {
      this.db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      // ignore if locked
    }
  }

  broadcastUpdate(kind, updatedAt) {
    const payload = `data: ${JSON.stringify({ type: "update", kind, updatedAt })}\n\n`;
    for (const clientRes of this.sseClients) {
      try {
        clientRes.write(payload);
      } catch {
        this.sseClients.delete(clientRes);
      }
    }
  }

  getLatestUpdatedAt() {
    const cRow = this.db.prepare("SELECT updated_at FROM campus_state WHERE id = 1").get();
    const tRow = this.db.prepare("SELECT MAX(updated_at) as u FROM tags").get();
    const sRow = this.db.prepare("SELECT MAX(updated_at) as u FROM settings").get();
    const dates = [cRow?.updated_at, tRow?.u, sRow?.u].filter(Boolean);
    dates.sort();
    return dates[dates.length - 1] || new Date().toISOString();
  }

  initSchema() {
    this.db.exec(`
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS campus_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        type TEXT NOT NULL DEFAULT '',
        icon TEXT NOT NULL DEFAULT 'map-pin',
        x REAL NOT NULL,
        y REAL NOT NULL,
        building_id TEXT,
        photos_json TEXT NOT NULL DEFAULT '[]',
        panoramas_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS media_files (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        kind TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        caption TEXT NOT NULL DEFAULT '',
        url TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    // Non-destructive migration for existing SQLite databases
    const tagCols = this.db.prepare("PRAGMA table_info(tags)").all();
    if (!tagCols.some((c) => c.name === "cover_photo")) {
      this.db.exec("ALTER TABLE tags ADD COLUMN cover_photo TEXT");
    }
  }

  readBundledJson(relPath) {
    const full = path.join(this.projectRoot, "public", relPath);
    return JSON.parse(fs.readFileSync(full, "utf8"));
  }

  seedIfEmpty() {
    const now = new Date().toISOString();

    const campusRow = this.db.prepare("SELECT id FROM campus_state WHERE id = 1").get();
    if (!campusRow) {
      const bundledCampus = this.readBundledJson(path.join("data", "campus.json"));
      this.db
        .prepare("INSERT INTO campus_state (id, data_json, updated_at) VALUES (1, ?, ?)")
        .run(JSON.stringify(bundledCampus), now);
    }

    const tagCountRow = this.db.prepare("SELECT COUNT(*) as cnt FROM tags").get();
    if (!tagCountRow || Number(tagCountRow.cnt) === 0) {
      const bundledTags = this.readBundledJson(path.join("data", "tags.json"));
      this.saveAllTags(bundledTags);
    }

    const settingCountRow = this.db.prepare("SELECT COUNT(*) as cnt FROM settings").get();
    if (!settingCountRow || Number(settingCountRow.cnt) === 0) {
      this.saveSettings(DEFAULT_SETTINGS);
    }
  }

  getCampus() {
    const row = this.db.prepare("SELECT data_json FROM campus_state WHERE id = 1").get();
    if (!row) return this.readBundledJson(path.join("data", "campus.json"));
    return JSON.parse(row.data_json);
  }

  saveCampus(campusObj) {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO campus_state (id, data_json, updated_at) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(campusObj), now);
    return { ok: true, updatedAt: now };
  }

  resetCampus() {
    const bundled = this.readBundledJson(path.join("data", "campus.json"));
    this.saveCampus(bundled);
    return bundled;
  }

  getAllTags() {
    const rows = this.db
      .prepare(
        "SELECT id, name, description, type, icon, x, y, building_id, cover_photo, photos_json, panoramas_json FROM tags ORDER BY rowid ASC"
      )
      .all();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      type: r.type,
      icon: r.icon,
      x: r.x,
      y: r.y,
      ...(r.building_id ? { buildingId: r.building_id } : {}),
      ...(r.cover_photo ? { coverPhoto: r.cover_photo } : {}),
      photos: JSON.parse(r.photos_json || "[]"),
      panoramas: JSON.parse(r.panoramas_json || "[]"),
    }));
  }

  saveAllTags(tagsArray) {
    const now = new Date().toISOString();
    this.db.exec("BEGIN");
    try {
      this.db.exec("DELETE FROM tags");
      const stmt = this.db.prepare(`
        INSERT INTO tags (id, name, description, type, icon, x, y, building_id, cover_photo, photos_json, panoramas_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const t of tagsArray) {
        stmt.run(
          String(t.id),
          String(t.name ?? "Untitled Place"),
          String(t.description ?? ""),
          String(t.type ?? ""),
          String(t.icon ?? "map-pin"),
          Number(t.x) || 512,
          Number(t.y) || 256,
          t.buildingId ? String(t.buildingId) : null,
          t.coverPhoto ? String(t.coverPhoto) : null,
          JSON.stringify(Array.isArray(t.photos) ? t.photos : []),
          JSON.stringify(Array.isArray(t.panoramas) ? t.panoramas : []),
          now
        );
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    return { ok: true, count: tagsArray.length, updatedAt: now };
  }

  getSettings() {
    const rows = this.db.prepare("SELECT key, value FROM settings").all();
    const merged = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      try {
        merged[row.key] = JSON.parse(row.value);
      } catch {
        merged[row.key] = row.value;
      }
    }
    return merged;
  }

  saveSettings(settingsObj) {
    const now = new Date().toISOString();
    const merged = { ...this.getSettings(), ...settingsObj };
    const stmt = this.db.prepare(`
      INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `);
    this.db.exec("BEGIN");
    try {
      for (const [k, v] of Object.entries(merged)) {
        stmt.run(k, JSON.stringify(v), now);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    return merged;
  }

  saveUploadedMedia({ filename, mimeType, base64, kind, targetType, targetId, caption }) {
    const normalizedMime = String(mimeType || "").toLowerCase().trim();
    if (!MIME_TO_EXT[normalizedMime]) {
      throw new Error("Unsupported image format. Please upload JPG, PNG, WebP, GIF, or AVIF.");
    }
    const now = new Date().toISOString();
    const id = `media-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    const ext = MIME_TO_EXT[normalizedMime];
    const safeKind = ["front", "photo", "panorama360"].includes(kind) ? kind : "photo";
    const storedName = `${safeKind}_${id}${ext}`;
    const destPath = path.join(this.uploadsDir, storedName);

    // Strip optional data URL prefix if present
    const cleaned = String(base64 || "").replace(/^data:[^;]+;base64,/, "");
    const buf = Buffer.from(cleaned, "base64");
    if (buf.length === 0 || buf.length > 25 * 1024 * 1024) {
      throw new Error("Image must be non-empty and under 25 MB.");
    }
    fs.writeFileSync(destPath, buf);

    const url = `/uploads/${storedName}`;
    this.db
      .prepare(`
        INSERT INTO media_files (id, filename, original_name, mime_type, kind, target_type, target_id, caption, url, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        storedName,
        String(filename || storedName),
        normalizedMime,
        safeKind,
        String(targetType || "building"),
        String(targetId || ""),
        String(caption || ""),
        url,
        now
      );

    return {
      id,
      url,
      kind: safeKind,
      caption: String(caption || ""),
      originalName: String(filename || storedName),
      createdAt: now,
    };
  }

  /** Exports current SQLite state + server-data/uploads/ into public/data/ and public/uploads/ for Git + Netlify builds. */
  syncToPublicStatic() {
    const publicDataDir = path.join(this.projectRoot, "public", "data");
    const publicUploadsDir = path.join(this.projectRoot, "public", "uploads");
    fs.mkdirSync(publicDataDir, { recursive: true });
    fs.mkdirSync(publicUploadsDir, { recursive: true });

    const campus = this.getCampus();
    const tags = this.getAllTags();
    const settings = this.getSettings();
    const updatedAt = new Date().toISOString();

    fs.writeFileSync(path.join(publicDataDir, "campus.json"), JSON.stringify(campus, null, 2), "utf8");
    fs.writeFileSync(path.join(publicDataDir, "tags.json"), JSON.stringify(tags, null, 2), "utf8");
    fs.writeFileSync(path.join(publicDataDir, "settings.json"), JSON.stringify(settings, null, 2), "utf8");
    fs.writeFileSync(
      path.join(publicDataDir, "manifest.json"),
      JSON.stringify(
        {
          updatedAt,
          source: "git-build",
          buildingsCount: Array.isArray(campus?.buildings) ? campus.buildings.length : 0,
          tagsCount: tags.length,
        },
        null,
        2
      ),
      "utf8"
    );

    const uploadFiles = fs.existsSync(this.uploadsDir) ? fs.readdirSync(this.uploadsDir) : [];
    let copiedUploads = 0;
    for (const file of uploadFiles) {
      const src = path.join(this.uploadsDir, file);
      const dst = path.join(publicUploadsDir, file);
      if (fs.statSync(src).isFile()) {
        fs.copyFileSync(src, dst);
        copiedUploads += 1;
      }
    }

    return {
      ok: true,
      updatedAt,
      buildingsCount: Array.isArray(campus?.buildings) ? campus.buildings.length : 0,
      tagsCount: tags.length,
      copiedUploads,
    };
  }

  getAllLocalUploadBuffers() {
    const uploadFiles = fs.existsSync(this.uploadsDir) ? fs.readdirSync(this.uploadsDir) : [];
    const out = [];
    for (const file of uploadFiles) {
      const full = path.join(this.uploadsDir, file);
      if (fs.statSync(full).isFile()) {
        out.push({ filename: file, base64: fs.readFileSync(full).toString("base64") });
      }
    }
    return out;
  }

  deleteUploadedMedia(mediaId) {
    const row = this.db.prepare("SELECT filename FROM media_files WHERE id = ?").get(mediaId);
    if (row?.filename) {
      const full = path.join(this.uploadsDir, path.basename(row.filename));
      if (fs.existsSync(full)) {
        fs.unlinkSync(full);
      }
      this.db.prepare("DELETE FROM media_files WHERE id = ?").run(mediaId);
    }
    return { ok: true };
  }

  resolveUploadFile(reqFilename) {
    const clean = path.basename(reqFilename);
    const full = path.join(this.uploadsDir, clean);
    if (!fs.existsSync(full)) return null;
    const ext = path.extname(clean).toLowerCase();
    return {
      fullPath: full,
      mimeType: EXT_TO_MIME[ext] || "application/octet-stream",
    };
  }

  getDbInfo() {
    const stat = fs.existsSync(this.dbPath) ? fs.statSync(this.dbPath) : null;
    const uploadFiles = fs.existsSync(this.uploadsDir) ? fs.readdirSync(this.uploadsDir) : [];
    const tagCnt = this.db.prepare("SELECT COUNT(*) as cnt FROM tags").get()?.cnt ?? 0;
    const mediaCnt = this.db.prepare("SELECT COUNT(*) as cnt FROM media_files").get()?.cnt ?? 0;
    return {
      dbFile: "server-data/ucu-map.sqlite",
      uploadsFolder: "server-data/uploads",
      dbSizeBytes: stat?.size ?? 0,
      tagsCount: Number(tagCnt),
      mediaCount: Number(mediaCnt),
      uploadFileCount: uploadFiles.length,
    };
  }

  getBootstrap() {
    return {
      campus: this.getCampus(),
      tags: this.getAllTags(),
      settings: this.getSettings(),
      dbInfo: this.getDbInfo(),
    };
  }
}

export function readJsonBody(req, maxBytes = 35 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Upload exceeds 35 MB limit."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

export function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
}

/** Shared HTTP handler for both Vite dev middleware and standalone production preview server */
export async function handleApiAndUploads(req, res, store) {
  const urlObj = new URL(req.url || "/", "http://localhost");
  const pathname = urlObj.pathname;
  const isSecure =
    req.headers["x-forwarded-proto"] === "https" || Boolean(req.socket?.encrypted);
  const clientIp =
    String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    "local";

  // Serve persisted uploads from server-data/uploads/ (falls back to public/uploads/)
  if (pathname.startsWith("/uploads/") && req.method === "GET") {
    const filename = decodeURIComponent(pathname.slice("/uploads/".length));
    const resolved = store.resolveUploadFile(filename);
    if (!resolved) {
      return false; // Let Vite check public/uploads/ before returning 404
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", resolved.mimeType);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    fs.createReadStream(resolved.fullPath).pipe(res);
    return true;
  }

  if (!pathname.startsWith("/api/")) {
    return false;
  }

  const auth = verifyRequestAuth(req.headers.cookie || "");
  const authCfg = getAuthConfig();
  const ghCfg = getGithubSyncConfig();

  const requireAdmin = () => {
    if (!auth.authenticated) {
      sendJson(res, 401, { error: "Admin authentication required. Please sign in first." });
      return false;
    }
    return true;
  };

  try {
    // --- Authentication Routes ---
    if (pathname === "/api/auth/me" && req.method === "GET") {
      sendJson(res, 200, {
        authenticated: auth.authenticated,
        username: auth.username || null,
        configured: authCfg.configured,
      });
      return true;
    }

    if (pathname === "/api/auth/login" && req.method === "POST") {
      const rate = checkLoginRateLimit(clientIp);
      if (!rate.allowed) {
        res.setHeader("Retry-After", String(rate.retryAfterSec));
        sendJson(res, 429, {
          error: `Too many failed sign-in attempts. Please wait ${Math.ceil(rate.retryAfterSec / 60)} minute(s).`,
        });
        return true;
      }

      const body = await readJsonBody(req, 64 * 1024);
      const check = verifyAdminCredentials(body?.username, body?.password);
      if (!check.ok) {
        if (check.configured) {
          recordFailedLogin(clientIp);
          await new Promise((r) => setTimeout(r, 350));
        }
        sendJson(res, check.configured ? 401 : 503, { error: check.error });
        return true;
      }

      clearFailedLogin(clientIp);
      const token = createSessionToken(check.username);
      res.setHeader("Set-Cookie", buildSessionCookie(token, isSecure));
      sendJson(res, 200, {
        authenticated: true,
        username: check.username,
      });
      return true;
    }

    if (pathname === "/api/auth/logout" && req.method === "POST") {
      res.setHeader("Set-Cookie", buildClearSessionCookie(isSecure));
      sendJson(res, 200, { ok: true, authenticated: false });
      return true;
    }

    // --- Public Read Bootstrap ---
    if (pathname === "/api/bootstrap" && req.method === "GET") {
      const boot = store.getBootstrap();
      sendJson(res, 200, {
        campus: boot.campus,
        tags: boot.tags,
        settings: boot.settings,
        updatedAt: store.getLatestUpdatedAt(),
        dbInfo: auth.authenticated ? boot.dbInfo : null,
        storageMode: "sqlite",
        auth: {
          authenticated: auth.authenticated,
          username: auth.username || null,
          configured: authCfg.configured,
        },
        githubSyncConfigured: ghCfg.configured,
      });
      return true;
    }

    if (pathname === "/api/version" && req.method === "GET") {
      sendJson(res, 200, { updatedAt: store.getLatestUpdatedAt() });
      return true;
    }

    if (pathname === "/api/events" && req.method === "GET") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.write(`data: ${JSON.stringify({ type: "connected", updatedAt: store.getLatestUpdatedAt() })}\n\n`);
      store.sseClients.add(res);
      const keepAlive = setInterval(() => {
        try {
          res.write(": ping\n\n");
        } catch {
          clearInterval(keepAlive);
          store.sseClients.delete(res);
        }
      }, 25000);
      req.on("close", () => {
        clearInterval(keepAlive);
        store.sseClients.delete(res);
      });
      return true;
    }

    // --- Protected Admin Routes ---
    if (pathname === "/api/db-info" && req.method === "GET") {
      if (!requireAdmin()) return true;
      sendJson(res, 200, store.getDbInfo());
      return true;
    }

    if (pathname === "/api/campus" && req.method === "PUT") {
      if (!requireAdmin()) return true;
      const body = await readJsonBody(req);
      const saved = store.saveCampus(body);
      store.broadcastUpdate("campus", saved.updatedAt);
      sendJson(res, 200, saved);
      return true;
    }

    if (pathname === "/api/campus/reset" && req.method === "POST") {
      if (!requireAdmin()) return true;
      const fresh = store.resetCampus();
      store.broadcastUpdate("campus", store.getLatestUpdatedAt());
      sendJson(res, 200, fresh);
      return true;
    }

    if (pathname === "/api/tags" && req.method === "PUT") {
      if (!requireAdmin()) return true;
      const body = await readJsonBody(req);
      if (!Array.isArray(body)) {
        sendJson(res, 400, { error: "Expected an array of tags" });
        return true;
      }
      const saved = store.saveAllTags(body);
      store.broadcastUpdate("tags", saved.updatedAt);
      sendJson(res, 200, saved);
      return true;
    }

    if (pathname === "/api/settings" && req.method === "PUT") {
      if (!requireAdmin()) return true;
      const body = await readJsonBody(req);
      const saved = store.saveSettings(body);
      store.broadcastUpdate("settings", store.getLatestUpdatedAt());
      sendJson(res, 200, saved);
      return true;
    }

    if (pathname === "/api/upload" && req.method === "POST") {
      if (!requireAdmin()) return true;
      const body = await readJsonBody(req);
      const record = store.saveUploadedMedia(body);
      sendJson(res, 201, record);
      return true;
    }

    if (pathname.startsWith("/api/upload/") && req.method === "DELETE") {
      if (!requireAdmin()) return true;
      const mediaId = decodeURIComponent(pathname.slice("/api/upload/".length));
      sendJson(res, 200, store.deleteUploadedMedia(mediaId));
      return true;
    }

    if (pathname === "/api/sync-static" && req.method === "POST") {
      if (!requireAdmin()) return true;
      const result = store.syncToPublicStatic();
      sendJson(res, 200, result);
      return true;
    }

    if (pathname === "/api/publish-github" && req.method === "POST") {
      if (!requireAdmin()) return true;
      const staticResult = store.syncToPublicStatic();
      const result = await publishSnapshotToGithub({
        campus: store.getCampus(),
        tags: store.getAllTags(),
        settings: store.getSettings(),
        updatedAt: staticResult.updatedAt,
        extraUploads: store.getAllLocalUploadBuffers(),
      });
      sendJson(res, 200, result);
      return true;
    }

    sendJson(res, 404, { error: "API route not found" });
    return true;
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    return true;
  }
}
