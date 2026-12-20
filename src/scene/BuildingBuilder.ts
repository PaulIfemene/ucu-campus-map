import * as THREE from "three";
import type { BuildingFootprint, CampusMeta } from "../types/campus";
import { createXzShape, getEdgeGeometryXZ, pixelToWorld } from "./coordUtils";

export interface BuildingObject {
  id: string;
  data: BuildingFootprint;
  group: THREE.Group;
  wallMaterials: THREE.MeshStandardMaterial[];
  roofMaterials: THREE.MeshStandardMaterial[];
  detailMaterials: THREE.MeshStandardMaterial[];
  aoMaterial: THREE.MeshBasicMaterial;
  edgeMaterials: THREE.LineBasicMaterial[];
  highlightRing: THREE.LineLoop;
  dispose: () => void;
}

// Shared subtle architectural roof-rib texture so roofs look illustrated and crisp (not blurry satellite pixels)
let cachedRoofTex: THREE.CanvasTexture | null = null;
function getRoofTexture(): THREE.CanvasTexture {
  if (cachedRoofTex) return cachedRoofTex;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 128, 128);
  // Delicate standing-seam / tile shading ribs
  for (let x = 0; x < 128; x += 8) {
    ctx.fillStyle = "rgba(0,0,0,0.065)";
    ctx.fillRect(x, 0, 2, 128);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(x + 2, 0, 1, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  cachedRoofTex = tex;
  return tex;
}

/**
 * Builds crisp hipped or gabled roof geometry for 4-corner rectangular/trapezoidal buildings,
 * matching the orientation of the longest axis, complete with overhanging eaves & gable end walls.
 */
function buildQuadPitchedRoof(
  building: BuildingFootprint,
  meta: CampusMeta,
  roofMat: THREE.MeshStandardMaterial,
  wallMat: THREE.MeshStandardMaterial,
  eaveMat: THREE.MeshStandardMaterial,
  edgeMat: THREE.LineBasicMaterial
): THREE.Group {
  const g = new THREE.Group();
  const pts = building.points.map(([px, py]) => pixelToWorld(px, py, meta));
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25;
  const cz = (pts[0].z + pts[1].z + pts[2].z + pts[3].z) * 0.25;

  // Expand corners outward slightly for clean architectural roof eaves overhang
  const overhang = 0.55;
  const eavePts = pts.map((p) => {
    const vx = p.x - cx;
    const vz = p.z - cz;
    const d = Math.hypot(vx, vz) || 1;
    return new THREE.Vector3(p.x + (vx / d) * overhang, building.height, p.z + (vz / d) * overhang);
  });

  // Determine long axis vs short axis
  const len01 = eavePts[0].distanceTo(eavePts[1]);
  const len12 = eavePts[1].distanceTo(eavePts[2]);
  const longAlong01 = len01 >= len12;

  // Re-index corners c0,c1,c2,c3 so c0->c1 and c3->c2 are the LONG eaves sides
  const c0 = longAlong01 ? eavePts[0] : eavePts[1];
  const c1 = longAlong01 ? eavePts[1] : eavePts[2];
  const c2 = longAlong01 ? eavePts[2] : eavePts[3];
  const c3 = longAlong01 ? eavePts[3] : eavePts[0];

  const longLen = (c0.distanceTo(c1) + c3.distanceTo(c2)) * 0.5;
  const shortLen = (c1.distanceTo(c2) + c0.distanceTo(c3)) * 0.5;
  const ridgeH = THREE.MathUtils.clamp(shortLen * 0.28, 1.35, 4.4);

  const midStart = new THREE.Vector3().addVectors(c0, c3).multiplyScalar(0.5);
  const midEnd = new THREE.Vector3().addVectors(c1, c2).multiplyScalar(0.5);
  const longDir = new THREE.Vector3().subVectors(midEnd, midStart).normalize();

  const isHipped = building.roofType === "hipped";
  const hipInset = isHipped ? Math.min(shortLen * 0.44, longLen * 0.34) : 0;

  const r0 = midStart.clone().addScaledVector(longDir, hipInset);
  r0.y = building.height + ridgeH;
  const r1 = midEnd.clone().addScaledVector(longDir, -hipInset);
  r1.y = building.height + ridgeH;

  // Build crisp non-indexed roof slopes for sharp flat-shaded architectural lighting
  const slopeVerts: number[] = [];
  const slopeUvs: number[] = [];
  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    // Ensure upward-facing winding (normal.y > 0)
    const ab = new THREE.Vector3().subVectors(b, a);
    const ac = new THREE.Vector3().subVectors(c, a);
    const cross = new THREE.Vector3().crossVectors(ab, ac);
    if (cross.y < 0) {
      slopeVerts.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
    } else {
      slopeVerts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
    slopeUvs.push(0, 0, 1, 0, 0.5, 1);
  };

  // Slope 1 (c0 -> c1 -> r1 -> r0)
  pushTri(c0, c1, r1);
  pushTri(c0, r1, r0);
  // Slope 2 (c2 -> c3 -> r0 -> r1)
  pushTri(c2, c3, r0);
  pushTri(c2, r0, r1);

  if (isHipped) {
    // Hip end triangles
    pushTri(c3, c0, r0);
    pushTri(c1, c2, r1);
  } else {
    // Gable end triangular wall fills (in wall plaster material!)
    const gableVerts: number[] = [];
    const pushGable = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
      gableVerts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    };
    pushGable(c3, c0, r0);
    pushGable(c1, c2, r1);
    const gableGeom = new THREE.BufferGeometry();
    gableGeom.setAttribute("position", new THREE.Float32BufferAttribute(gableVerts, 3));
    gableGeom.computeVertexNormals();
    const gableMatDouble = wallMat.clone();
    gableMatDouble.side = THREE.DoubleSide;
    const gableMesh = new THREE.Mesh(gableGeom, gableMatDouble);
    gableMesh.castShadow = true;
    gableMesh.receiveShadow = true;
    g.add(gableMesh);
  }

  const roofGeom = new THREE.BufferGeometry();
  roofGeom.setAttribute("position", new THREE.Float32BufferAttribute(slopeVerts, 3));
  roofGeom.setAttribute("uv", new THREE.Float32BufferAttribute(slopeUvs, 2));
  roofGeom.computeVertexNormals();

  const roofMesh = new THREE.Mesh(roofGeom, roofMat);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  g.add(roofMesh);

  // Crisp roof eaves & ridge lines
  const edges = new THREE.EdgesGeometry(roofGeom, 12);
  const edgeLines = new THREE.LineSegments(edges, edgeMat);
  edgeLines.position.y = 0.04;
  g.add(edgeLines);

  // Subtle crisp white fascia soffit rim right under eaves
  const fasciaShape = createXzShape(building.points, meta);
  const fasciaGeom = new THREE.ExtrudeGeometry(fasciaShape, {
    depth: 0.35,
    bevelEnabled: true,
    bevelSize: overhang * 0.9,
    bevelThickness: 0.14,
    bevelSegments: 1,
  });
  fasciaGeom.rotateX(-Math.PI / 2);
  const fasciaMesh = new THREE.Mesh(fasciaGeom, eaveMat);
  fasciaMesh.position.y = building.height - 0.28;
  fasciaMesh.castShadow = true;
  fasciaMesh.receiveShadow = true;
  g.add(fasciaMesh);

  return g;
}

