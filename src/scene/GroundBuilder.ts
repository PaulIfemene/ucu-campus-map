import * as THREE from "three";
import type { CampusData, CampusMeta, Point2D, RoadFeature, WaterBody } from "../types/campus";
import { createXzShape, pixelToWorld } from "./coordUtils";
import { distanceToSegment2D, pointInPolygon2D } from "./roadSnapUtils";

export interface GroundBuildResult {
  group: THREE.Group;
  groundPickMesh: THREE.Mesh;
  roadsPickGroup: THREE.Group;
  footpathsPickGroup: THREE.Group;
  lawnMaterial: THREE.MeshStandardMaterial;
  compareMesh: THREE.Mesh;
  compareMaterial: THREE.MeshBasicMaterial;
  illustratedSurfaces: THREE.Group;
  setGrassTuftsOpacity: (alpha: number) => void;
  dispose: () => void;
}

/**
 * Generates a high-craft seamless illustrated grass color texture + micro-bump map
 * so the campus lawn looks lush, sunlit, and alive rather than a flat smooth floor.
 * Centered near high-value neutral greens so lawnMaterial.color still tints cleanly!
 */
function createLivelyGrassTextures(): {
  colorTex: THREE.CanvasTexture;
  bumpTex: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext("2d")!;

  // Warm bright neutral base (multiplied by lawnMaterial.color e.g. #5d8e3e)
  ctx.fillStyle = "#e7f1df";
  ctx.fillRect(0, 0, size, size);

  // Deterministic PRNG for consistent organic meadow texture across reloads
  let seed = 133742;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Subtle soft organic meadow color patches (sunlit olive vs deeper emerald pockets)
  for (let i = 0; i < 110; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 28 + rand() * 68;
    const warm = rand() > 0.48;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    if (warm) {
      grad.addColorStop(0, "rgba(255, 255, 224, 0.22)");
      grad.addColorStop(1, "rgba(255, 255, 224, 0)");
    } else {
      grad.addColorStop(0, "rgba(154, 194, 140, 0.24)");
      grad.addColorStop(1, "rgba(154, 194, 140, 0)");
    }
    ctx.fillStyle = grad;
    // Tile wrap across edges for seamless repetition
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 2. Delicate campus lawn mowing stripes (very soft diagonal bands)
  ctx.save();
  ctx.translate(size * 0.5, size * 0.5);
  ctx.rotate(-Math.PI / 6);
  const stripeW = 32;
  for (let sx = -size * 1.5; sx < size * 1.5; sx += stripeW * 2) {
    ctx.fillStyle = "rgba(255, 255, 245, 0.085)";
    ctx.fillRect(sx, -size * 1.5, stripeW, size * 3);
  }
  ctx.restore();

  // 3. Crisp micro grass blades & soft foliage stippling
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 2.2 + rand() * 4.5;
    const angle = -Math.PI * 0.5 + (rand() - 0.5) * 0.9;
    const bright = rand();
    if (bright > 0.65) {
      ctx.strokeStyle = "rgba(255, 255, 232, 0.26)";
    } else if (bright > 0.28) {
      ctx.strokeStyle = "rgba(182, 214, 162, 0.24)";
    } else {
      ctx.strokeStyle = "rgba(130, 168, 118, 0.24)";
    }
    ctx.lineWidth = 0.8 + rand() * 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }

  // 4. Tiny occasional sunlit clover & wildflower highlights
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.3 ? "rgba(248, 255, 224, 0.34)" : "rgba(255, 246, 194, 0.28)";
    ctx.beginPath();
    ctx.arc(x, y, 0.9 + rand() * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  // ExtrudeGeometry top UVs are in world units (~1024 wide) -> tile every ~64 units
  colorTex.repeat.set(0.016, 0.016);
  colorTex.anisotropy = 8;

  // Matching soft micro-bump texture so directional sunlight reveals lively lawn grain
  const bumpSize = 256;
  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = bumpSize;
  bumpCanvas.height = bumpSize;
  const bctx = bumpCanvas.getContext("2d")!;
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, bumpSize, bumpSize);
  for (let i = 0; i < 2400; i++) {
    const x = rand() * bumpSize;
    const y = rand() * bumpSize;
    const v = Math.floor(96 + rand() * 64);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, 1.8, 2.8);
  }

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.repeat.set(0.022, 0.022);

  return { colorTex, bumpTex };
}

/**
 * Creates a single InstancedMesh of ~650 tiny stylised 3D grass tufts scattered naturally
 * across open lawns (avoiding buildings, roads, footpaths, parking, courts, and running track).
 */
