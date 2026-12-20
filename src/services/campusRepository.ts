import type { CampusData } from "../types/campus";

const CAMPUS_STORAGE_KEY = "ucu_campus_data_v1";

export async function loadCampusData(): Promise<CampusData> {
  try {
    const saved = localStorage.getItem(CAMPUS_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as CampusData;
      if (parsed?.meta?.imageWidth && Array.isArray(parsed.buildings)) {
        return parsed;
      }
    }
  } catch {
    // Fall through to bundled campus.json
  }
  const res = await fetch("/data/campus.json");
  if (!res.ok) {
    throw new Error(`Failed to load /data/campus.json (${res.status})`);
  }
  return (await res.json()) as CampusData;
}

export function saveCampusDataLocal(data: CampusData): void {
  try {
    localStorage.setItem(CAMPUS_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Quota exceeded (e.g. very large photo); caller can still export JSON
  }
}

export async function resetCampusDataToDefault(): Promise<CampusData> {
  localStorage.removeItem(CAMPUS_STORAGE_KEY);
  const res = await fetch("/data/campus.json");
  return (await res.json()) as CampusData;
}

export function exportCampusJson(data: CampusData): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "campus.json";
  a.click();
  URL.revokeObjectURL(url);
}
