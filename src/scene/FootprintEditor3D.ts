import * as THREE from "three";
import type { BuildingFootprint, CampusMeta, Point2D } from "../types/campus";
import { getEdgeGeometryXZ, pixelToWorld } from "./coordUtils";

export type PolylinePreviewMode = "building" | "road" | "footpath";

/**
 * Interactive 3D overlay for Admin Footprint, Road, and Walk Path Editing:
 * - Renders draggable vertex handles on the selected building
 * - Displays an emerald arrow marker showing the selected building's frontSide
 * - Renders live polygon/ribbon preview when drawing a building, road (with center line), or walk path
 */
export class FootprintEditor3D {
  public readonly group = new THREE.Group();
  private vertexGroup = new THREE.Group();
  private frontMarkerGroup = new THREE.Group();
  private drawGroup = new THREE.Group();

  private handleGeom = new THREE.SphereGeometry(2.1, 14, 14);
  private moveHandleGeom = new THREE.SphereGeometry(2.9, 16, 16);
  private moveRingGeom = new THREE.RingGeometry(3.4, 4.3, 24);
  private handleMat = new THREE.MeshBasicMaterial({ color: 0xe91e63 });
  private moveHandleMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9 });
  private moveRingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  private handleHoverMat = new THREE.MeshBasicMaterial({ color: 0xffd54f });
  private drawHandleMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });

  constructor() {
    this.group.name = "footprint-editor-overlay";
    this.moveRingGeom.rotateX(-Math.PI / 2);
    this.group.add(this.vertexGroup, this.frontMarkerGroup, this.drawGroup);
  }

  public getVertexHandles(): THREE.Object3D[] {
    return this.vertexGroup.children.filter(
      (c) =>
        c.userData?.pickType === "vertexHandle" || c.userData?.pickType === "moveBuildingHandle"
    );
  }

  public showSelectedBuildingHandles(
    building: BuildingFootprint | null,
    meta: CampusMeta,
    showVertices: boolean,
    showFrontArrow: boolean
  ): void {
    this.clearGroup(this.vertexGroup);
    this.clearGroup(this.frontMarkerGroup);

    if (!building) return;

    if (showVertices) {
      const outlinePts: THREE.Vector3[] = [];
      building.points.forEach(([px, py], index) => {
        const w = pixelToWorld(px, py, meta);
        const y = Math.max(1.2, building.height + 1.8);
        outlinePts.push(new THREE.Vector3(w.x, y, w.z));

        const handle = new THREE.Mesh(this.handleGeom, this.handleMat);
        handle.position.set(w.x, y, w.z);
        handle.userData = { pickType: "vertexHandle", buildingId: building.id, vertexIndex: index };
        this.vertexGroup.add(handle);
      });

      if (outlinePts.length >= 2) {
        const lineGeom = new THREE.BufferGeometry().setFromPoints(outlinePts);
        const lineMat = new THREE.LineBasicMaterial({ color: 0xffd54f });
        const loop = new THREE.LineLoop(lineGeom, lineMat);
        this.vertexGroup.add(loop);
      }

      // Elevated cyan 3D Center Move Handle so Admin can drag any building smoothly across the map
      if (building.points.length >= 3) {
        const cxPx = building.points.reduce((s, p) => s + p[0], 0) / building.points.length;
        const cyPx = building.points.reduce((s, p) => s + p[1], 0) / building.points.length;
        const cw = pixelToWorld(cxPx, cyPx, meta);
        const moveY = Math.max(5.5, building.height + 5.2);

        const moveOrb = new THREE.Mesh(this.moveHandleGeom, this.moveHandleMat);
        moveOrb.position.set(cw.x, moveY, cw.z);
        moveOrb.userData = { pickType: "moveBuildingHandle", buildingId: building.id };
        this.vertexGroup.add(moveOrb);

        const moveRing = new THREE.Mesh(this.moveRingGeom, this.moveRingMat);
        moveRing.position.set(cw.x, moveY, cw.z);
        moveRing.userData = { pickType: "moveBuildingHandle", buildingId: building.id };
        this.vertexGroup.add(moveRing);

        const stemGeom = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(cw.x, Math.max(1.0, building.height), cw.z),
          new THREE.Vector3(cw.x, moveY - 2.2, cw.z),
        ]);
        const stem = new THREE.Line(stemGeom, new THREE.LineBasicMaterial({ color: 0x0ea5e9 }));
        this.vertexGroup.add(stem);
      }
    }

    if (showFrontArrow && building.points.length >= 3) {
      const edgeIdx = building.frontSide ?? 0;
      const edge = getEdgeGeometryXZ(building.points, edgeIdx, meta);
      const edgeLineGeom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(edge.a.x, 1.1, edge.a.z),
        new THREE.Vector3(edge.b.x, 1.1, edge.b.z),
      ]);
      const edgeLine = new THREE.Line(
        edgeLineGeom,
        new THREE.LineBasicMaterial({ color: 0x10b981 })
      );
      this.frontMarkerGroup.add(edgeLine);

      const arrow = new THREE.ArrowHelper(
        edge.outwardNormal,
        new THREE.Vector3(edge.mid.x, 1.5, edge.mid.z),
        12,
        0x10b981,
        4.2,
        3.2
      );
      this.frontMarkerGroup.add(arrow);
    }
  }

  public showDrawingPoints(
    points: Point2D[],
    meta: CampusMeta,
    previewMode: PolylinePreviewMode = "building",
    previewWidth = 11
  ): void {
    this.clearGroup(this.drawGroup);
    if (points.length === 0) return;

    const worldPts = points.map(([px, py]) => pixelToWorld(px, py, meta));
    const linePts: THREE.Vector3[] = [];

    worldPts.forEach((w, idx) => {
      linePts.push(new THREE.Vector3(w.x, 1.4, w.z));
      const dot = new THREE.Mesh(this.handleGeom, idx === 0 ? this.handleHoverMat : this.drawHandleMat);
      dot.position.set(w.x, 1.4, w.z);
      dot.scale.setScalar(previewMode === "building" ? 1 : 0.85);
      this.drawGroup.add(dot);
    });

    if (worldPts.length >= 2) {
      if (previewMode === "road" || previewMode === "footpath") {
        const ribbonW =
          previewMode === "road"
            ? Math.max(previewWidth * 1.28, 10.5)
            : Math.min(Math.max(previewWidth, 2.8), 6.5);
        const ribbonMat = new THREE.MeshBasicMaterial({
          color: previewMode === "road" ? 0x475569 : 0xe7dfd1,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        });
        const centerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

        for (let i = 0; i < worldPts.length - 1; i++) {
          const a = worldPts[i];
          const b = worldPts[i + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len = Math.hypot(dx, dz);
          if (len < 0.2) continue;
          const rotY = -Math.atan2(dz, dx);

          const segGeom = new THREE.PlaneGeometry(len, ribbonW);
          segGeom.rotateX(-Math.PI / 2);
          const seg = new THREE.Mesh(segGeom, ribbonMat);
          seg.position.set((a.x + b.x) * 0.5, 0.62, (a.z + b.z) * 0.5);
          seg.rotation.y = rotY;
          this.drawGroup.add(seg);

          if (previewMode === "road") {
            const centerGeom = new THREE.PlaneGeometry(len, 0.6);
            centerGeom.rotateX(-Math.PI / 2);
            const centerLine = new THREE.Mesh(centerGeom, centerMat);
            centerLine.position.set((a.x + b.x) * 0.5, 0.68, (a.z + b.z) * 0.5);
            centerLine.rotation.y = rotY;
            this.drawGroup.add(centerLine);
          }
        }
      }

      const geom = new THREE.BufferGeometry().setFromPoints(linePts);
      const line = new THREE.Line(
        geom,
        new THREE.LineBasicMaterial({ color: previewMode === "footpath" ? 0xf59e0b : 0x10b981 })
      );
      this.drawGroup.add(line);
    }
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const child = g.children[0];
      g.remove(child);
      if (child instanceof THREE.Line || child instanceof THREE.LineLoop) {
        child.geometry.dispose();
        if (child.material instanceof THREE.Material) child.material.dispose();
      } else if (
        child instanceof THREE.Mesh &&
        child.geometry !== this.handleGeom &&
        child.geometry !== this.moveHandleGeom &&
        child.geometry !== this.moveRingGeom
      ) {
        child.geometry.dispose();
        if (
          child.material instanceof THREE.Material &&
          child.material !== this.handleMat &&
          child.material !== this.moveHandleMat &&
          child.material !== this.moveRingMat &&
          child.material !== this.handleHoverMat &&
          child.material !== this.drawHandleMat
        ) {
          child.material.dispose();
        }
      }
    }
  }

  public dispose(): void {
    this.clearGroup(this.vertexGroup);
    this.clearGroup(this.frontMarkerGroup);
    this.clearGroup(this.drawGroup);
    this.handleGeom.dispose();
    this.moveHandleGeom.dispose();
    this.moveRingGeom.dispose();
    this.handleMat.dispose();
    this.moveHandleMat.dispose();
    this.moveRingMat.dispose();
    this.handleHoverMat.dispose();
    this.drawHandleMat.dispose();
  }
}