function buildInstancedGrassTufts(campus: CampusData): {
  mesh: THREE.InstancedMesh | null;
  material: THREE.MeshStandardMaterial | null;
} {
  // Build a lightweight 3-blade crossed grass tuft (3 triangles -> 9 vertices!)
  const positions: number[] = [];
  const normals: number[] = [];
  const bladeCount = 3;
  for (let b = 0; b < bladeCount; b++) {
    const angle = (b * Math.PI) / bladeCount + 0.25;
    const halfW = 0.55;
    const h = 1.45 + (b % 2) * 0.35;
    const cx = Math.cos(angle) * halfW;
    const cz = Math.sin(angle) * halfW;
    const tipLeanX = Math.cos(angle + 1.1) * 0.25;
    const tipLeanZ = Math.sin(angle + 1.1) * 0.25;

    positions.push(-cx, 0, -cz, cx, 0, cz, tipLeanX, h, tipLeanZ);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 1,
  });

  // Precompute bounding boxes for quick building exclusion
  const bldgBoxes = campus.buildings.map((b) => {
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const [px, py] of b.points) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    return { minX: minX - 4, maxX: maxX + 4, minY: minY - 4, maxY: maxY + 4, poly: b.points };
  });

  const isOnOpenLawn = (px: number, py: number): boolean => {
    if (!pointInPolygon2D(px, py, campus.boundary)) return false;

    for (const bb of bldgBoxes) {
      if (px >= bb.minX && px <= bb.maxX && py >= bb.minY && py <= bb.maxY) {
        if (pointInPolygon2D(px, py, bb.poly)) return false;
      }
    }
    for (const lot of campus.parking) {
      if (pointInPolygon2D(px, py, lot.points)) return false;
    }
    for (const court of campus.sportsCourts) {
      if (pointInPolygon2D(px, py, court.points)) return false;
    }
    for (const bare of campus.bareEarth) {
      if (pointInPolygon2D(px, py, bare.points)) return false;
    }
    for (const water of campus.waterBodies ?? []) {
      if (pointInPolygon2D(px, py, water.points)) return false;
    }

    // Running track exclusion
    const tr = campus.runningTrack;
    if (tr) {
      const dx = px - tr.cx;
      const dy = py - tr.cy;
      if (Math.hypot(dx, dy) < tr.straightHalf + tr.outerRadius + 4) return false;
    }

    // Road & footpath exclusion
    for (const r of campus.roads) {
      const halfW = Math.max(r.width * 1.28, 10.5) * 0.5 + 3.2;
      const count = r.closed ? r.points.length : r.points.length - 1;
      for (let i = 0; i < count; i++) {
        const a = r.points[i];
        const b = r.points[(i + 1) % r.points.length];
        if (distanceToSegment2D(px, py, a[0], a[1], b[0], b[1]).dist < halfW) return false;
      }
    }
    for (const f of campus.footpaths) {
      const halfW = Math.min(Math.max(f.width, 2.8), 6.5) * 0.5 + 2.2;
      const count = f.closed ? f.points.length : f.points.length - 1;
      for (let i = 0; i < count; i++) {
        const a = f.points[i];
        const b = f.points[(i + 1) % f.points.length];
        if (distanceToSegment2D(px, py, a[0], a[1], b[0], b[1]).dist < halfW) return false;
      }
    }

    return true;
  };

  let seed = 987654;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const placements: Array<{ x: number; z: number; scale: number; rot: number; colorIdx: number }> = [];
  const W = campus.meta.imageWidth;
  const H = campus.meta.imageHeight;
  let attempts = 0;
  const targetCount = 680;

  while (placements.length < targetCount && attempts < 5200) {
    attempts += 1;
    const px = 12 + rand() * (W - 24);
    const py = 12 + rand() * (H - 24);
    if (!isOnOpenLawn(px, py)) continue;
    const w = pixelToWorld(px, py, campus.meta);
    placements.push({
      x: w.x,
      z: w.z,
      scale: 0.75 + rand() * 0.85,
      rot: rand() * Math.PI * 2,
      colorIdx: Math.floor(rand() * 5),
    });
  }

  if (placements.length === 0) {
    geom.dispose();
    material.dispose();
    return { mesh: null, material: null };
  }

  const inst = new THREE.InstancedMesh(geom, material, placements.length);
  inst.name = "lawn-grass-tufts";
  inst.receiveShadow = true;

  const palette = [
    new THREE.Color("#6ba043"),
    new THREE.Color("#5a8f3a"),
    new THREE.Color("#79ae4d"),
    new THREE.Color("#4f8133"),
    new THREE.Color("#88b755"),
  ];
  const dummy = new THREE.Object3D();

  placements.forEach((p, idx) => {
    dummy.position.set(p.x, 0.04, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.set(p.scale, p.scale, p.scale);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
    inst.setColorAt(idx, palette[p.colorIdx]);
  });

  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;

  return { mesh: inst, material };
}

