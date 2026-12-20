import type { CampusData } from "../types/campus";
import {
  DEFAULT_GENERAL_SETTINGS,
  type AuthState,
  type DbStorageInfo,
  type GeneralSettings,
  type MediaItem,
  type StorageMode,
} from "../types/settings";
import type { CampusTag } from "../types/tags";

const LS_CAMPUS = "ucu_campus_data_v1";
const LS_TAGS = "ucu_campus_tags_v1";
const LS_SETTINGS = "ucu_campus_settings_v1";

export type SaveSyncStatus = "idle" | "saving" | "saved" | "error";

export interface BootstrapPayload {
  campus: CampusData;
  tags: CampusTag[];
  settings: GeneralSettings;
  updatedAt: string;
  dbInfo: DbStorageInfo | null;
  storageMode: StorageMode;
  auth: AuthState;
  githubSyncConfigured: boolean;
}

export const TAB_CLIENT_ID = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const liveChannel =
  typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("ucu-campus-live-sync") : null;

export function notifyOtherTabs(kind: "campus" | "tags" | "settings", updatedAt: string): void {
  try {
    liveChannel?.postMessage({ type: "sync", kind, updatedAt, sourceTabId: TAB_CLIENT_ID });
  } catch {
    // ignore
  }
}

export function subscribeOtherTabs(
  onUpdate: (msg: { kind: string; updatedAt: string }) => void
): () => void {
  if (!liveChannel) return () => {};
  const handler = (ev: MessageEvent) => {
    const d = ev.data;
    if (d && d.type === "sync" && d.sourceTabId !== TAB_CLIENT_ID) {
      onUpdate({ kind: String(d.kind || "all"), updatedAt: String(d.updatedAt || "") });
    }
  };
  liveChannel.addEventListener("message", handler);
  return () => liveChannel.removeEventListener("message", handler);
}

// ============================================================================
// SERIALIZED SINGLE-FLIGHT SAVE QUEUES (ZERO OUT-OF-ORDER OVERWRITES!)
// ============================================================================

type StatusListener = (status: SaveSyncStatus) => void;
const statusListeners = new Set<StatusListener>();
let currentSaveStatus: SaveSyncStatus = "idle";
let savedResetTimer: number | null = null;

function setSaveStatus(next: SaveSyncStatus) {
  currentSaveStatus = next;
  if (savedResetTimer !== null) {
    window.clearTimeout(savedResetTimer);
    savedResetTimer = null;
  }
  statusListeners.forEach((fn) => fn(next));
  if (next === "saved") {
    savedResetTimer = window.setTimeout(() => {
      if (currentSaveStatus === "saved") {
        currentSaveStatus = "idle";
        statusListeners.forEach((fn) => fn("idle"));
      }
    }, 2600);
  }
}

export function subscribeSaveStatus(fn: StatusListener): () => void {
  statusListeners.add(fn);
  fn(currentSaveStatus);
  return () => statusListeners.delete(fn);
}

interface SaveCallbacks {
  debounceMs?: number;
  onSaved?: (updatedAt: string) => void;
  onAuthError?: () => void;
  onError?: (err: Error) => void;
}

class SingleFlightQueue<T> {
  private endpoint: string;
  private kind: "campus" | "tags";
  private lsKey: string;
  private inFlight = false;
  private pendingData: T | null = null;
  private pendingCallbacks: SaveCallbacks | null = null;
  private debounceTimer: number | null = null;

  constructor(endpoint: string, kind: "campus" | "tags", lsKey: string) {
    this.endpoint = endpoint;
    this.kind = kind;
    this.lsKey = lsKey;

    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", () => this.flushKeepalive());
      window.addEventListener("beforeunload", () => this.flushKeepalive());
    }
  }

  public isBusy(): boolean {
    return this.inFlight || this.pendingData !== null || this.debounceTimer !== null;
  }

  public enqueue(data: T, opts: SaveCallbacks = {}): void {
    try {
      localStorage.setItem(this.lsKey, JSON.stringify(data));
    } catch {
      // ignore localStorage quota overflow
    }

    this.pendingData = data;
    this.pendingCallbacks = opts;
    setSaveStatus("saving");

    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    const delay = opts.debounceMs ?? 0;
    if (delay > 0) {
      this.debounceTimer = window.setTimeout(() => {
        this.debounceTimer = null;
        void this.pump();
      }, delay);
    } else {
      void this.pump();
    }
  }

  private async pump(): Promise<void> {
    if (this.inFlight || this.pendingData === null) return;
    this.inFlight = true;

    while (this.pendingData !== null) {
      const payload = this.pendingData;
      const cbs = this.pendingCallbacks || {};
      this.pendingData = null;

      try {
        const res = await fetch(this.endpoint, {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (res.status === 401) {
          this.pendingData = null;
          setSaveStatus("error");
          cbs.onAuthError?.();
          break;
        }
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.error || `Save failed (${res.status})`);
        }
        const json = await res.json().catch(() => ({}));
        const updatedAt = String(json.updatedAt || new Date().toISOString());
        notifyOtherTabs(this.kind, updatedAt);
        cbs.onSaved?.(updatedAt);
      } catch (err) {
        setSaveStatus("error");
        cbs.onError?.(err instanceof Error ? err : new Error(String(err)));
        break;
      }
    }

    this.inFlight = false;
    if (this.pendingData === null && currentSaveStatus === "saving") {
      setSaveStatus("saved");
    }
  }

  private flushKeepalive(): void {
    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.pendingData === null) return;
    const payload = this.pendingData;
    this.pendingData = null;
    try {
      void fetch(this.endpoint, {
        method: "PUT",
        credentials: "same-origin",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      // ignore unload error
    }
  }
}

