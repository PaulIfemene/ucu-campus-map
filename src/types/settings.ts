export interface MediaItem {
  id: string;
  url: string;
  kind: "front" | "photo" | "panorama360";
  caption: string;
  originalName: string;
  createdAt: string;
}

export interface GeneralSettings {
  campusTitle: string;
  heroHeadline: string;
  heroSubtitle: string;
  domainLabel: string;
  copyrightText: string;
  baseLawnColor: string;
  sunBrightness: number;
  defaultCameraView: "3d" | "top";
  showFloatingTags: boolean;
  enableShadows: boolean;
}

export interface DbStorageInfo {
  dbFile: string;
  uploadsFolder: string;
  dbSizeBytes: number;
  tagsCount: number;
  mediaCount: number;
  uploadFileCount: number;
  lastUpdatedAt?: string;
  liveSource?: string;
}

export interface AuthState {
  authenticated: boolean;
  username: string | null;
  configured: boolean;
}

export type StorageMode = "sqlite" | "netlify-blobs" | "local";

export const DEFAULT_GENERAL_SETTINGS: GeneralSettings = {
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