function createFlatPolygonMesh(
  points: Point2D[],
  meta: CampusMeta,
  color: string,
  y: number,
  roughness = 0.92
): THREE.Mesh {
  const shape = createXzShape(points, meta);
  const geom = new THREE.ShapeGeometry(shape);
  geom.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds crisp roads (wider asphalt with curb shoulders + dashed white center dividing line)
 * or narrower clean walk paths (warm sandstone paving, no center line).
 * Every segment carries userData so Admin can click any road or walk path to erase it.
 */
function buildRoadOrPathGroup(
  features: RoadFeature[],
  meta: CampusMeta,
  options: {
    kind: "road" | "footpath";
    fillColor: string;
    curbColor: string | null;
    y: number;
    drawCenterLine: boolean;
  }
): THREE.Group {
  const group = new THREE.Group();
  group.name = options.kind === "road" ? "campus-roads" : "campus-footpaths";

  const fillMat = new THREE.MeshStandardMaterial({
    color: options.fillColor,
    roughness: options.kind === "road" ? 0.88 : 0.92,
    metalness: 0.0,
  });
  const curbMat = options.curbColor
    ? new THREE.MeshStandardMaterial({
        color: options.curbColor,
        roughness: 0.92,
        metalness: 0.0,
      })
    : null;
  const centerLineMat = options.drawCenterLine
    ? new THREE.MeshBasicMaterial({
        color: 0xf8fafc,
        transparent: true,
        opacity: 0.9,
      })
    : null;

  for (const feat of features) {
    const pts = feat.points.map(([px, py]) => pixelToWorld(px, py, meta));
    if (pts.length < 2) continue;

    const featGroup = new THREE.Group();
    const count = feat.closed ? pts.length : pts.length - 1;

    // Make main roads clearly wider with a center line, and walk paths distinctly narrower
    const visualWidth =
      options.kind === "road"
        ? Math.max(feat.width * 1.28, 10.5)
        : Math.min(Math.max(feat.width, 2.8), 6.5);
    const halfW = visualWidth * 0.5;
    const curbExtra = options.kind === "road" ? 2.1 : 0.7;

    const pickUserData = {
      pickType: options.kind,
      roadId: feat.id,
    };

    for (let i = 0; i < count; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const rotY = -Math.atan2(dz, dx);
      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;

      // Curb shoulder underneath
      if (curbMat) {
        const curbGeom = new THREE.PlaneGeometry(len, visualWidth + curbExtra);
        curbGeom.rotateX(-Math.PI / 2);
        const curbSeg = new THREE.Mesh(curbGeom, curbMat);
        curbSeg.position.set(midX, options.y - 0.02, midZ);
        curbSeg.rotation.y = rotY;
        curbSeg.receiveShadow = true;
        curbSeg.userData = pickUserData;
        featGroup.add(curbSeg);
      }

      // Main road / path surface ribbon
      const segGeom = new THREE.PlaneGeometry(len, visualWidth);
      segGeom.rotateX(-Math.PI / 2);
      const seg = new THREE.Mesh(segGeom, fillMat);
      seg.position.set(midX, options.y, midZ);
      seg.rotation.y = rotY;
      seg.receiveShadow = true;
      seg.userData = pickUserData;
      featGroup.add(seg);

      // Dashed white center dividing line down the middle of roads
      if (centerLineMat && len > 4.5) {
        const dashLen = 4.2;
        const gapLen = 3.6;
        const step = dashLen + gapLen;
        const ux = dx / len;
        const uz = dz / len;
        const startOffset = Math.min(2.2, len * 0.12);
        const endOffset = len - startOffset;

        for (let d = startOffset; d + 1.6 <= endOffset; d += step) {
          const actualDash = Math.min(dashLen, endOffset - d);
          const dc = d + actualDash * 0.5;
          const dashGeom = new THREE.PlaneGeometry(actualDash, 0.58);
          dashGeom.rotateX(-Math.PI / 2);
          const dashMesh = new THREE.Mesh(dashGeom, centerLineMat);
          dashMesh.position.set(a.x + ux * dc, options.y + 0.035, a.z + uz * dc);
          dashMesh.rotation.y = rotY;
          dashMesh.userData = pickUserData;
          featGroup.add(dashMesh);
        }
      }
    }

    // Smooth rounded vertex caps so bends have zero miter cracks
    const capGeom = new THREE.CircleGeometry(halfW, 14);
    capGeom.rotateX(-Math.PI / 2);
    const curbCapGeom = curbMat
      ? new THREE.CircleGeometry(halfW + curbExtra * 0.5, 14)
      : null;
    if (curbCapGeom) curbCapGeom.rotateX(-Math.PI / 2);

    for (const p of pts) {
      if (curbMat && curbCapGeom) {
        const cCap = new THREE.Mesh(curbCapGeom, curbMat);
        cCap.position.set(p.x, options.y - 0.02, p.z);
        cCap.receiveShadow = true;
        cCap.userData = pickUserData;
        featGroup.add(cCap);
      }
      const cap = new THREE.Mesh(capGeom, fillMat);
      cap.position.set(p.x, options.y, p.z);
      cap.receiveShadow = true;
      cap.userData = pickUserData;
      featGroup.add(cap);
    }

    group.add(featGroup);
  }

  return group;
}

function buildStadiumPath(straightHalf: number, radius: number, segments = 24): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segments; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / segments;
    const x = straightHalf + radius * Math.cos(a);
    const y = radius * Math.sin(a);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = 0; i <= segments; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / segments;
    const x = -straightHalf + radius * Math.cos(a);
    const y = radius * Math.sin(a);
    shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function buildRunningTrack(campus: CampusData): THREE.Group {
  const t = campus.runningTrack;
  const g = new THREE.Group();
  const center = pixelToWorld(t.cx, t.cy, campus.meta);
  g.position.set(center.x, 0.27, center.z);
  g.rotation.y = -THREE.MathUtils.degToRad(t.rotationDeg);

  const outerShape = buildStadiumPath(t.straightHalf, t.outerRadius, 28);
  const innerHole = buildStadiumPath(t.straightHalf, t.innerRadius, 28);
  outerShape.holes.push(innerHole);

  const trackGeom = new THREE.ShapeGeometry(outerShape);
  trackGeom.rotateX(-Math.PI / 2);
  const trackMesh = new THREE.Mesh(
    trackGeom,
    new THREE.MeshStandardMaterial({ color: t.trackColor, roughness: 0.92 })
  );
  trackMesh.receiveShadow = true;
  g.add(trackMesh);

  const laneMat = new THREE.LineBasicMaterial({ color: 0xf4e4cf, transparent: true, opacity: 0.55 });
  for (const frac of [0.25, 0.5, 0.75]) {
    const r = t.innerRadius + (t.outerRadius - t.innerRadius) * frac;
    const lanePts = buildStadiumPath(t.straightHalf, r, 24)
      .getPoints()
      .map((p) => new THREE.Vector3(p.x, 0.05, -p.y));
    const laneGeom = new THREE.BufferGeometry().setFromPoints(lanePts);
    g.add(new THREE.LineLoop(laneGeom, laneMat));
  }

  const infieldShape = buildStadiumPath(t.straightHalf, t.innerRadius + 0.3, 28);
  const infieldGeom = new THREE.ShapeGeometry(infieldShape);
  infieldGeom.rotateX(-Math.PI / 2);
  const infieldMesh = new THREE.Mesh(
    infieldGeom,
    new THREE.MeshStandardMaterial({ color: t.infieldColor, roughness: 0.95 })
  );
  infieldMesh.position.y = -0.01;
  infieldMesh.receiveShadow = true;
  g.add(infieldMesh);

  const pitchW = t.straightHalf * 1.45;
  const pitchH = t.innerRadius * 1.3;
  const pitchPts = [
    new THREE.Vector3(-pitchW / 2, 0.06, -pitchH / 2),
    new THREE.Vector3(pitchW / 2, 0.06, -pitchH / 2),
    new THREE.Vector3(pitchW / 2, 0.06, pitchH / 2),
    new THREE.Vector3(-pitchW / 2, 0.06, pitchH / 2),
  ];
  const pitchLineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 });
  g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pitchPts), pitchLineMat));
  g.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.06, -pitchH / 2),
        new THREE.Vector3(0, 0.06, pitchH / 2),
      ]),
      pitchLineMat
    )
  );

  return g;
}