const campusQueue = new SingleFlightQueue<CampusData>("/api/campus", "campus", LS_CAMPUS);
const tagsQueue = new SingleFlightQueue<CampusTag[]>("/api/tags", "tags", LS_TAGS);

export function enqueueCampusSave(data: CampusData, opts?: SaveCallbacks): void {
  campusQueue.enqueue(data, opts);
}

export function enqueueTagsSave(tags: CampusTag[], opts?: SaveCallbacks): void {
  tagsQueue.enqueue(tags, opts);
}

export function hasPendingLocalWrites(): boolean {
  return campusQueue.isBusy() || tagsQueue.isBusy();
}

function normalizeCampus(raw: CampusData): CampusData {
  return {
    ...raw,
    roads: Array.isArray(raw.roads) ? raw.roads : [],
    footpaths: Array.isArray(raw.footpaths) ? raw.footpaths : [],
    parking: Array.isArray(raw.parking) ? raw.parking : [],
    sportsCourts: Array.isArray(raw.sportsCourts) ? raw.sportsCourts : [],
    bareEarth: Array.isArray(raw.bareEarth) ? raw.bareEarth : [],
    trees: Array.isArray(raw.trees) ? raw.trees : [],
    waterBodies: Array.isArray(raw.waterBodies) ? raw.waterBodies : [],
    cars: Array.isArray(raw.cars) ? raw.cars : [],
    humans: Array.isArray(raw.humans) ? raw.humans : [],
    trashBins: Array.isArray(raw.trashBins) ? raw.trashBins : [],
    gates: Array.isArray(raw.gates) ? raw.gates : [],
  };
}

/** Loads persisted campus, tags, general settings, and verified auth status from backend API. */
export async function bootstrapAppData(): Promise<BootstrapPayload> {
  try {
    const res = await fetch("/api/bootstrap", {
      cache: "no-store",
      credentials: "same-origin",
    });
    const contentType = res.headers.get("content-type") || "";
    if (res.ok && contentType.includes("application/json")) {
      const data = await res.json();
      return {
        campus: normalizeCampus(data.campus as CampusData),
        tags: Array.isArray(data.tags) ? (data.tags as CampusTag[]) : [],
        settings: { ...DEFAULT_GENERAL_SETTINGS, ...(data.settings || {}) },
        updatedAt: String(data.updatedAt || new Date().toISOString()),
        dbInfo: data.dbInfo ?? null,
        storageMode: (data.storageMode as StorageMode) || "sqlite",
        auth: {
          authenticated: Boolean(data.auth?.authenticated),
          username: data.auth?.username ?? null,
          configured: data.auth?.configured !== false,
        },
        githubSyncConfigured: Boolean(data.githubSyncConfigured),
      };
    }
  } catch {
    // Static-only fallback below
  }

  const campus = normalizeCampus(
    (await (await fetch("/data/campus.json", { cache: "no-store" })).json()) as CampusData
  );

  let tags: CampusTag[] = [];
  try {
    const tRes = await fetch("/data/tags.json", { cache: "no-store" });
    if (tRes.ok) tags = (await tRes.json()) as CampusTag[];
  } catch {
    // ignore
  }

  let settings = { ...DEFAULT_GENERAL_SETTINGS };
  try {
    const sRes = await fetch("/data/settings.json", { cache: "no-store" });
    if (sRes.ok) {
      const ct = sRes.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        settings = { ...settings, ...(await sRes.json()) };
      }
    }
  } catch {
    // ignore
  }

  return {
    campus,
    tags,
    settings,
    updatedAt: "",
    dbInfo: null,
    storageMode: "local",
    auth: { authenticated: false, username: null, configured: false },
    githubSyncConfigured: false,
  };
}

