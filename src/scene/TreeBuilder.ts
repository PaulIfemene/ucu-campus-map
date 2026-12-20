import * as THREE from "three";
import type { CampusMeta, TreePoint } from "../types/campus";
import { pixelToWorld } from "./coordUtils";

export interface TreesBuildResult {
  group: THREE.Group;
  pickMeshes: THREE.InstancedMesh[];
  setOpacity: (alpha: number) => void;
  dispose: () => void;
}

/**
 * Instanced 3D stylised rounded trees placed across campus.
 * Renders all trees in 4 lightweight InstancedMesh draw calls for smooth mobile performance,
 * while supporting exact per-tree click picking via Three.js instanceId!
 */
export function buildInstancedTrees(trees: TreePoint[], meta: CampusMeta): TreesBuildResult {
  const group = new THREE.Group();
  group.name = "campus-trees";

  const count = trees.length;
  if (count === 0) {
    return { group, pickMeshes: [], setOpacity: () => {}, dispose: () => {} };
  }

  // Contact AO shadow discs
  const shadowGeom = new THREE.CircleGeometry(1, 14);
  shadowGeom.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x1e3819,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const shadowInst = new THREE.InstancedMesh(shadowGeom, shadowMat, count);

  // Tapered warm brown trunks
  const trunkGeom = new THREE.CylinderGeometry(0.24, 0.42, 1, 7);
  trunkGeom.translate(0, 0.5, 0);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: "#6b4f3a",
    roughness: 0.92,
    transparent: true,
    opacity: 1,
  });
  const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, count);
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  trunkInst.userData = { pickType: "tree" };

  // Lower primary rounded canopy + upper stylised crown lobe
  const crownGeom = new THREE.IcosahedronGeometry(1, 2);
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.0,
    transparent: true,
    opacity: 1,
  });
  const crownMainInst = new THREE.InstancedMesh(crownGeom, crownMat, count);
  crownMainInst.castShadow = true;
  crownMainInst.receiveShadow = true;
  crownMainInst.userData = { pickType: "tree" };

  const crownTopInst = new THREE.InstancedMesh(crownGeom, crownMat, count);
  crownTopInst.castShadow = true;
  crownTopInst.receiveShadow = true;
  crownTopInst.userData = { pickType: "tree" };

  const palette = [
    new THREE.Color("#3b6e2f"),
    new THREE.Color("#477d36"),
    new THREE.Color("#35632a"),
    new THREE.Color("#52883c"),
  ];

  const dummy = new THREE.Object3D();
  const topColor = new THREE.Color();

  trees.forEach((tree, i) => {
    const { x, z } = pixelToWorld(tree.x, tree.y, meta);
    const r = Math.max(3.0, Math.min(6.8, tree.radius * 1.18));
    const trunkH = r * 0.9;

    const seed = Math.sin(tree.x * 12.9898 + tree.y * 78.233) * 43758.5453;
    const rand = seed - Math.floor(seed);

    dummy.position.set(x, 0.32, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r * 1.15, 1, r * 1.15);
    dummy.updateMatrix();
    shadowInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 0.05, z);
    dummy.scale.set(r * 0.36, trunkH, r * 0.36);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, trunkH + r * 0.52, z);
    dummy.rotation.set(0, rand * Math.PI * 2, 0);
    dummy.scale.set(r * 0.92, r * 0.72, r * 0.88);
    dummy.updateMatrix();
    crownMainInst.setMatrixAt(i, dummy.matrix);

    const ox = Math.cos(rand * 6.28) * r * 0.22;
    const oz = Math.sin(rand * 6.28) * r * 0.22;
    dummy.position.set(x + ox, trunkH + r * 0.96, z + oz);
    dummy.scale.set(r * 0.62, r * 0.56, r * 0.6);
    dummy.updateMatrix();
    crownTopInst.setMatrixAt(i, dummy.matrix);

    const baseCol = palette[i % palette.length];
    crownMainInst.setColorAt(i, baseCol);
    topColor.copy(baseCol).offsetHSL(0.01, 0.03, 0.05);
    crownTopInst.setColorAt(i, topColor);
  });

  shadowInst.instanceMatrix.needsUpdate = true;
  trunkInst.instanceMatrix.needsUpdate = true;
  crownMainInst.instanceMatrix.needsUpdate = true;
  crownTopInst.instanceMatrix.needsUpdate = true;
  if (crownMainInst.instanceColor) crownMainInst.instanceColor.needsUpdate = true;
  if (crownTopInst.instanceColor) crownTopInst.instanceColor.needsUpdate = true;

  group.add(shadowInst, trunkInst, crownMainInst, crownTopInst);

  const setOpacity = (alpha: number) => {
    const clamped = THREE.MathUtils.clamp(alpha, 0, 1);
    group.visible = clamped > 0.03;
    trunkMat.opacity = clamped;
    crownMat.opacity = clamped;
    shadowMat.opacity = 0.24 * clamped;
  };

  const dispose = () => {
    shadowGeom.dispose();
    shadowMat.dispose();
    trunkGeom.dispose();
    trunkMat.dispose();
    crownGeom.dispose();
    crownMat.dispose();
  };

  return { group, pickMeshes: [crownMainInst, crownTopInst, trunkInst], setOpacity, dispose };
}
