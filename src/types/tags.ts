import type { MediaItem } from "./settings";

export type TagType =
  | "Admin block"
  | "Lecture block"
  | "Office"
  | "Library"
  | "Hall"
  | "Church/Chapel"
  | "Canteen"
  | "Washroom"
  | "Chill spot"
  | "Wi-Fi zone"
  | "Parking"
  | "Sports"
  | "Gym"
  | "Police/Security"
  | "Bin"
  | "Other"
  | "";

export type AppMode = "viewer" | "admin";

export interface CampusTag {
  id: string;
  name: string;
  description: string;
  type: TagType;
  icon: string;
  x: number; // pixel coordinate X (0..imageWidth)
  y: number; // pixel coordinate Y (0..imageHeight)
  buildingId?: string;
  coverPhoto?: string;
  photos?: MediaItem[];
  panoramas?: MediaItem[];
}

export interface TagTypeMeta {
  type: Exclude<TagType, "">;
  icon: string;
  color: string;
}

export const TAG_TYPES: TagTypeMeta[] = [
  { type: "Admin block", icon: "landmark", color: "#c2185b" },
  { type: "Lecture block", icon: "graduation-cap", color: "#005ca9" },
  { type: "Office", icon: "briefcase", color: "#3b5998" },
  { type: "Library", icon: "book-open", color: "#6d28d9" },
  { type: "Hall", icon: "building-2", color: "#0f766e" },
  { type: "Church/Chapel", icon: "church", color: "#9333ea" },
  { type: "Canteen", icon: "utensils", color: "#d97706" },
  { type: "Washroom", icon: "bath", color: "#0284c7" },
  { type: "Chill spot", icon: "trees", color: "#15803d" },
  { type: "Wi-Fi zone", icon: "wifi", color: "#2563eb" },
  { type: "Parking", icon: "car", color: "#475569" },
  { type: "Sports", icon: "trophy", color: "#dc2626" },
  { type: "Gym", icon: "dumbbell", color: "#ea580c" },
  { type: "Police/Security", icon: "shield", color: "#1e3a8a" },
  { type: "Bin", icon: "trash-2", color: "#4d7c0f" },
  { type: "Other", icon: "map-pin", color: "#64748b" },
];

export function getTagTypeMeta(type: TagType): { icon: string; color: string } {
  const found = TAG_TYPES.find((t) => t.type === type);
  return found ?? { icon: "map-pin", color: "#e91e63" };
}
