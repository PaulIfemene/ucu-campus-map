import * as THREE from "three";
import type {
  CampusData,
  CarProp,
  GateProp,
  HumanProp,
  TrashBinProp,
} from "../types/campus";
import { pixelToWorld } from "./coordUtils";

export type CampusPropKind = "car" | "human" | "trashBin" | "gate";

export interface SelectedPropRef {
  kind: CampusPropKind;
  id: string;
}

export interface PropsBuildResult {
  group: THREE.Group;
  setOpacity: (alpha: number) => void;
  setSelectedProp: (selected: SelectedPropRef | null) => void;
  dispose: () => void;
}

function tagPickRecursive(root: THREE.Object3D, pickType: CampusPropKind, propId: string): void {
  root.traverse((obj) => {
    obj.userData = { pickType, propId };
  });
}

/** Stylized illustrated 3D car (clean low-poly silhouette for campus roads & parking lots). */
function buildCarMesh(car: CarProp, meta: CampusData["meta"], matsToFade: THREE.Material[]): THREE.Group {
  const g = new THREE.Group();
  const w = pixelToWorld(car.x, car.y, meta);
  g.position.set(w.x, 0.26, w.z);
  g.rotation.y = -THREE.MathUtils.degToRad(car.rotationDeg || 0);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: car.color || "#2563eb",
    roughness: 0.42,
    metalness: 0.12,
    transparent: true,
    opacity: 1,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: "#1e3a5f",
    roughness: 0.22,
    metalness: 0.25,
    transparent: true,
    opacity: 1,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: "#1e293b",
    roughness: 0.85,
    transparent: true,
    opacity: 1,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: "#cbd5e1",
    roughness: 0.5,
    transparent: true,
    opacity: 1,
  });
  const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3, transparent: true, opacity: 1 });
  const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xe11d48, transparent: true, opacity: 1 });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  matsToFade.push(bodyMat, glassMat, wheelMat, hubMat, headLightMat, tailLightMat, shadowMat);

  // Soft ground shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 4.4), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  g.add(shadow);

  // Lower chassis (+X is front)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.35, 3.6), bodyMat);
  chassis.position.set(0, 1.05, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  g.add(chassis);

  // Upper cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.3, 1.15, 3.15), bodyMat);
  cabin.position.set(-0.35, 2.18, 0);
  cabin.castShadow = true;
  g.add(cabin);

  // Tinted wrap-around glass band
  const glass = new THREE.Mesh(new THREE.BoxGeometry(4.42, 0.78, 3.24), glassMat);
  glass.position.set(-0.35, 2.15, 0);
  g.add(glass);

  // 4 wheels with crisp silver hubs
  const wheelGeom = new THREE.CylinderGeometry(0.68, 0.68, 0.48, 12);
  wheelGeom.rotateX(Math.PI / 2);
  const hubGeom = new THREE.CylinderGeometry(0.32, 0.32, 0.52, 10);
  hubGeom.rotateX(Math.PI / 2);
  for (const wx of [-2.25, 2.25]) {
    for (const wz of [-1.72, 1.72]) {
      const wheel = new THREE.Mesh(wheelGeom, wheelMat);
      wheel.position.set(wx, 0.68, wz);
      wheel.castShadow = true;
      g.add(wheel);

      const hub = new THREE.Mesh(hubGeom, hubMat);
      hub.position.set(wx, 0.68, wz);
      g.add(hub);
    }
  }

  // Headlights & taillights
  const lightGeom = new THREE.BoxGeometry(0.18, 0.36, 0.68);
  for (const lz of [-1.1, 1.1]) {
    const hl = new THREE.Mesh(lightGeom, headLightMat);
    hl.position.set(3.92, 1.15, lz);
    g.add(hl);
    const tl = new THREE.Mesh(lightGeom, tailLightMat);
    tl.position.set(-3.92, 1.15, lz);
    g.add(tl);
  }

  tagPickRecursive(g, "car", car.id);
  return g;
}

