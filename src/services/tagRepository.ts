import type { CampusTag } from "../types/tags";

const TAGS_STORAGE_KEY = "ucu_campus_tags_v1";

export async function loadTags(): Promise<CampusTag[]> {
  try {
    const saved = localStorage.getItem(TAGS_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as CampusTag[];
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Fall back to published data/tags.json
  }

  try {
    const res = await fetch("/data/tags.json");
    if (res.ok) {
      const seeded = (await res.json()) as CampusTag[];
      if (Array.isArray(seeded)) {
        saveTagsLocal(seeded);
        return seeded;
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveTagsLocal(tags: CampusTag[]): void {
  try {
    localStorage.setItem(TAGS_STORAGE_KEY, JSON.stringify(tags));
  } catch {
    // ignore storage errors
  }
}

export function exportTagsJson(tags: CampusTag[]): void {
  const blob = new Blob([JSON.stringify(tags, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "tags.json";
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedTags(rawText: string): CampusTag[] {
  const parsed = JSON.parse(rawText);
  if (!Array.isArray(parsed)) {
    throw new Error("Expected a JSON array of tag objects.");
  }
  return parsed.map((item, idx) => ({
    id: typeof item.id === "string" && item.id ? item.id : `tag-import-${Date.now()}-${idx}`,
    name: String(item.name ?? "Untitled Place"),
    description: String(item.description ?? ""),
    type: (item.type ?? "") as CampusTag["type"],
    icon: typeof item.icon === "string" ? item.icon : "map-pin",
    x: Number(item.x) || 512,
    y: Number(item.y) || 256,
    buildingId: typeof item.buildingId === "string" ? item.buildingId : undefined,
  }));
}