export async function fetchLiveVersion(): Promise<string | null> {
  try {
    const res = await fetch("/api/version", { cache: "no-store", credentials: "same-origin" });
    const ct = res.headers.get("content-type") || "";
    if (res.ok && ct.includes("application/json")) {
      const data = await res.json();
      return typeof data.updatedAt === "string" ? data.updatedAt : null;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function loginAdmin(
  username: string,
  password: string
): Promise<{ ok: boolean; username?: string; error?: string }> {
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const ct = res.headers.get("content-type") || "";
    const data = ct.includes("application/json") ? await res.json() : {};
    if (!res.ok) {
      return { ok: false, error: data.error || `Sign-in failed (${res.status}).` };
    }
    return { ok: true, username: data.username };
  } catch {
    return {
      ok: false,
      error: "Authentication server is unavailable. Make sure the backend or Netlify Functions are running.",
    };
  }
}

export async function logoutAdmin(): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  } catch {
    // ignore
  }
}

export async function resetCampusServer(): Promise<CampusData> {
  localStorage.removeItem(LS_CAMPUS);
  const res = await fetch("/api/campus/reset", {
    method: "POST",
    credentials: "same-origin",
  });
  if (res.status === 401) {
    throw new Error("Admin session expired. Please sign in again.");
  }
  if (res.ok) {
    const fresh = normalizeCampus((await res.json()) as CampusData);
    notifyOtherTabs("campus", new Date().toISOString());
    return fresh;
  }
  const fallback = await fetch("/data/campus.json");
  return normalizeCampus((await fallback.json()) as CampusData);
}

export async function persistSettings(settings: GeneralSettings): Promise<GeneralSettings> {
  try {
    localStorage.setItem(LS_SETTINGS, JSON.stringify(settings));
  } catch {
    // ignore
  }
  setSaveStatus("saving");
  const res = await fetch("/api/settings", {
    method: "PUT",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  if (res.status === 401) {
    setSaveStatus("error");
    throw new Error("Admin session expired. Please sign in again.");
  }
  if (res.ok) {
    const saved = (await res.json()) as GeneralSettings;
    notifyOtherTabs("settings", new Date().toISOString());
    setSaveStatus("saved");
    return saved;
  }
  setSaveStatus("error");
  return settings;
}

export async function fetchDbInfo(): Promise<DbStorageInfo | null> {
  try {
    const res = await fetch("/api/db-info", { cache: "no-store", credentials: "same-origin" });
    const ct = res.headers.get("content-type") || "";
    if (res.ok && ct.includes("application/json")) {
      return (await res.json()) as DbStorageInfo;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function syncLocalStaticFiles(): Promise<{
  ok: boolean;
  tagsCount?: number;
  copiedUploads?: number;
  error?: string;
}> {
  const res = await fetch("/api/sync-static", {
    method: "POST",
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: data.error || "Sync failed" };
  return data;
}

export async function publishLiveToGithub(): Promise<{
  ok: boolean;
  commitSha?: string;
  repo?: string;
  branch?: string;
  filesCommitted?: number;
  error?: string;
}> {
  const res = await fetch("/api/publish-github", {
    method: "POST",
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: data.error || "GitHub publish failed" };
  return data;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

async function optimizeImageForUpload(
  file: File,
  kind: "front" | "photo" | "panorama360"
): Promise<{ dataUrl: string; mimeType: string }> {
  const maxDim = kind === "panorama360" ? 3840 : 1920;
  const maxRawBytes = 2.6 * 1024 * 1024;

  if (file.size <= maxRawBytes && file.type !== "image/bmp") {
    return {
      dataUrl: await fileToBase64(file),
      mimeType: file.type || "image/jpeg",
    };
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        let { naturalWidth: w, naturalHeight: h } = img;
        if (w > maxDim || h > maxDim) {
          const scale = maxDim / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, w);
        canvas.height = Math.max(1, h);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas context unavailable");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
        URL.revokeObjectURL(objectUrl);
        resolve({ dataUrl, mimeType: "image/jpeg" });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      fileToBase64(file)
        .then((dataUrl) => resolve({ dataUrl, mimeType: file.type || "image/jpeg" }))
        .catch(reject);
    };
    img.src = objectUrl;
  });
}

export async function uploadMediaFile(params: {
  file: File;
  kind: "front" | "photo" | "panorama360";
  targetType: "building" | "tag";
  targetId: string;
  caption?: string;
}): Promise<MediaItem> {
  const { dataUrl, mimeType } = await optimizeImageForUpload(params.file, params.kind);
  const res = await fetch("/api/upload", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: params.file.name,
      mimeType,
      base64: dataUrl,
      kind: params.kind,
      targetType: params.targetType,
      targetId: params.targetId,
      caption: params.caption ?? "",
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    throw new Error("Admin authentication required to upload images.");
  }
  if (!res.ok) {
    throw new Error(data.error || `Image upload failed (${res.status}).`);
  }
  return data as MediaItem;
}

export async function deleteMediaFile(mediaId: string): Promise<void> {
  await fetch(`/api/upload/${encodeURIComponent(mediaId)}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
}