function buildSportsCourts(campus: CampusData): THREE.Group {
  const g = new THREE.Group();
  const lineMat = new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.85 });

  for (const court of campus.sportsCourts) {
    const pad = createFlatPolygonMesh(court.points, campus.meta, court.color, 0.31, 0.85);
    g.add(pad);

    const outlinePts = court.points.map(([px, py]) => {
      const w = pixelToWorld(px, py, campus.meta);
      return new THREE.Vector3(w.x, 0.35, w.z);
    });
    g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(outlinePts), lineMat));

    if (court.accent && court.points.length === 4) {
      const wp = court.points.map(([px, py]) => pixelToWorld(px, py, campus.meta));
      const cx = (wp[0].x + wp[1].x + wp[2].x + wp[3].x) * 0.25;
      const cz = (wp[0].z + wp[1].z + wp[2].z + wp[3].z) * 0.25;
      const w1 = Math.hypot(wp[1].x - wp[0].x, wp[1].z - wp[0].z);
      const h1 = Math.hypot(wp[2].x - wp[1].x, wp[2].z - wp[1].z);
      const longHorizontal = w1 >= h1;
      const accentMat = new THREE.MeshStandardMaterial({ color: court.accent, roughness: 0.85 });

      if (court.id.includes("basketball")) {
        const keyLen = (longHorizontal ? w1 : h1) * 0.23;
        const keyWid = (longHorizontal ? h1 : w1) * 0.54;
        const offset = (longHorizontal ? w1 : h1) * 0.34;
        for (const dir of [-1, 1]) {
          const kGeom = new THREE.PlaneGeometry(
            longHorizontal ? keyLen : keyWid,
            longHorizontal ? keyWid : keyLen
          );
          kGeom.rotateX(-Math.PI / 2);
          const kMesh = new THREE.Mesh(kGeom, accentMat);
          kMesh.position.set(
            cx + (longHorizontal ? dir * offset : 0),
            0.34,
            cz + (longHorizontal ? 0 : dir * offset)
          );
          kMesh.receiveShadow = true;
          g.add(kMesh);
        }
        const cGeom = new THREE.CircleGeometry(Math.min(w1, h1) * 0.16, 16);
        cGeom.rotateX(-Math.PI / 2);
        const cMesh = new THREE.Mesh(
          cGeom,
          new THREE.MeshStandardMaterial({ color: 0xf0ebe3, roughness: 0.9 })
        );
        cMesh.position.set(cx, 0.34, cz);
        g.add(cMesh);
      } else if (court.id.includes("netball")) {
        const midGeom = new THREE.PlaneGeometry(w1 * 0.38, h1 * 0.86);
        midGeom.rotateX(-Math.PI / 2);
        const midMesh = new THREE.Mesh(midGeom, accentMat);
        midMesh.position.set(cx, 0.34, cz);
        g.add(midMesh);
      }
    }
  }
  return g;
}

