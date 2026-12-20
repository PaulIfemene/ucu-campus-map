import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getStore } from "@netlify/blobs";
import {
  buildClearSessionCookie,
  buildSessionCookie,
  checkLoginRateLimit,
  clearFailedLogin,
  createSessionToken,
  getAuthConfig,
  recordFailedLogin,
  verifyAdminCredentials,
  verifyRequestAuth,
} from "../../server/auth.mjs";
import { getGithubSyncConfig, publishSnapshotToGithub } from "../../server/githubSync.mjs";

const DEFAULT_SETTINGS = {
  campusTitle: "Uganda Christian University Main Campus",
  heroHeadline: "Navigate Uganda Christian University",
  heroSubtitle:
    "Navigate the Mukono Main Campus with ease. Find lecture halls, administrative offices, sports courts, hostels, and walkways in interactive 3D.",
  domainLabel: "map.ucu.ac.ug",
  copyrightText: "© 2026 Uganda Christian University",
  baseLawnColor: "#5d8e3e",
  sunBrightness: 1.42,
  defaultCameraView: "3d",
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

function jsonResponse(status, data, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function normalizeApiPath(rawPathname) {
  if (rawPathname.startsWith("/.netlify/functions/api")) {
    const rest = rawPathname.slice("/.netlify/functions/api".length);
    return `/api${rest.startsWith("/") ? rest : `/${rest}`}`;
  }
  return rawPathname;
}

async function readStaticJson(filename, origin) {
  const candidates = [
    path.join(process.cwd(), "public", "data", filename),
    path.join(process.cwd(), "dist", "data", filename),
  ];
  for (const full of candidates) {
    if (fs.existsSync(full)) {
      return JSON.parse(fs.readFileSync(full, "utf8"));
    }
  }
  try {
    const res = await fetch(`${origin}/data/${filename}`);
    if (res.ok) return await res.json();
  } catch {
    // ignore
  }
  return null;
}

function parseTimestamp(iso) {
  const t = Date.parse(String(iso || ""));
  return Number.isFinite(t) ? t : 0;
}

async function loadEffectiveState(dataStore, origin) {
  const [staticCampus, staticTags, staticSettings, staticManifest] = await Promise.all([
    readStaticJson("campus.json", origin),
    readStaticJson("tags.json", origin),
    readStaticJson("settings.json", origin),
    readStaticJson("manifest.json", origin),
  ]);

  const staticTs = parseTimestamp(staticManifest?.updatedAt);
  let liveMeta = null;
  try {
    liveMeta = await dataStore.get("live-meta", { type: "json" });
  } catch {
    liveMeta = null;
  }
  const liveTs = parseTimestamp(liveMeta?.updatedAt);
  const useLive = liveTs > 0 && liveTs >= staticTs;

  let campus = staticCampus;
  let tags = Array.isArray(staticTags) ? staticTags : [];
  let settings = { ...DEFAULT_SETTINGS, ...(staticSettings || {}) };

  if (useLive) {
    const [liveCampus, liveTags, liveSettings] = await Promise.all([
      dataStore.get("live-campus", { type: "json" }).catch(() => null),
      dataStore.get("live-tags", { type: "json" }).catch(() => null),
      dataStore.get("live-settings", { type: "json" }).catch(() => null),
    ]);
    if (liveCampus) campus = liveCampus;
    if (Array.isArray(liveTags)) tags = liveTags;
    if (liveSettings) settings = { ...DEFAULT_SETTINGS, ...liveSettings };
  }

  return {
    campus,
    tags,
    settings,
    source: useLive ? "netlify-blobs" : "git-static",
    updatedAt: useLive ? liveMeta.updatedAt : staticManifest?.updatedAt || new Date().toISOString(),
  };
}

export default async function handler(req) {
  const urlObj = new URL(req.url);
  const pathname = normalizeApiPath(urlObj.pathname);
  const method = req.method.toUpperCase();
  const isSecure = urlObj.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  const clientIp =
    (req.headers.get("x-nf-client-connection-ip") ||
      req.headers.get("x-forwarded-for") ||
      "unknown")
      .split(",")[0]
      .trim();

  const auth = verifyRequestAuth(req.headers.get("cookie") || "");
  const authCfg = getAuthConfig();
  const ghCfg = getGithubSyncConfig();

  const requireAdmin = () => {
    if (!auth.authenticated) {
      return jsonResponse(401, { error: "Admin authentication required. Please sign in first." });
    }
    return null;
  };

  try {
    // --- Authentication Endpoints ---
    if (pathname === "/api/auth/me" && method === "GET") {
      return jsonResponse(200, {
        authenticated: auth.authenticated,
        username: auth.username || null,
        configured: authCfg.configured,
      });
    }

    if (pathname === "/api/auth/login" && method === "POST") {
      const rate = checkLoginRateLimit(clientIp);
      if (!rate.allowed) {
        return jsonResponse(
          429,
          {
            error: `Too many failed sign-in attempts. Please wait ${Math.ceil(rate.retryAfterSec / 60)} minute(s).`,
          },
          { "Retry-After": String(rate.retryAfterSec) }
        );
      }

      const body = await req.json().catch(() => ({}));
      const check = verifyAdminCredentials(body?.username, body?.password);
      if (!check.ok) {
        if (check.configured) {
          recordFailedLogin(clientIp);
          await new Promise((r) => setTimeout(r, 350));
        }
        return jsonResponse(check.configured ? 401 : 503, { error: check.error });
      }

      clearFailedLogin(clientIp);
      const token = createSessionToken(check.username);
      return jsonResponse(
        200,
        { authenticated: true, username: check.username },
        { "Set-Cookie": buildSessionCookie(token, isSecure) }
      );
    }

    if (pathname === "/api/auth/logout" && method === "POST") {
      return jsonResponse(
        200,
        { ok: true, authenticated: false },
        { "Set-Cookie": buildClearSessionCookie(isSecure) }
      );
    }

    const dataStore = getStore("ucu-campus-map");
    const uploadsStore = getStore("ucu-campus-uploads");

    const buildAdminDbInfo = async (state) => {
      const pendingUploads =
        (await dataStore.get("live-uploads-index", { type: "json" }).catch(() => [])) || [];
      return {
        dbFile: "Netlify Blobs (ucu-campus-map)",
        uploadsFolder: "Netlify Blobs + /uploads",
        dbSizeBytes: Buffer.byteLength(JSON.stringify(state.campus || {}), "utf8"),
        tagsCount: Array.isArray(state.tags) ? state.tags.length : 0,
        mediaCount: pendingUploads.length,
        uploadFileCount: pendingUploads.length,
        lastUpdatedAt: state.updatedAt,
        liveSource: state.source,
      };
    };

    // --- Public Read Bootstrap & Lightweight Live Version Check ---
    if (pathname === "/api/bootstrap" && method === "GET") {
      const state = await loadEffectiveState(dataStore, urlObj.origin);
      return jsonResponse(200, {
        campus: state.campus,
        tags: state.tags,
        settings: state.settings,
        updatedAt: state.updatedAt,
        dbInfo: auth.authenticated ? await buildAdminDbInfo(state) : null,
        storageMode: "netlify-blobs",
        auth: {
          authenticated: auth.authenticated,
          username: auth.username || null,
          configured: authCfg.configured,
        },
        githubSyncConfigured: ghCfg.configured,
      });
    }

    if (pathname === "/api/version" && method === "GET") {
      const state = await loadEffectiveState(dataStore, urlObj.origin);
      return jsonResponse(200, { updatedAt: state.updatedAt });
    }

    // --- Protected Admin Endpoints ---
    if (pathname === "/api/db-info" && method === "GET") {
      const unauth = requireAdmin();
      if (unauth) return unauth;
      const state = await loadEffectiveState(dataStore, urlObj.origin);
      return jsonResponse(200, await buildAdminDbInfo(state));
    }

    if (pathname === "/api/campus" && method === "PUT") {
      const unauth = requireAdmin();
      if (unauth) return unauth;
      const body = await req.json();
      const now = new Date().toISOString();
      await dataStore.setJSON("live-campus", body);
      await dataStore.setJSON("live-meta", { updatedAt: now, updatedBy: auth.username });
      return jsonResponse(200, { ok: true, updatedAt: now });
    }

    if (pathname === "/api/campus/reset" && method === "POST") {
      const unauth = requireAdmin();
      if (unauth) return unauth;
      const staticCampus = await readStaticJson("campus.json", urlObj.origin);
      const now = new Date().toISOString();
      await dataStore.setJSON("live-campus", staticCampus);
      await dataStore.setJSON("live-meta", { updatedAt: now, updatedBy: auth.username });
      return jsonResponse(200, staticCampus);
    }

    if (pathname === "/api/tags" && method === "PUT") {
      const unauth = requireAdmin();
      if (unauth) return unauth;
      const body = await req.json();
      if (!Array.isArray(body)) {
        return jsonResponse(400, { error: "Expected an array of tags" });
      }
      const now = new Date().toISOString();
      await dataStore.setJSON("live-tags", body);
      await dataStore.setJSON("live-meta", { updatedAt: now, updatedBy: auth.username });
      return jsonResponse(200, { ok: true, count: body.length, updatedAt: now });
    }

    if (pathname === "/api/settings" && method === "PUT") {
      const unauth = requireAdmin();
      if (unauth) return unauth;
      const body = await req.json();
      const state = await loadEffectiveState(dataStore, urlObj.origin);
      const merged = { ...state.settings, ...body };
      const now = new Date().toISOString();
      await dataStore.setJSON("live-settings", merged);
      await dataStore.setJSON("live-meta", { updatedAt: now, updatedBy: auth.username });
      return jsonResponse(200, merged);
    }

    if (pathname === "/api/upload" && method === "POST") {
      const unauth = requireAdmin();
      if (unauth) return unauth;
      const body = await req.json();
      const normalizedMime = String(body?.mimeType || "").toLowerCase().trim();
      if (!MIME_TO_EXT[normalizedMime]) {
        return jsonResponse(400, {
          error: "Unsupported image format. Please upload JPG, PNG, WebP, GIF, or AVIF.",
        });
      }

      const cleaned = String(body?.base64 || "").replace(/^data:[^;]+;base64,/, "");
      const buf = Buffer.from(cleaned, "base64");
      if (buf.length === 0 || buf.length > 5.5 * 1024 * 1024) {
        return jsonResponse(400, {
          error: "Image must be non-empty and under 5.5 MB for live web uploads.",
        });
      }

      const now = new Date().toISOString();
      const id = `media-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
      const ext = MIME_TO_EXT[normalizedMime];
      const safeKind = ["front", "photo", "panorama360"].includes(body?.kind)
        ? body.kind
        : "photo";
      const storedName = `${safeKind}_${id}${ext}`;

      await uploadsStore.set(storedName, buf, {
        metadata: {
          id,
          mimeType: normalizedMime,
          kind: safeKind,
          originalName: String(body?.filename || storedName),
          createdAt: now,
        },
      });

      const pending =
        (await dataStore.get("live-uploads-index", { type: "json" }).catch(() => [])) || [];
      pending.push({ id, filename: storedName, createdAt: now });
      await dataStore.setJSON("live-uploads-index", pending);
      await dataStore.setJSON("live-meta", { updatedAt: now, updatedBy: auth.username });

      return jsonResponse(201, {
        id,
        url: `/uploads/${storedName}`,
        kind: safeKind,
        caption: String(body?.caption || ""),
        originalName: String(body?.filename || storedName),
        createdAt: now,
      });
    }

    if (pathname.startsWith("/api/upload/") && method === "DELETE") {
      const unauth = requireAdmin();
      if (unauth) return unauth;
      const mediaId = decodeURIComponent(pathname.slice("/api/upload/".length));
      const pending =
        (await dataStore.get("live-uploads-index", { type: "json" }).catch(() => [])) || [];
      const found = pending.find((item) => item.id === mediaId);
      if (found?.filename) {
        await uploadsStore.delete(found.filename).catch(() => {});
      }
      await dataStore.setJSON(
        "live-uploads-index",
        pending.filter((item) => item.id !== mediaId)
      );
      return jsonResponse(200, { ok: true });
    }

    if (pathname === "/api/publish-github" && method === "POST") {
      const unauth = requireAdmin();
      if (unauth) return unauth;
      const state = await loadEffectiveState(dataStore, urlObj.origin);
      const pending =
        (await dataStore.get("live-uploads-index", { type: "json" }).catch(() => [])) || [];

      const extraUploads = [];
      for (const item of pending) {
        if (!item?.filename) continue;
        const ab = await uploadsStore.get(item.filename, { type: "arrayBuffer" }).catch(() => null);
        if (ab) {
          extraUploads.push({
            filename: item.filename,
            base64: Buffer.from(ab).toString("base64"),
          });
        }
      }

      const now = new Date().toISOString();
      const result = await publishSnapshotToGithub({
        campus: state.campus,
        tags: state.tags,
        settings: state.settings,
        updatedAt: now,
        extraUploads,
      });

      // Clear pending upload queue once committed into GitHub public/uploads/
      await dataStore.setJSON("live-uploads-index", []);
      await dataStore.setJSON("live-meta", { updatedAt: now, updatedBy: auth.username });
      return jsonResponse(200, result);
    }

    return jsonResponse(404, { error: "API route not found" });
  } catch (err) {
    return jsonResponse(500, {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