/**
 * Builds crisp bevelled pitched roof or architectural parapet flat roof for complex L/U/C shapes or flat roofs.
 */
function buildPolygonRoof(
  building: BuildingFootprint,
  meta: CampusMeta,
  roofMat: THREE.MeshStandardMaterial,
  eaveMat: THREE.MeshStandardMaterial,
  edgeMat: THREE.LineBasicMaterial
): THREE.Group {
  const g = new THREE.Group();
  const shape = createXzShape(building.points, meta);

  if (building.roofType === "flat") {
    // Crisp parapet rim + slightly recessed flat deck
    const rimGeom = new THREE.ExtrudeGeometry(shape, {
      depth: 0.65,
      bevelEnabled: true,
      bevelSize: 0.22,
      bevelThickness: 0.12,
      bevelSegments: 1,
    });
    rimGeom.rotateX(-Math.PI / 2);
    const rimMesh = new THREE.Mesh(rimGeom, [roofMat, eaveMat]);
    rimMesh.position.y = building.height;
    rimMesh.castShadow = true;
    rimMesh.receiveShadow = true;
    g.add(rimMesh);

    const edges = new THREE.EdgesGeometry(rimGeom, 25);
    const edgeLines = new THREE.LineSegments(edges, edgeMat);
    edgeLines.position.y = building.height + 0.03;
    g.add(edgeLines);
    return g;
  }

  // Overhanging eave fascia + multi-faceted pitched bevel cap for complex U/L/C polygons
  const fasciaGeom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.35,
    bevelEnabled: true,
    bevelSize: 0.48,
    bevelThickness: 0.15,
    bevelSegments: 1,
  });
  fasciaGeom.rotateX(-Math.PI / 2);
  const fasciaMesh = new THREE.Mesh(fasciaGeom, eaveMat);
  fasciaMesh.position.y = building.height - 0.18;
  fasciaMesh.castShadow = true;
  fasciaMesh.receiveShadow = true;
  g.add(fasciaMesh);

  // Pitched bevel roof deck on top of fascia
  const roofH = THREE.MathUtils.clamp(building.floors * 0.8 + 0.9, 1.3, 2.8);
  const capGeom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.25,
    bevelEnabled: true,
    bevelSize: 0.38,
    bevelThickness: roofH,
    bevelSegments: 1,
  });
  capGeom.rotateX(-Math.PI / 2);
  const capMesh = new THREE.Mesh(capGeom, roofMat);
  capMesh.position.y = building.height + 0.12;
  capMesh.castShadow = true;
  capMesh.receiveShadow = true;
  g.add(capMesh);

  const edges = new THREE.EdgesGeometry(capGeom, 18);
  const edgeLines = new THREE.LineSegments(edges, edgeMat);
  edgeLines.position.y = building.height + 0.15;
  g.add(edgeLines);

  return g;
}