function buildParkingLots(campus: CampusData): THREE.Group {
  const g = new THREE.Group();
  const stripeMat = new THREE.LineBasicMaterial({ color: 0xf4f6f8, transparent: true, opacity: 0.55 });

  for (const lot of campus.parking) {
    g.add(createFlatPolygonMesh(lot.points, campus.meta, lot.color, 0.16, 0.88));
    const borderPts = lot.points.map(([px, py]) => {
      const w = pixelToWorld(px, py, campus.meta);
      return new THREE.Vector3(w.x, 0.19, w.z);
    });
    g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(borderPts), stripeMat));
  }
  return g;
}

function createPondWaterTexture(waterHex: string, deepHex: string): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;

  const grad = ctx.createRadialGradient(size * 0.46, size * 0.44, 14, size * 0.5, size * 0.5, size * 0.54);
  grad.addColorStop(0, deepHex);
  grad.addColorStop(0.68, waterHex);
  grad.addColorStop(1, "#5dd0f8");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Delicate illustrated sunlit water ripples
  ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 16; i++) {
    const rx = 28 + ((i * 53) % (size - 56));
    const ry = 26 + ((i * 37) % (size - 52));
    const len = 14 + (i % 4) * 7;
    ctx.beginPath();
    ctx.moveTo(rx - len * 0.5, ry);
    ctx.quadraticCurveTo(rx, ry - 2.6, rx + len * 0.5, ry);
    ctx.stroke();
  }

  // Soft sun shimmer reflection
  const glint = ctx.createRadialGradient(size * 0.36, size * 0.34, 4, size * 0.36, size * 0.34, 62);
  glint.addColorStop(0, "rgba(255, 255, 255, 0.32)");
  glint.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = glint;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

