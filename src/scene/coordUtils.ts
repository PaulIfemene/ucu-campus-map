import * as THREE from "three";
import type { CampusMeta, Point2D } from "../types/campus";

export function pixelToWorld(px: number, py: number, meta: CampusMeta): { x: number; z: number } {
  return {
    x: px - meta.imageWidth / 2,
    z: py - meta.imageHeight / 2,
  };
}

export function worldToPixel(wx: number, wz: number, meta: CampusMeta): { x: number; y: number } {
  return {
    x: wx + meta.imageWidth / 2,
    y: wz + meta.imageHeight / 2,
  };
}

/**
 * Converts pixel polygon points into a THREE.Shape whose (x, y) coordinates map cleanly
 * onto world (x, z) after geometry.rotateX(-Math.PI / 2), with positive extrusion along +Y.
 */
export function createXzShape(points: Point2D[], meta: CampusMeta): THREE.Shape {
  const shape = new THREE.Shape();
  points.forEach(([px, py], i) => {
    const { x, z } = pixelToWorld(px, py, meta);
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();
  return shape;
}

/** Signed area in XZ plane (positive if clockwise in top-down screen pixel coords). */
export function polygonSignedAreaXZ(worldPts: Array<{ x: number; z: number }>): number {
  let area = 0;
  for (let i = 0; i < worldPts.length; i++) {
    const a = worldPts[i];
    const b = worldPts[(i + 1) % worldPts.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

/** Returns centroid in world XZ coordinates. */
export function polygonCentroidXZ(points: Point2D[], meta: CampusMeta): { x: number; z: number } {
  let sx = 0;
  let sz = 0;
  for (const [px, py] of points) {
    const w = pixelToWorld(px, py, meta);
    sx += w.x;
    sz += w.z;
  }
  const n = Math.max(1, points.length);
  return { x: sx / n, z: sz / n };
}

/**
 * Computes the midpoint, unit direction, length, and true OUTWARD horizontal normal
 * of edge `edgeIndex` of a polygon in world XZ coordinates.
 */
export function getEdgeGeometryXZ(
  points: Point2D[],
  edgeIndex: number,
  meta: CampusMeta
): {
  a: THREE.Vector3;
  b: THREE.Vector3;
  mid: THREE.Vector3;
  dir: THREE.Vector3;
  outwardNormal: THREE.Vector3;
  length: number;
} {
  const worldPts = points.map(([px, py]) => pixelToWorld(px, py, meta));
  const area = polygonSignedAreaXZ(worldPts);
  const idx = ((edgeIndex % worldPts.length) + worldPts.length) % worldPts.length;
  const pA = worldPts[idx];
  const pB = worldPts[(idx + 1) % worldPts.length];

  const dx = pB.x - pA.x;
  const dz = pB.z - pA.z;
  const len = Math.hypot(dx, dz) || 1;

  // For clockwise in pixel coords (area > 0), left-hand normal (+dz, -dx) points outward.
  // For counter-clockwise (area < 0), right-hand normal (-dz, +dx) points outward.
  const sign = area >= 0 ? 1 : -1;
  const nx = (sign * dz) / len;
  const nz = (sign * -dx) / len;

  const a = new THREE.Vector3(pA.x, 0, pA.z);
  const b = new THREE.Vector3(pB.x, 0, pB.z);
  const mid = new THREE.Vector3((pA.x + pB.x) * 0.5, 0, (pA.z + pB.z) * 0.5);
  const dir = new THREE.Vector3(dx / len, 0, dz / len);
  const outwardNormal = new THREE.Vector3(nx, 0, nz);

  return { a, b, mid, dir, outwardNormal, length: len };
}