/** Stylized small illustrated 3D human avatar (student/visitor scale figure). */
function buildHumanMesh(
  human: HumanProp,
  meta: CampusData["meta"],
  matsToFade: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const w = pixelToWorld(human.x, human.y, meta);
  g.position.set(w.x, 0.24, w.z);
  g.rotation.y = -THREE.MathUtils.degToRad(human.rotationDeg || 0);

  const shirtMat = new THREE.MeshStandardMaterial({
    color: human.shirtColor || "#e91e63",
    roughness: 0.78,
    transparent: true,
    opacity: 1,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: "#1e293b",
    roughness: 0.85,
    transparent: true,
    opacity: 1,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: "#8d5524",
    roughness: 0.75,
    transparent: true,
    opacity: 1,
  });
  const packMat = new THREE.MeshStandardMaterial({
    color: "#334155",
    roughness: 0.82,
    transparent: true,
    opacity: 1,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  matsToFade.push(shirtMat, pantsMat, skinMat, packMat, shadowMat);

  // Soft shadow disc
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.1, 12), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  g.add(shadow);

  // Legs (subtle walking stride)
  const legGeom = new THREE.CylinderGeometry(0.22, 0.2, 1.35, 8);
  const leftLeg = new THREE.Mesh(legGeom, pantsMat);
  leftLeg.position.set(0.14, 0.68, -0.26);
  leftLeg.rotation.z = 0.16;
  leftLeg.castShadow = true;
  g.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeom, pantsMat);
  rightLeg.position.set(-0.14, 0.68, 0.26);
  rightLeg.rotation.z = -0.16;
  rightLeg.castShadow = true;
  g.add(rightLeg);

  // Torso / shirt
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 1.35, 10), shirtMat);
  torso.position.set(0, 1.92, 0);
  torso.castShadow = true;
  g.add(torso);

  // Small backpack accent
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.92, 0.68), packMat);
  pack.position.set(-0.48, 1.96, 0);
  pack.castShadow = true;
  g.add(pack);

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), skinMat);
  head.position.set(0.04, 3.02, 0);
  head.castShadow = true;
  g.add(head);

  // Invisible generous tap-hit capsule so tiny avatars are easy to click on desktop & phone
  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1.3, 1.3, 3.8, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.y = 1.9;
  g.add(hitMesh);

  tagPickRecursive(g, "human", human.id);
  return g;
}

/** Stylized named 3D campus trash bin. */
function buildTrashBinMesh(
  bin: TrashBinProp,
  meta: CampusData["meta"],
  matsToFade: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const w = pixelToWorld(bin.x, bin.y, meta);
  g.position.set(w.x, 0.22, w.z);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: "#15803d",
    roughness: 0.7,
    transparent: true,
    opacity: 1,
  });
  const lidMat = new THREE.MeshStandardMaterial({
    color: "#1e293b",
    roughness: 0.55,
    metalness: 0.15,
    transparent: true,
    opacity: 1,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: "#f8fafc",
    roughness: 0.6,
    transparent: true,
    opacity: 1,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  matsToFade.push(bodyMat, lidMat, stripeMat, shadowMat);

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.45, 12), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  g.add(shadow);

  // Pedestal base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.08, 0.35, 12), lidMat);
  base.position.y = 0.18;
  g.add(base);

  // Tapered green bin body
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.78, 1.85, 12), bodyMat);
  body.position.y = 1.25;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Crisp recycling accent band
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.93, 0.26, 12), stripeMat);
  band.position.y = 1.65;
  g.add(band);

  // Hooded dome lid
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.98, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    lidMat
  );
  dome.position.y = 2.15;
  dome.castShadow = true;
  g.add(dome);

  // Generous invisible click target
  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1.6, 1.6, 3.4, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.y = 1.7;
  g.add(hitMesh);

  tagPickRecursive(g, "trashBin", bin.id);
  return g;
}