function buildWaterBodies(campus: CampusData): { group: THREE.Group; textures: THREE.CanvasTexture[] } {
  const group = new THREE.Group();
  group.name = "campus-water-bodies";
  const textures: THREE.CanvasTexture[] = [];

  for (const water of campus.waterBodies ?? []) {
    if (!water.points || water.points.length < 3) continue;

    // Compute smooth closed spline contour around the shoreline points
    const worldPts2D = water.points.map(([px, py]) => {
      const w = pixelToWorld(px, py, campus.meta);
      return new THREE.Vector2(w.x, -w.z); // Shape space (rotated by -PI/2 -> XZ)
    });
    const cx = worldPts2D.reduce((s, p) => s + p.x, 0) / worldPts2D.length;
    const cy = worldPts2D.reduce((s, p) => s + p.y, 0) / worldPts2D.length;

    const makeScaledContour = (scale: number): THREE.Vector2[] => {
      const scaled = worldPts2D.map((p) => new THREE.Vector2(cx + (p.x - cx) * scale, cy + (p.y - cy) * scale));
      const curve = new THREE.SplineCurve([...scaled, scaled[0]]);
      return curve.getPoints(56);
    };

    // 1. Natural sandy/stone outer embankment rim
    const bankPts = makeScaledContour(1.13);
    const bankShape = new THREE.Shape(bankPts);
    const bankGeom = new THREE.ShapeGeometry(bankShape);
    bankGeom.rotateX(-Math.PI / 2);
    const bankMesh = new THREE.Mesh(
      bankGeom,
      new THREE.MeshStandardMaterial({
        color: water.bankColor || "#cbbba0",
        roughness: 0.94,
        metalness: 0.0,
      })
    );
    bankMesh.position.y = 0.16;
    bankMesh.receiveShadow = true;
    group.add(bankMesh);

    // 2. Shallow aqua shoreline ring
    const shallowPts = makeScaledContour(1.03);
    const shallowShape = new THREE.Shape(shallowPts);
    const shallowGeom = new THREE.ShapeGeometry(shallowShape);
    shallowGeom.rotateX(-Math.PI / 2);
    const shallowMesh = new THREE.Mesh(
      shallowGeom,
      new THREE.MeshStandardMaterial({
        color: "#67d2f5",
        roughness: 0.32,
        metalness: 0.08,
      })
    );
    shallowMesh.position.y = 0.23;
    shallowMesh.receiveShadow = true;
    group.add(shallowMesh);

    // 3. Main serene sunlit water surface with normalized 0..1 UVs
    const waterPts = makeScaledContour(0.95);
    const waterShape = new THREE.Shape(waterPts);
    const waterGeom = new THREE.ShapeGeometry(waterShape);
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const p of waterPts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const pos = waterGeom.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = (pos.getX(i) - minX) / spanX;
      uvs[i * 2 + 1] = (pos.getY(i) - minY) / spanY;
    }
    waterGeom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    waterGeom.rotateX(-Math.PI / 2);

    const waterTex = createPondWaterTexture(
      water.waterColor || "#2aa3dc",
      water.deepColor || "#176fa8"
    );
    textures.push(waterTex);

    const waterMesh = new THREE.Mesh(
      waterGeom,
      new THREE.MeshStandardMaterial({
        map: waterTex,
        roughness: 0.18,
        metalness: 0.14,
      })
    );
    waterMesh.position.y = 0.28;
    waterMesh.receiveShadow = true;
    group.add(waterMesh);

    // 4. Crisp translucent shoreline ripple ring
    const ripplePts3 = waterPts.map((p) => new THREE.Vector3(p.x, 0.305, -p.y));
    const rippleLine = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(ripplePts3),
      new THREE.LineBasicMaterial({ color: 0xe0f7fa, transparent: true, opacity: 0.65 })
    );
    group.add(rippleLine);

    // 5. Stylized shoreline decorative pebbles/boulders along the embankment
    const stoneMatA = new THREE.MeshStandardMaterial({ color: "#9a9489", roughness: 0.9 });
    const stoneMatB = new THREE.MeshStandardMaterial({ color: "#7f7b72", roughness: 0.92 });
    const stoneGeom = new THREE.DodecahedronGeometry(1, 0);
    const stoneIndices = [4, 11, 21, 30, 41, 49];
    stoneIndices.forEach((idx, k) => {
      const bp = bankPts[idx % bankPts.length];
      const stone = new THREE.Mesh(stoneGeom, k % 2 === 0 ? stoneMatA : stoneMatB);
      const s = 0.75 + (k % 3) * 0.32;
      stone.position.set(bp.x, 0.38, -bp.y);
      stone.scale.set(s * 1.2, s * 0.62, s);
      stone.rotation.set(0.2 * k, 1.1 * k, 0.15 * k);
      stone.castShadow = true;
      stone.receiveShadow = true;
      group.add(stone);
    });

    // 6. Cute floating green lily pads on the calm pond surface
    const padMatA = new THREE.MeshStandardMaterial({ color: "#4aa146", roughness: 0.8 });
    const padMatB = new THREE.MeshStandardMaterial({ color: "#60b854", roughness: 0.8 });
    const padOffsets = [
      { ox: -0.34, oy: 0.22, r: 1.35, rot: 0.6 },
      { ox: -0.22, oy: 0.36, r: 1.05, rot: 2.1 },
      { ox: 0.32, oy: -0.24, r: 1.4, rot: 3.4 },
      { ox: 0.42, oy: -0.09, r: 0.95, rot: 1.2 },
      { ox: -0.06, oy: -0.35, r: 1.15, rot: 4.7 },
    ];
    padOffsets.forEach((po, idx) => {
      const padGeom = new THREE.CircleGeometry(po.r, 12, 0.22, Math.PI * 1.86);
      padGeom.rotateX(-Math.PI / 2);
      const pad = new THREE.Mesh(padGeom, idx % 2 === 0 ? padMatA : padMatB);
      pad.position.set(cx + po.ox * spanX * 0.5, 0.32, -(cy + po.oy * spanY * 0.5));
      pad.rotation.y = po.rot;
      group.add(pad);
    });

    // 7. Two tiny clusters of lakeside reeds
    const reedMat = new THREE.MeshStandardMaterial({ color: "#4d7f32", roughness: 0.9 });
    const reedTipMat = new THREE.MeshStandardMaterial({ color: "#714328", roughness: 0.9 });
    const reedSpots = [bankPts[7], bankPts[35]];
    reedSpots.forEach((rp) => {
      for (let r = 0; r < 4; r++) {
        const angle = (r / 4) * Math.PI * 2;
        const rx = rp.x + Math.cos(angle) * 1.1;
        const rz = -rp.y + Math.sin(angle) * 1.1;
        const stalkH = 1.9 + (r % 2) * 0.55;
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, stalkH, 5), reedMat);
        stalk.position.set(rx, 0.2 + stalkH * 0.5, rz);
        stalk.rotation.z = (r - 1.5) * 0.08;
        group.add(stalk);

        if (r % 2 === 0) {
          const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.48, 6), reedTipMat);
          tip.position.set(rx, 0.2 + stalkH * 0.85, rz);
          group.add(tip);
        }
      }
    });
  }

  return { group, textures };
}

