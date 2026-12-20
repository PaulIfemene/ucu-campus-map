import * as THREE from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { BuildingFootprint, CampusMeta } from "../types/campus";
import { getEdgeGeometryXZ, pixelToWorld, polygonCentroidXZ } from "./coordUtils";

export interface CameraSnapshot {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

interface ActiveTween {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startTime: number;
  duration: number;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class CameraAnimator {
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private tween: ActiveTween | null = null;
  private savedView: CameraSnapshot | null = null;

  constructor(camera: THREE.PerspectiveCamera, controls: OrbitControls) {
    this.camera = camera;
    this.controls = controls;
  }

  public cancel(): void {
    this.tween = null;
  }

  public isAnimating(): boolean {
    return this.tween !== null;
  }

  public captureSnapshot(): CameraSnapshot {
    return {
      position: this.camera.position.clone(),
      target: this.controls.target.clone(),
    };
  }

  public saveCurrentViewIfNotSaved(): void {
    if (!this.savedView) {
      this.savedView = this.captureSnapshot();
    }
  }

  public clearSavedView(): void {
    this.savedView = null;
  }

  public hasSavedView(): boolean {
    return this.savedView !== null;
  }

  public animateTo(endPos: THREE.Vector3, endTarget: THREE.Vector3, duration = 850): void {
    this.tween = {
      startPos: this.camera.position.clone(),
      endPos: endPos.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: endTarget.clone(),
      startTime: performance.now(),
      duration,
    };
  }

  public resetToTopView(duration = 750): void {
    this.savedView = null;
    // Pure crisp north-up top-down view aligned with campus.png with clean margins
    this.animateTo(new THREE.Vector3(0, 840, 10), new THREE.Vector3(0, 0, 0), duration);
  }

  public resetToOverview(duration = 800): void {
    this.savedView = null;
    // Scenic 3D illustrated architectural overview framing the entire campus cleanly
    this.animateTo(new THREE.Vector3(0, 505, 475), new THREE.Vector3(0, 0, 14), duration);
  }

  public flyToPixelPoint(px: number, py: number, meta: CampusMeta, duration = 850): void {
    const w = pixelToWorld(px, py, meta);
    const target = new THREE.Vector3(w.x, 2, w.z);
    const pos = new THREE.Vector3(w.x, 95, w.z + 115);
    this.animateTo(pos, target, duration);
  }

  public swoopToBuildingFront(building: BuildingFootprint, meta: CampusMeta, duration = 950): void {
    this.saveCurrentViewIfNotSaved();
    const edgeIdx = building.frontSide ?? 0;
    const edge = getEdgeGeometryXZ(building.points, edgeIdx, meta);
    const centroid = polygonCentroidXZ(building.points, meta);

    // Estimate building bounding span for ideal framing distance
    let maxSpan = 16;
    for (const [px, py] of building.points) {
      const w = pixelToWorld(px, py, meta);
      const d = Math.hypot(w.x - centroid.x, w.z - centroid.z) * 2;
      if (d > maxSpan) maxSpan = d;
    }

    const standOff = THREE.MathUtils.clamp(maxSpan * 1.15 + building.height * 1.4, 34, 115);
    const camHeight = THREE.MathUtils.clamp(building.height * 1.35 + standOff * 0.28, 16, 54);

    // Target slightly behind the front edge toward the building heart
    const target = new THREE.Vector3(
      edge.mid.x * 0.65 + centroid.x * 0.35,
      Math.max(3, building.height * 0.48),
      edge.mid.z * 0.65 + centroid.z * 0.35
    );

    const endPos = new THREE.Vector3(
      edge.mid.x + edge.outwardNormal.x * standOff,
      camHeight,
      edge.mid.z + edge.outwardNormal.z * standOff
    );

    this.animateTo(endPos, target, duration);
  }

  public restorePreviousView(duration = 800): boolean {
    if (!this.savedView) {
      this.resetToOverview(duration);
      return false;
    }
    const snap = this.savedView;
    this.savedView = null;
    this.animateTo(snap.position, snap.target, duration);
    return true;
  }

  public nudgeOrbit(deltaAzimuthRad: number, deltaPolarRad: number, zoomFactor = 1): void {
    this.cancel();
    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta += deltaAzimuthRad;
    sph.phi = THREE.MathUtils.clamp(sph.phi + deltaPolarRad, 0.04, Math.PI * 0.44);
    sph.radius = THREE.MathUtils.clamp(sph.radius * zoomFactor, 26, 980);
    offset.setFromSpherical(sph);
    const endPos = this.controls.target.clone().add(offset);
    this.animateTo(endPos, this.controls.target.clone(), 280);
  }

  public update(now: number): boolean {
    if (!this.tween) return false;
    const raw = (now - this.tween.startTime) / this.tween.duration;
    const t = Math.min(1, Math.max(0, raw));
    const eased = easeInOutCubic(t);

    this.camera.position.lerpVectors(this.tween.startPos, this.tween.endPos, eased);
    this.controls.target.lerpVectors(this.tween.startTarget, this.tween.endTarget, eased);

    if (t >= 1) {
      this.tween = null;
    }
    return true;
  }
}
