import type { CampusData, Point2D, RoadFeature } from "../types/campus";

export function pointInPolygon2D(px: number, py: number, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distanceToSegment2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { dist: number; projX: number; projY: number; angleDeg: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 1e-6) {
    t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  }
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const dist = Math.hypot(px - projX, py - projY);
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  return { dist, projX, projY, angleDeg };
}

export function findNearestRoadMatch(
  px: number,
  py: number,
  features: RoadFeature[]
): {
  feature: RoadFeature;
  dist: number;
  effectiveHalfWidth: number;
  projX: number;
  projY: number;
  angleDeg: number;
} | null {
  let best: {
    feature: RoadFeature;
    dist: number;
    effectiveHalfWidth: number;
    projX: number;
    projY: number;
    angleDeg: number;
  } | null = null;

  for (const feat of features) {
    const pts = feat.points;
    if (pts.length < 2) continue;
    const segCount = feat.closed ? pts.length : pts.length - 1;
    const effHalfW = Math.max(feat.width * 1.28, 10.5) * 0.5;
    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const res = distanceToSegment2D(px, py, a[0], a[1], b[0], b[1]);
      if (!best || res.dist < best.dist) {
        best = {
          feature: feat,
          dist: res.dist,
          effectiveHalfWidth: effHalfW,
          projX: res.projX,
          projY: res.projY,
          angleDeg: res.angleDeg,
        };
      }
    }
  }
  return best;
}

/**
 * Validates and snaps a Car placement strictly onto a campus road or parking lot,
 * automatically aligning its heading parallel to the road lane when placed on a road.
 */
export function resolveCarPlacement(
  px: number,
  py: number,
  campus: CampusData,
  fallbackRotationDeg = 0
): { allowed: true; x: number; y: number; rotationDeg: number; surface: "road" | "parking" } | { allowed: false } {
  // 1. Direct parking lot check
  for (const lot of campus.parking) {
    if (pointInPolygon2D(px, py, lot.points)) {
      return {
        allowed: true,
        x: Math.round(px * 10) / 10,
        y: Math.round(py * 10) / 10,
        rotationDeg: fallbackRotationDeg,
        surface: "parking",
      };
    }
  }

  // 2. Road check (or gentle snap within 9px of a road curb)
  const nearest = findNearestRoadMatch(px, py, campus.roads);
  if (nearest && nearest.dist <= nearest.effectiveHalfWidth + 9) {
    // Keep slightly offset into a lane if clicked near the edge, or snap cleanly onto the road
    const snapX = nearest.dist <= nearest.effectiveHalfWidth ? px : nearest.projX;
    const snapY = nearest.dist <= nearest.effectiveHalfWidth ? py : nearest.projY;
    return {
      allowed: true,
      x: Math.round(snapX * 10) / 10,
      y: Math.round(snapY * 10) / 10,
      rotationDeg: Math.round(nearest.angleDeg),
      surface: "road",
    };
  }

  return { allowed: false };
}

/** Suggests a smart perpendicular angle when placing a Campus Gate across a road. */
export function suggestGateAngle(px: number, py: number, campus: CampusData, fallbackDeg = 0): number {
  const nearest = findNearestRoadMatch(px, py, campus.roads);
  if (nearest && nearest.dist <= nearest.effectiveHalfWidth + 18) {
    return Math.round((nearest.angleDeg + 90 + 360) % 360);
  }
  return fallbackDeg;
}