export function buildCampusGround(campus: CampusData): GroundBuildResult {
  const group = new THREE.Group();
  group.name = "campus-ground";

  const illustratedSurfaces = new THREE.Group();
  illustratedSurfaces.name = "illustrated-surfaces";

  // 1. Clipped Architectural Campus Plinth with lively procedural grass texture + bump grain
  const boundaryShape = createXzShape(campus.boundary, campus.meta);
  const plinthGeom = new THREE.ExtrudeGeometry(boundaryShape, {
    depth: 9,
    bevelEnabled: true,
    bevelThickness: 0.9,
    bevelSize: 0.9,
    bevelSegments: 2,
  });
  plinthGeom.rotateX(-Math.PI / 2);

  const { colorTex: grassColorTex, bumpTex: grassBumpTex } = createLivelyGrassTextures();

  const lawnMat = new THREE.MeshStandardMaterial({
    color: campus.meta.baseLawnColor || "#5d8e3e",
    map: grassColorTex,
    bumpMap: grassBumpTex,
    bumpScale: 0.45,
    roughness: 0.93,
    metalness: 0.0,
  });
  const plinthSideMat = new THREE.MeshStandardMaterial({
    color: "#d4cdc0",
    roughness: 0.9,
    metalness: 0.0,
  });

  const plinthMesh = new THREE.Mesh(plinthGeom, [lawnMat, plinthSideMat]);
  plinthMesh.position.y = -9.9;
  plinthMesh.receiveShadow = true;
  plinthMesh.castShadow = true;
  group.add(plinthMesh);

  // Subtle architectural base shadow sheet under the floating campus island
  const tableGeom = new THREE.PlaneGeometry(2800, 2200);
  tableGeom.rotateX(-Math.PI / 2);
  const tableMesh = new THREE.Mesh(
    tableGeom,
    new THREE.MeshStandardMaterial({ color: "#e5ebf0", roughness: 1.0, metalness: 0.0 })
  );
  tableMesh.position.y = -11.4;
  tableMesh.receiveShadow = true;
  group.add(tableMesh);

  // Invisible crisp raycast target strictly clipped to the campus boundary at y = 0.02
  const pickGeom = new THREE.ShapeGeometry(boundaryShape);
  pickGeom.rotateX(-Math.PI / 2);
  const groundPickMesh = new THREE.Mesh(
    pickGeom,
    new THREE.MeshBasicMaterial({ visible: false })
  );
  groundPickMesh.position.y = 0.02;
  groundPickMesh.userData = { pickType: "ground" };
  group.add(groundPickMesh);

  // 2. Clean Illustrated Campus Surfaces
  for (const earth of campus.bareEarth) {
    illustratedSurfaces.add(createFlatPolygonMesh(earth.points, campus.meta, earth.color, 0.09, 0.96));
  }

  illustratedSurfaces.add(buildParkingLots(campus));

  // Wider roads with crisp dashed white center line
  const roadsPickGroup = buildRoadOrPathGroup(campus.roads, campus.meta, {
    kind: "road",
    fillColor: "#878d94",
    curbColor: "#bbb4a8",
    y: 0.21,
    drawCenterLine: true,
  });
  illustratedSurfaces.add(roadsPickGroup);

  // Narrower warm sandstone walk paths (no center line)
  const footpathsPickGroup = buildRoadOrPathGroup(campus.footpaths, campus.meta, {
    kind: "footpath",
    fillColor: "#dfd8cb",
    curbColor: "#c5bdb0",
    y: 0.25,
    drawCenterLine: false,
  });
  illustratedSurfaces.add(footpathsPickGroup);

  illustratedSurfaces.add(buildRunningTrack(campus));
  illustratedSurfaces.add(buildSportsCourts(campus));

  const waterBuilt = buildWaterBodies(campus);
  illustratedSurfaces.add(waterBuilt.group);

  // Stylized instanced 3D grass tufts scattered on open green lawns
  const tufts = buildInstancedGrassTufts(campus);
  if (tufts.mesh) {
    illustratedSurfaces.add(tufts.mesh);
  }

  group.add(illustratedSurfaces);

  // 3. Clipped Compare Overlay (original campus.png — ONLY shown when Compare slider > 0)
  const compareGeom = new THREE.ShapeGeometry(boundaryShape);
  const posAttr = compareGeom.attributes.position;
  const uvs = new Float32Array(posAttr.count * 2);
  const W = campus.meta.imageWidth;
  const H = campus.meta.imageHeight;
  for (let i = 0; i < posAttr.count; i++) {
    const sx = posAttr.getX(i);
    const sy = posAttr.getY(i);
    const u = (sx + W * 0.5) / W;
    const v = (sy + H * 0.5) / H;
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  compareGeom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  compareGeom.rotateX(-Math.PI / 2);

  const texLoader = new THREE.TextureLoader();
  const campusTexture = texLoader.load("/assets/campus.png");
  campusTexture.colorSpace = THREE.SRGBColorSpace;
  campusTexture.anisotropy = 8;

  const compareMaterial = new THREE.MeshBasicMaterial({
    map: campusTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });

  const compareMesh = new THREE.Mesh(compareGeom, compareMaterial);
  compareMesh.position.y = 0.45;
  compareMesh.visible = false;
  compareMesh.renderOrder = 5;
  group.add(compareMesh);

  const setGrassTuftsOpacity = (alpha: number) => {
    if (!tufts.mesh || !tufts.material) return;
    const clamped = THREE.MathUtils.clamp(alpha, 0, 1);
    tufts.mesh.visible = clamped > 0.05;
    tufts.material.opacity = clamped;
  };

  const dispose = () => {
    campusTexture.dispose();
    grassColorTex.dispose();
    grassBumpTex.dispose();
    waterBuilt.textures.forEach((t) => t.dispose());
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };

  return {
    group,
    groundPickMesh,
    roadsPickGroup,
    footpathsPickGroup,
    lawnMaterial: lawnMat,
    compareMesh,
    compareMaterial,
    illustratedSurfaces,
    setGrassTuftsOpacity,
    dispose,
  };
}
