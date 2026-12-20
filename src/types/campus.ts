import type { MediaItem } from "./settings";
import type { TagType } from "./tags";

export type RoofType = "hipped" | "gabled" | "flat";

export type Point2D = [number, number];

export interface FloorNote {
  floor: number;
  label: string;
  note: string;
}

export interface BuildingFootprint {
  id: string;
  points: Point2D[];
  height: number;
  floors: number;
  roofType: RoofType;
  roofColor: string;
  frontSide?: number;
  name?: string;
  description?: string;
  type?: TagType;
  icon?: string;
  frontPhoto?: string; // Persistent /uploads/... URL or uploaded image data URL
  photos?: MediaItem[]; // Normal building photographs uploaded by admin
  panoramas?: MediaItem[]; // 360-degree equirectangular photos uploaded by admin
  floorNotes?: FloorNote[];
}

export interface RoadFeature {
  id: string;
  width: number;
  points: Point2D[];
  closed?: boolean;
}

export interface PolygonSurface {
  id: string;
  color: string;
  accent?: string;
  points: Point2D[];
}

export interface RunningTrackData {
  id: string;
  cx: number;
  cy: number;
  straightHalf: number;
  outerRadius: number;
  innerRadius: number;
  rotationDeg: number;
  trackColor: string;
  infieldColor: string;
}

export interface TreePoint {
  x: number;
  y: number;
  radius: number;
}

export interface CarProp {
  id: string;
  x: number;
  y: number;
  rotationDeg: number;
  color: string;
}

export interface HumanProp {
  id: string;
  x: number;
  y: number;
  rotationDeg: number;
  shirtColor: string;
}

export interface TrashBinProp {
  id: string;
  name: string;
  x: number;
  y: number;
}

export interface GateProp {
  id: string;
  name: string;
  x: number;
  y: number;
  rotationDeg: number;
  width?: number;
}

export interface WaterBody {
  id: string;
  name: string;
  points: Point2D[];
  waterColor?: string;
  deepColor?: string;
  bankColor?: string;
}

export interface CampusMeta {
  name: string;
  imageWidth: number;
  imageHeight: number;
  pixelScaleMeters: number;
  baseLawnColor: string;
}

export interface CampusData {
  meta: CampusMeta;
  boundary: Point2D[];
  buildings: BuildingFootprint[];
  roads: RoadFeature[];
  footpaths: RoadFeature[];
  parking: PolygonSurface[];
  runningTrack: RunningTrackData;
  sportsCourts: PolygonSurface[];
  bareEarth: PolygonSurface[];
  trees: TreePoint[];
  waterBodies?: WaterBody[];
  cars?: CarProp[];
  humans?: HumanProp[];
  trashBins?: TrashBinProp[];
  gates?: GateProp[];
}