/**
 * Generates simple, crisp architectural windows across all floors and a ground-floor entrance door
 * on the building's front side, merged cleanly into minimal geometry.
 */
function buildWindowsAndDoors(
  building: BuildingFootprint,
  meta: CampusMeta,
  windowMat: THREE.MeshStandardMaterial,
  doorMat: THREE.MeshStandardMaterial,
  canopyMat: THREE.MeshStandardMaterial
): THREE.Group {
  const g = new THREE.Group();
  const n = building.points.length;
  const frontIdx = ((building.frontSide ?? 0) % n + n) % n;
  const floors = Math.max(1, Math.min(6, Math.round(building.floors || 1)));
  const floorH = building.height / floors;

  const winPositions: number[] = [];
  const winNormals: number[] = [];
  const winIndices: number[] = [];
  let vCursor = 0;

  const pushQuad = (
    center: THREE.Vector3,
    dir: THREE.Vector3,
    normal: THREE.Vector3,
    halfW: number,
    halfH: number
  ) => {
    const offset = normal.clone().multiplyScalar(0.14);
    const p0 = center.clone().add(offset).addScaledVector(dir, -halfW);
    p0.y -= halfH;
    const p1 = center.clone().add(offset).addScaledVector(dir, halfW);
    p1.y -= halfH;
    const p2 = center.clone().add(offset).addScaledVector(dir, halfW);
    p2.y += halfH;
    const p3 = center.clone().add(offset).addScaledVector(dir, -halfW);
    p3.y += halfH;

    for (const p of [p0, p1, p2, p3]) {
      winPositions.push(p.x, p.y, p.z);
      winNormals.push(normal.x, normal.y, normal.z);
    }

    // Ensure front-facing CCW winding strictly aligned with outward normal
    const e1 = new THREE.Vector3().subVectors(p1, p0);
    const e2 = new THREE.Vector3().subVectors(p2, p0);
    const faceCross = new THREE.Vector3().crossVectors(e1, e2);
    if (faceCross.dot(normal) >= 0) {
      winIndices.push(vCursor, vCursor + 1, vCursor + 2, vCursor, vCursor + 2, vCursor + 3);
    } else {
      winIndices.push(vCursor, vCursor + 2, vCursor + 1, vCursor, vCursor + 3, vCursor + 2);
    }
    vCursor += 4;
  };

  for (let i = 0; i < n; i++) {
    const edge = getEdgeGeometryXZ(building.points, i, meta);
    if (edge.length < 5.5) continue;

    const isFront = i === frontIdx;
    const spacing = 4.6;
    const margin = 2.2;
    const usable = edge.length - margin * 2;
    const cols = Math.max(1, Math.floor(usable / spacing) + 1);
    const winHalfW = Math.min(1.05, (usable / Math.max(1, cols)) * 0.28);
    const winHalfH = Math.min(0.85, floorH * 0.24);

    for (let fl = 0; fl < floors; fl++) {
      const yCenter = fl * floorH + floorH * 0.48;
      for (let c = 0; c < cols; c++) {
        const t = cols === 1 ? 0.5 : c / (cols - 1);
        const dist = margin + t * Math.max(0, usable);
        // Leave room for front entrance doorway at center of ground floor
        if (isFront && fl === 0 && Math.abs(dist - edge.length * 0.5) < 2.2) {
          continue;
        }
        const pos = edge.a.clone().addScaledVector(edge.dir, dist);
        pos.y = yCenter;
        pushQuad(pos, edge.dir, edge.outwardNormal, winHalfW, winHalfH);
      }
    }

    // Add ground-floor front entrance door + small crisp entry canopy on frontSide
    if (isFront) {
      const doorW = Math.min(2.2, edge.length * 0.22);
      const doorH = Math.min(2.3, floorH * 0.72);
      const doorGeom = new THREE.BoxGeometry(doorW, doorH, 0.26);
      const doorMesh = new THREE.Mesh(doorGeom, doorMat);
      doorMesh.position.set(
        edge.mid.x + edge.outwardNormal.x * 0.08,
        doorH * 0.5 + 0.1,
        edge.mid.z + edge.outwardNormal.z * 0.08
      );
      doorMesh.rotation.y = Math.atan2(edge.outwardNormal.x, edge.outwardNormal.z);
      g.add(doorMesh);

      const canopyGeom = new THREE.BoxGeometry(doorW + 1.0, 0.22, 1.0);
      const canopyMesh = new THREE.Mesh(canopyGeom, canopyMat);
      canopyMesh.position.set(
        edge.mid.x + edge.outwardNormal.x * 0.48,
        doorH + 0.22,
        edge.mid.z + edge.outwardNormal.z * 0.48
      );
      canopyMesh.rotation.y = doorMesh.rotation.y;
      canopyMesh.castShadow = true;
      g.add(canopyMesh);
    }
  }

  if (winPositions.length > 0) {
    const winGeom = new THREE.BufferGeometry();
    winGeom.setAttribute("position", new THREE.Float32BufferAttribute(winPositions, 3));
    winGeom.setAttribute("normal", new THREE.Float32BufferAttribute(winNormals, 3));
    winGeom.setIndex(winIndices);
    const winMesh = new THREE.Mesh(winGeom, windowMat);
    g.add(winMesh);
  }

  return g;
}

