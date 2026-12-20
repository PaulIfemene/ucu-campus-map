import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const SESSION_COOKIE_NAME = "ucu_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours
const MAX_FAILED_ATTEMPTS = 6;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

const failedLoginMap = new Map();

/**
 * Loads key=value pairs from a local .env file without overriding already-set
 * environment variables (so Netlify / CI env vars always take priority).
 */
export function loadLocalEnv(projectRoot) {
  if (!projectRoot) return;
  const envPath = path.join(projectRoot, ".env");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

export function hashPasswordScrypt(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

export function generateSessionSecret() {
  return crypto.randomBytes(32).toString("hex");
}

function timingSafeStringMatch(a, b) {
  const digestA = crypto.createHash("sha256").update(String(a)).digest();
  const digestB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function verifyPassword(plainPassword, storedSecret) {
  if (!plainPassword || !storedSecret) return false;
  if (storedSecret.startsWith("scrypt$")) {
    const parts = storedSecret.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    try {
      const expectedBuf = Buffer.from(expectedHex, "hex");
      const derivedBuf = crypto.scryptSync(String(plainPassword), salt, expectedBuf.length, {
        N: 16384,
        r: 8,
        p: 1,
      });
      if (derivedBuf.length !== expectedBuf.length) return false;
      return crypto.timingSafeEqual(derivedBuf, expectedBuf);
    } catch {
      return false;
    }
  }
  return timingSafeStringMatch(plainPassword, storedSecret);
}

export function getAuthConfig() {
  const username = (process.env.ADMIN_USERNAME || "").trim();
  const passwordSecret = (
    process.env.ADMIN_PASSWORD_HASH ||
    process.env.ADMIN_PASSWORD ||
    ""
  ).trim();
  const sessionSecret = (process.env.AUTH_SESSION_SECRET || "").trim();
  const isProduction = Boolean(
    process.env.NETLIFY || process.env.CONTEXT || process.env.NODE_ENV === "production"
  );
  const configured = Boolean(username && passwordSecret && sessionSecret.length >= 16);
  return { username, passwordSecret, sessionSecret, isProduction, configured };
}

export function verifyAdminCredentials(inputUsername, inputPassword) {
  const cfg = getAuthConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      configured: false,
      error:
        "Admin authentication is not configured yet. Set ADMIN_USERNAME, ADMIN_PASSWORD_HASH (or ADMIN_PASSWORD), and AUTH_SESSION_SECRET in environment variables.",
    };
  }

  const userOk = timingSafeStringMatch(
    String(inputUsername || "").trim().toLowerCase(),
    cfg.username.toLowerCase()
  );
  const passOk = verifyPassword(String(inputPassword || ""), cfg.passwordSecret);

  if (userOk && passOk) {
    return { ok: true, configured: true, username: cfg.username };
  }
  return { ok: false, configured: true, error: "Invalid admin username or password." };
}

function signPayload(payloadB64, secret) {
  return crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

export function createSessionToken(username) {
  const cfg = getAuthConfig();
  if (!cfg.sessionSecret) throw new Error("AUTH_SESSION_SECRET is missing");
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    u: username,
    r: "admin",
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(payloadB64, cfg.sessionSecret);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token) {
  const cfg = getAuthConfig();
  if (!cfg.configured || !token || typeof token !== "string") {
    return { authenticated: false };
  }
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return { authenticated: false };
  const payloadB64 = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!payloadB64 || !providedSig) return { authenticated: false };

  const expectedSig = signPayload(payloadB64, cfg.sessionSecret);
  const bufA = Buffer.from(providedSig, "utf8");
  const bufB = Buffer.from(expectedSig, "utf8");
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return { authenticated: false };
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload?.r !== "admin" || typeof payload.exp !== "number" || payload.exp <= nowSec) {
      return { authenticated: false };
    }
    return { authenticated: true, username: String(payload.u || cfg.username) };
  } catch {
    return { authenticated: false };
  }
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== "string") return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function verifyRequestAuth(cookieHeader) {
  const cookies = parseCookies(cookieHeader);
  return verifySessionToken(cookies[SESSION_COOKIE_NAME]);
}

export function buildSessionCookie(token, isSecure) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}

export function buildClearSessionCookie(isSecure) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}

export function checkLoginRateLimit(clientKey) {
  const key = String(clientKey || "unknown");
  const now = Date.now();
  const rec = failedLoginMap.get(key);
  if (!rec) return { allowed: true };
  if (now - rec.firstAttemptAt > LOCKOUT_WINDOW_MS) {
    failedLoginMap.delete(key);
    return { allowed: true };
  }
  if (rec.count >= MAX_FAILED_ATTEMPTS) {
    const retryAfterSec = Math.ceil((LOCKOUT_WINDOW_MS - (now - rec.firstAttemptAt)) / 1000);
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true };
}

export function recordFailedLogin(clientKey) {
  const key = String(clientKey || "unknown");
  const now = Date.now();
  const rec = failedLoginMap.get(key);
  if (!rec || now - rec.firstAttemptAt > LOCKOUT_WINDOW_MS) {
    failedLoginMap.set(key, { count: 1, firstAttemptAt: now });
  } else {
    rec.count += 1;
  }
}

export function clearFailedLogin(clientKey) {
  failedLoginMap.delete(String(clientKey || "unknown"));
}