/** Stylized named 3D UCU campus gate with stone pillars, crimson bands, archway, sign & guard post. */
function buildGateMesh(
  gate: GateProp,
  meta: CampusData["meta"],
  matsToFade: THREE.Material[]
): THREE.Group {
  const g = new THREE.Group();
  const w = pixelToWorld(gate.x, gate.y, meta);
  g.position.set(w.x, 0.22, w.z);
  g.rotation.y = -THREE.MathUtils.degToRad(gate.rotationDeg || 0);

  const span = Math.max(10, Math.min(28, gate.width ?? 16));
  const halfSpan = span * 0.5;

  const pillarMat = new THREE.MeshStandardMaterial({
    color: "#ebe5da",
    roughness: 0.85,
    transparent: true,
    opacity: 1,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: "#1e293b",
    roughness: 0.65,
    transparent: true,
    opacity: 1,
  });
  const crimsonMat = new THREE.MeshStandardMaterial({
    color: "#e91e63",
    roughness: 0.55,
    transparent: true,
    opacity: 1,
  });
  const archMat = new THREE.MeshStandardMaterial({
    color: "#142c47",
    roughness: 0.5,
    metalness: 0.25,
    transparent: true,
    opacity: 1,
  });
  const signMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.6,
    transparent: true,
    opacity: 1,
  });
  const barrierMat = new THREE.MeshStandardMaterial({
    color: "#dc2626",
    roughness: 0.45,
    transparent: true,
    opacity: 1,
  });
  matsToFade.push(pillarMat, capMat, crimsonMat, archMat, signMat, barrierMat);

  // Two masonry pillars along local X axis
  for (const side of [-1, 1]) {
    const px = side * halfSpan;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 6.2, 2.2), pillarMat);
    pillar.position.set(px, 3.1, 0);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    g.add(pillar);

    // UCU crimson horizontal accent band
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.65, 2.32), crimsonMat);
    band.position.set(px, 4.9, 0);
    g.add(band);

    // Dark slate pillar cap
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 2.6), capMat);
    cap.position.set(px, 6.45, 0);
    cap.castShadow = true;
    g.add(cap);
  }

  // Overhead steel archway beam spanning between pillars
  const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 2.4, 0.95, 1.3), archMat);
  beam.position.set(0, 6.95, 0);
  beam.castShadow = true;
  g.add(beam);

  // Centered white campus gate sign board on the arch
  const sign = new THREE.Mesh(new THREE.BoxGeometry(Math.min(span * 0.62, 10.5), 1.35, 0.45), signMat);
  sign.position.set(0, 7.65, 0);
  sign.castShadow = true;
  g.add(sign);

  // Raised boom barrier arm on left pillar
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, span * 0.42, 8), barrierMat);
  arm.position.set(-halfSpan + span * 0.19, 2.55, 0);
  arm.rotation.z = -Math.PI * 0.34;
  g.add(arm);

  // Compact security guard kiosk adjacent to right pillar
  const booth = new THREE.Mesh(new THREE.BoxGeometry(3.0, 4.2, 3.0), pillarMat);
  booth.position.set(halfSpan + 2.9, 2.1, -0.4);
  booth.castShadow = true;
  booth.receiveShadow = true;
  g.add(booth);

  const boothRoof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.45, 3.6), archMat);
  boothRoof.position.set(halfSpan + 2.9, 4.4, -0.4);
  boothRoof.castShadow = true;
  g.add(boothRoof);

  tagPickRecursive(g, "gate", gate.id);
  return g;
}

export function buildCampusProps(campus: CampusData): PropsBuildResult {
  const group = new THREE.Group();
  group.name = "campus-props";

  const matsToFade: THREE.Material[] = [];
  const propMap = new Map<string, { group: THREE.Group; radius: number }>();

  for (const car of campus.cars ?? []) {
    const m = buildCarMesh(car, campus.meta, matsToFade);
    group.add(m);
    propMap.set(`car:${car.id}`, { group: m, radius: 5.2 });
  }

  for (const human of campus.humans ?? []) {
    const m = buildHumanMesh(human, campus.meta, matsToFade);
    group.add(m);
    propMap.set(`human:${human.id}`, { group: m, radius: 2.3 });
  }

  for (const bin of campus.trashBins ?? []) {
    const m = buildTrashBinMesh(bin, campus.meta, matsToFade);
    group.add(m);
    propMap.set(`trashBin:${bin.id}`, { group: m, radius: 2.5 });
  }

  for (const gate of campus.gates ?? []) {
    const m = buildGateMesh(gate, campus.meta, matsToFade);
    group.add(m);
    propMap.set(`gate:${gate.id}`, { group: m, radius: (gate.width ?? 16) * 0.62 });
  }

  // Highlight ring around selected prop
  const ringGeom = new THREE.RingGeometry(0.86, 1.0, 28);
  ringGeom.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xe91e63,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  });
  const selectionRing = new THREE.Mesh(ringGeom, ringMat);
  selectionRing.visible = false;
  selectionRing.position.y = 0.42;
  group.add(selectionRing);

  const setSelectedProp = (selected: SelectedPropRef | null) => {
    if (!selected) {
      selectionRing.visible = false;
      return;
    }
    const found = propMap.get(`${selected.kind}:${selected.id}`);
    if (!found) {
      selectionRing.visible = false;
      return;
    }
    selectionRing.visible = true;
    selectionRing.position.set(found.group.position.x, 0.44, found.group.position.z);
    selectionRing.scale.set(found.radius, 1, found.radius);
  };

  const setOpacity = (alpha: number) => {
    const clamped = THREE.MathUtils.clamp(alpha, 0, 1);
    group.visible = clamped > 0.04;
    for (const mat of matsToFade) {
      const base = (mat as THREE.MeshBasicMaterial).depthWrite === false ? 0.24 : 1.0;
      mat.opacity = clamped * base;
    }
  };

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  };

  return { group, setOpacity, setSelectedProp, dispose };
}