export function buildBuildingObject(building: BuildingFootprint, meta: CampusMeta): BuildingObject {
  const group = new THREE.Group();
  group.name = building.id;
  group.userData = { pickType: "building", buildingId: building.id };

  const shape = createXzShape(building.points, meta);

  // Subtle warm plaster wall colour with gentle tonal variety across buildings
  const hash = building.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const wallTones = ["#f4efe6", "#eee7dc", "#f1ece2", "#ebe5da"];
  const wallMat = new THREE.MeshStandardMaterial({
    color: wallTones[hash % wallTones.length],
    roughness: 0.88,
    metalness: 0.0,
    transparent: true,
    opacity: 1,
  });

  const roofColor = new THREE.Color(building.roofColor || "#c26c52");
  // Gently lift saturation/cleanliness slightly for illustrated architectural clarity
  roofColor.offsetHSL(0, 0.05, 0.03);
  const roofMat = new THREE.MeshStandardMaterial({
    color: roofColor,
    map: getRoofTexture(),
    roughness: 0.78,
    metalness: 0.04,
    flatShading: true,
    transparent: true,
    opacity: 1,
  });

  const eaveMat = new THREE.MeshStandardMaterial({
    color: "#f9f6f0",
    roughness: 0.85,
    transparent: true,
    opacity: 1,
  });

  const windowMat = new THREE.MeshStandardMaterial({
    color: "#2b4257",
    roughness: 0.32,
    metalness: 0.16,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 1,
  });

  const doorMat = new THREE.MeshStandardMaterial({
    color: "#3d2d25",
    roughness: 0.65,
    transparent: true,
    opacity: 1,
  });

  const canopyMat = new THREE.MeshStandardMaterial({
    color: "#dde2e8",
    roughness: 0.75,
    transparent: true,
    opacity: 1,
  });

  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x262930,
    transparent: true,
    opacity: 0.34,
  });

  // 1. Subtle ground AO contact shadow skirt
  const aoGeom = new THREE.ShapeGeometry(shape);
  aoGeom.rotateX(-Math.PI / 2);
  const aoMat = new THREE.MeshBasicMaterial({
    color: 0x162214,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  const aoMesh = new THREE.Mesh(aoGeom, aoMat);
  aoMesh.position.y = 0.36;
  group.add(aoMesh);

  // 2. Extruded Building Walls
  const wallGeom = new THREE.ExtrudeGeometry(shape, {
    depth: building.height,
    bevelEnabled: false,
  });
  wallGeom.rotateX(-Math.PI / 2);
  const wallMesh = new THREE.Mesh(wallGeom, wallMat);
  wallMesh.position.y = 0.1;
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  wallMesh.userData = { pickType: "building", buildingId: building.id };
  group.add(wallMesh);

  // Subtle vertical corner lines for architectural crispness
  const wallEdges = new THREE.LineSegments(new THREE.EdgesGeometry(wallGeom, 28), edgeMat);
  wallEdges.position.y = 0.1;
  group.add(wallEdges);

  // 3. Roof matching campus.png shape & roofType
  const roofGroup =
    building.points.length === 4 && building.roofType !== "flat"
      ? buildQuadPitchedRoof(building, meta, roofMat, wallMat, eaveMat, edgeMat)
      : buildPolygonRoof(building, meta, roofMat, eaveMat, edgeMat);

  roofGroup.traverse((child) => {
    child.userData = { pickType: "building", buildingId: building.id };
  });
  group.add(roofGroup);

  // 4. Windows & Ground-Floor Front Door
  const detailsGroup = buildWindowsAndDoors(building, meta, windowMat, doorMat, canopyMat);
  detailsGroup.traverse((child) => {
    child.userData = { pickType: "building", buildingId: building.id };
  });
  group.add(detailsGroup);

  // 5. Selection / Building-View Highlight Outline Ring (hidden unless selected)
  const ringPts = building.points.map(([px, py]) => {
    const w = pixelToWorld(px, py, meta);
    return new THREE.Vector3(w.x, 0.55, w.z);
  });
  const ringGeom = new THREE.BufferGeometry().setFromPoints(ringPts);
  const ringMat = new THREE.LineBasicMaterial({ color: 0xe91e63, linewidth: 2 });
  const highlightRing = new THREE.LineLoop(ringGeom, ringMat);
  highlightRing.visible = false;
  group.add(highlightRing);

  const wallMaterials = [wallMat, eaveMat];
  const roofMaterials = [roofMat];
  const detailMaterials = [windowMat, doorMat, canopyMat];
  const edgeMaterials = [edgeMat];

  const dispose = () => {
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) mat.forEach((mm) => mm.dispose());
      else if (mat) mat.dispose();
    });
  };

  return {
    id: building.id,
    data: building,
    group,
    wallMaterials,
    roofMaterials,
    detailMaterials,
    aoMaterial: aoMat,
    edgeMaterials,
    highlightRing,
    dispose,
  };
}
