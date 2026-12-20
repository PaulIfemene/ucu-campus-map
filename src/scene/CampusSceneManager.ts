import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { BuildingFootprint, CampusData, Point2D } from "../types/campus";
import type { GeneralSettings } from "../types/settings";
import type { CampusTag } from "../types/tags";
import { buildBuildingObject, type BuildingObject } from "./BuildingBuilder";
import { CameraAnimator } from "./CameraAnimator";
import { pixelToWorld, worldToPixel } from "./coordUtils";
import { FootprintEditor3D, type PolylinePreviewMode } from "./FootprintEditor3D";
import { buildCampusGround, type GroundBuildResult } from "./GroundBuilder";
import {
  buildCampusProps,
  type CampusPropKind,
  type PropsBuildResult,
  type SelectedPropRef,
} from "./PropsBuilder";
import { buildInstancedTrees, type TreesBuildResult } from "./TreeBuilder";

export interface ProjectedTag {
  id: string;
  screenX: number;
  screenY: number;
  visible: boolean;
  cameraDist: number;
}

export interface ProjectedPropBadge {
  id: string;
  kind: "gate" | "trashBin";
  name: string;
  screenX: number;
  screenY: number;
  visible: boolean;
}

export type MapInteractionTool =
  | "browse"
  | "draw-building"
  | "quick-add-building"
  | "move-building"
  | "draw-road"
  | "erase-road"
  | "draw-footpath"
  | "erase-footpath"
  | "add-car"
  | "add-human"
  | "add-bin"
  | "add-gate"
  | "add-tree"
  | "erase-tree";

export interface SceneCallbacks {
  onTapBuilding: (buildingId: string, pixelPoint: { x: number; y: number }) => void;
  onTapGround: (pixelPoint: { x: number; y: number }) => void;
  onTapRoad?: (roadId: string, kind: "road" | "footpath") => void;
  onTapProp?: (kind: CampusPropKind, propId: string) => void;
  onTapTree?: (treeIndex: number) => void;
  onVertexDrag: (buildingId: string, vertexIndex: number, newPoint: Point2D) => void;
  onMoveBuildingDrag?: (buildingId: string, delta: { dx: number; dy: number }) => void;
  onProjectedTags?: (projected: ProjectedTag[], cameraHeight: number) => void;
  onProjectedProps?: (projected: ProjectedPropBadge[]) => void;
}

export class CampusSceneManager {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private animator: CameraAnimator;
  private editor3D = new FootprintEditor3D();

  private campusData: CampusData;
  private callbacks: SceneCallbacks;
  private sunLight: THREE.DirectionalLight | null = null;
  private groundResult: GroundBuildResult | null = null;
  private treesResult: TreesBuildResult | null = null;
  private propsResult: PropsBuildResult | null = null;
  private buildingsGroup = new THREE.Group();
  private buildingObjects = new Map<string, BuildingObject>();

  private tags: CampusTag[] = [];
  private compareAmount = 0; // 0 = pure 3D illustrated, 1 = campus.png overlay
  private focusedBuildingId: string | null = null;
  private selectedProp: SelectedPropRef | null = null;
  private editorActive = false;
  private showFrontMarker = false;
  private drawingPoints: Point2D[] = [];
  private previewMode: PolylinePreviewMode = "building";
  private previewWidth = 11;
  private activeTool: MapInteractionTool = "browse";

  // Pointer tap-vs-drag & vertex drag tracking
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0, time: 0 };
  private draggingVertex: { buildingId: string; vertexIndex: number } | null = null;
  private draggingBuilding: { buildingId: string; lastPixel: { x: number; y: number } } | null = null;
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private rafId = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver;
  private tempVec = new THREE.Vector3();
  private lastProjSignature = "";
  private lastPropProjSignature = "";

  constructor(container: HTMLElement, campusData: CampusData, callbacks: SceneCallbacks) {
    this.container = container;
    this.campusData = campusData;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#e6edf3");
    this.scene.fog = new THREE.Fog("#e6edf3", 950, 1900);

    const aspect = (container.clientWidth || 800) / Math.max(1, container.clientHeight || 600);
    this.camera = new THREE.PerspectiveCamera(42, aspect, 2, 2600);
    this.camera.position.set(0, 505, 475);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 26;
    this.controls.maxDistance = 980;
    this.controls.minPolarAngle = 0.02;
    this.controls.maxPolarAngle = Math.PI * 0.445;
    this.controls.target.set(0, 0, 12);
    this.controls.update();

    this.animator = new CameraAnimator(this.camera, this.controls);
    this.controls.addEventListener("start", () => {
      this.animator.cancel();
    });

    this.setupLighting();

    this.buildingsGroup.name = "campus-buildings";
    this.scene.add(this.buildingsGroup);
    this.scene.add(this.editor3D.group);
    this.rebuildAll(campusData);

    const dom = this.renderer.domElement;
    dom.addEventListener("pointerdown", this.handlePointerDown);
    dom.addEventListener("pointermove", this.handlePointerMove);
    dom.addEventListener("pointerup", this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xf6f9ff, 0x8fa382, 0.92);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff7ea, 1.42);
    sun.position.set(-280, 460, 260);
    sun.castShadow = true;
    const isMobile = window.innerWidth < 768;
    sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
    sun.shadow.camera.near = 60;
    sun.shadow.camera.far = 1400;
    const d = 580;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d * 0.65;
    sun.shadow.camera.bottom = -d * 0.65;
    sun.shadow.bias = -0.00045;
    sun.shadow.normalBias = 0.25;
    this.sunLight = sun;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0xd9e8ff, 0.36);
    fill.position.set(340, 220, -280);
    this.scene.add(fill);
  }

  public rebuildAll(data: CampusData): void {
    this.campusData = data;
    this.rebuildGround(data);
    this.rebuildTrees(data);
    this.rebuildProps(data);
    this.rebuildAllBuildings(data.buildings);
    this.applyCompareAndFocusVisuals();
    this.refreshEditorOverlay();
  }

  public rebuildGround(data: CampusData): void {
    this.campusData = data;
    if (this.groundResult) {
      this.scene.remove(this.groundResult.group);
      this.groundResult.dispose();
    }
    this.groundResult = buildCampusGround(data);
    this.scene.add(this.groundResult.group);
    this.applyCompareAndFocusVisuals();
  }

  public rebuildTrees(data: CampusData): void {
    this.campusData = data;
    if (this.treesResult) {
      this.scene.remove(this.treesResult.group);
      this.treesResult.dispose();
    }
    this.treesResult = buildInstancedTrees(data.trees, data.meta);
    this.scene.add(this.treesResult.group);
    this.applyCompareAndFocusVisuals();
  }

  public rebuildProps(data: CampusData): void {
    this.campusData = data;
    if (this.propsResult) {
      this.scene.remove(this.propsResult.group);
      this.propsResult.dispose();
    }
    this.propsResult = buildCampusProps(data);
    this.propsResult.setSelectedProp(this.selectedProp);
    this.scene.add(this.propsResult.group);
    this.lastPropProjSignature = "__dirty__";
    this.applyCompareAndFocusVisuals();
  }

  public rebuildAllBuildings(buildings: BuildingFootprint[]): void {
    for (const obj of this.buildingObjects.values()) {
      this.buildingsGroup.remove(obj.group);
      obj.dispose();
    }
    this.buildingObjects.clear();

    for (const b of buildings) {
      const built = buildBuildingObject(b, this.campusData.meta);
      this.buildingObjects.set(b.id, built);
      this.buildingsGroup.add(built.group);
    }
    this.applyCompareAndFocusVisuals();
  }

  public updateSingleBuilding(building: BuildingFootprint): void {
    const exists = this.campusData.buildings.some((b) => b.id === building.id);
    this.campusData = {
      ...this.campusData,
      buildings: exists
        ? this.campusData.buildings.map((b) => (b.id === building.id ? building : b))
        : [...this.campusData.buildings, building],
    };

    const existing = this.buildingObjects.get(building.id);
    if (existing) {
      this.buildingsGroup.remove(existing.group);
      existing.dispose();
    }
    const built = buildBuildingObject(building, this.campusData.meta);
    this.buildingObjects.set(building.id, built);
    this.buildingsGroup.add(built.group);

    this.applyCompareAndFocusVisuals();
    this.refreshEditorOverlay();
  }

  public removeBuilding(buildingId: string): void {
    this.campusData = {
      ...this.campusData,
      buildings: this.campusData.buildings.filter((b) => b.id !== buildingId),
    };
    const existing = this.buildingObjects.get(buildingId);
    if (existing) {
      this.buildingsGroup.remove(existing.group);
      existing.dispose();
      this.buildingObjects.delete(buildingId);
    }
    if (this.focusedBuildingId === buildingId) {
      this.focusedBuildingId = null;
    }
    this.applyCompareAndFocusVisuals();
    this.refreshEditorOverlay();
  }

  public setSelectedProp(selected: SelectedPropRef | null): void {
    this.selectedProp = selected;
    this.propsResult?.setSelectedProp(selected);
  }

  public setInteractionTool(tool: MapInteractionTool): void {
    this.activeTool = tool;
  }

  public applySettings(settings: GeneralSettings): void {
    if (this.groundResult && settings.baseLawnColor) {
      this.groundResult.lawnMaterial.color.set(settings.baseLawnColor);
    }
    if (this.sunLight) {
      this.sunLight.intensity = THREE.MathUtils.clamp(settings.sunBrightness || 1.42, 0.7, 2.2);
      this.sunLight.castShadow = Boolean(settings.enableShadows);
    }
    this.renderer.shadowMap.enabled = Boolean(settings.enableShadows);
  }

  /**
   * Renders a distortion-free high-resolution orthographic top-down snapshot of the entire
   * campus (matching the exact 2:1 map bounds) without disturbing the user's current view.
   */
  public captureTopDownSnapshot(): {
    dataUrl: string;
    bounds: { left: number; right: number; top: number; bottom: number };
  } {
    const prevW = this.container.clientWidth || 1280;
    const prevH = this.container.clientHeight || 720;
    const prevPixelRatio = this.renderer.getPixelRatio();
    const prevBg = this.scene.background;
    const prevFog = this.scene.fog;
    const prevFocus = this.focusedBuildingId;
    const prevEditorVis = this.editor3D.group.visible;

    const halfW = this.campusData.meta.imageWidth * 0.5 + 16;
    const halfH = this.campusData.meta.imageHeight * 0.5 + 8;

    const ortho = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 10, 1200);
    ortho.position.set(0, 520, 0);
    ortho.up.set(0, 0, -1);
    ortho.lookAt(0, 0, 0);
    ortho.updateProjectionMatrix();

    this.focusedBuildingId = null;
    this.editor3D.group.visible = false;
    this.propsResult?.setSelectedProp(null);
    this.applyCompareAndFocusVisuals();
    this.scene.background = new THREE.Color("#f3f6f9");
    this.scene.fog = null;

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(2048, 1024, false);
    this.renderer.render(this.scene, ortho);
    const dataUrl = this.renderer.domElement.toDataURL("image/png");

    this.scene.background = prevBg;
    this.scene.fog = prevFog;
    this.focusedBuildingId = prevFocus;
    this.editor3D.group.visible = prevEditorVis;
    this.propsResult?.setSelectedProp(this.selectedProp);
    this.applyCompareAndFocusVisuals();
    this.renderer.setPixelRatio(prevPixelRatio);
    this.renderer.setSize(prevW, prevH, false);
    this.renderer.render(this.scene, this.camera);

    return {
      dataUrl,
      bounds: { left: -halfW, right: halfW, top: -halfH, bottom: halfH },
    };
  }

  public setTags(tags: CampusTag[]): void {
    this.tags = tags;
    this.lastProjSignature = "";
  }

  public setCompareAmount(value: number): void {
    this.compareAmount = THREE.MathUtils.clamp(value, 0, 1);
    this.applyCompareAndFocusVisuals();
  }

  public setFocusedBuilding(buildingId: string | null, swoopCamera = false): void {
    this.focusedBuildingId = buildingId;
    this.applyCompareAndFocusVisuals();
    this.refreshEditorOverlay();

    if (buildingId && swoopCamera) {
      const b = this.campusData.buildings.find((item) => item.id === buildingId);
      if (b) {
        this.animator.swoopToBuildingFront(b, this.campusData.meta);
      }
    }
  }

  public setEditorState(
    editorActive: boolean,
    showFrontMarker: boolean,
    drawingPoints: Point2D[],
    previewMode: PolylinePreviewMode = "building",
    previewWidth = 11
  ): void {
    this.editorActive = editorActive;
    this.showFrontMarker = showFrontMarker;
    this.drawingPoints = drawingPoints;
    this.previewMode = previewMode;
    this.previewWidth = previewWidth;
    this.refreshEditorOverlay();
  }

  private refreshEditorOverlay(): void {
    const selected = this.focusedBuildingId
      ? this.campusData.buildings.find((b) => b.id === this.focusedBuildingId) ?? null
      : null;
    this.editor3D.showSelectedBuildingHandles(
      selected,
      this.campusData.meta,
      this.editorActive,
      this.editorActive || this.showFrontMarker
    );
    this.editor3D.showDrawingPoints(
      this.drawingPoints,
      this.campusData.meta,
      this.previewMode,
      this.previewWidth
    );
  }

  private applyCompareAndFocusVisuals(): void {
    const c = this.compareAmount;

    if (this.groundResult) {
      this.groundResult.compareMesh.visible = c > 0.005;
      this.groundResult.compareMaterial.opacity = c;
    }

    const compareModelAlpha = THREE.MathUtils.clamp(1 - Math.max(0, c - 0.15) / 0.82, 0, 1);
    const hasFocus = this.focusedBuildingId !== null;

    if (this.groundResult) {
      this.groundResult.setGrassTuftsOpacity(compareModelAlpha);
    }

    for (const obj of this.buildingObjects.values()) {
      const isFocused = obj.id === this.focusedBuildingId;
      const focusAlpha = hasFocus ? (isFocused ? 1.0 : 0.34) : 1.0;
      const alpha = compareModelAlpha * focusAlpha;

      obj.group.visible = alpha > 0.03;
      obj.highlightRing.visible = isFocused && alpha > 0.2;

      for (const m of obj.wallMaterials) {
        m.opacity = alpha;
        m.depthWrite = alpha > 0.85;
      }
      for (const m of obj.roofMaterials) {
        m.opacity = alpha;
        m.depthWrite = alpha > 0.85;
        m.emissive.setHex(isFocused ? 0x3b0c1d : 0x000000);
      }
      for (const m of obj.detailMaterials) {
        m.opacity = alpha;
        m.depthWrite = alpha > 0.85;
      }
      for (const m of obj.edgeMaterials) {
        m.opacity = (isFocused ? 0.62 : 0.34) * alpha;
      }
      obj.aoMaterial.opacity = 0.18 * alpha;
    }

    if (this.treesResult) {
      const treeFocusAlpha = hasFocus ? 0.45 : 1.0;
      this.treesResult.setOpacity(compareModelAlpha * treeFocusAlpha);
    }

    if (this.propsResult) {
      const propFocusAlpha = hasFocus ? 0.55 : 1.0;
      this.propsResult.setOpacity(compareModelAlpha * propFocusAlpha);
    }
  }

  // --- Camera Controls API ---
  public resetToTopView(): void {
    this.animator.resetToTopView();
  }

  public resetToOverview(): void {
    this.animator.resetToOverview();
  }

  public flyToPixelPoint(px: number, py: number): void {
    this.animator.flyToPixelPoint(px, py, this.campusData.meta);
  }

  public exitBuildingView(): void {
    this.focusedBuildingId = null;
    this.applyCompareAndFocusVisuals();
    this.refreshEditorOverlay();
    this.animator.restorePreviousView();
  }

  public rotateBy(deltaDeg: number): void {
    this.animator.nudgeOrbit(THREE.MathUtils.degToRad(deltaDeg), 0, 1);
  }

  public tiltBy(deltaDeg: number): void {
    this.animator.nudgeOrbit(0, THREE.MathUtils.degToRad(deltaDeg), 1);
  }

  public zoomBy(factor: number): void {
    this.animator.nudgeOrbit(0, 0, factor);
  }

  // --- Pointer / Raycast Helpers ---
  private getNdc(e: PointerEvent): THREE.Vector2 {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
  }

  private raycastGroundPixel(e: PointerEvent): { x: number; y: number } | null {
    this.raycaster.setFromCamera(this.getNdc(e), this.camera);
    const hitPoint = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hitPoint)) return null;
    const px = worldToPixel(hitPoint.x, hitPoint.z, this.campusData.meta);
    return {
      x: Math.round(px.x * 10) / 10,
      y: Math.round(px.y * 10) / 10,
    };
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };

    if (this.editorActive && e.button === 0) {
      const handles = this.editor3D.getVertexHandles().filter((c) => c instanceof THREE.Mesh);
      if (handles.length > 0) {
        this.raycaster.setFromCamera(this.getNdc(e), this.camera);
        const hits = this.raycaster.intersectObjects(handles, false);
        if (hits.length > 0) {
          const ud = hits[0].object.userData;
          if (ud.pickType === "moveBuildingHandle") {
            const startPx = this.raycastGroundPixel(e);
            if (startPx) {
              this.draggingBuilding = {
                buildingId: ud.buildingId,
                lastPixel: startPx,
              };
              this.controls.enabled = false;
              this.renderer.domElement.style.cursor = "move";
              e.stopPropagation();
              return;
            }
          }
          if (ud.pickType === "vertexHandle") {
            this.draggingVertex = {
              buildingId: ud.buildingId,
              vertexIndex: ud.vertexIndex,
            };
            this.controls.enabled = false;
            this.renderer.domElement.style.cursor = "grabbing";
            e.stopPropagation();
            return;
          }
        }
      }
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.draggingBuilding) {
      const px = this.raycastGroundPixel(e);
      if (!px) return;
      const dx = Math.round((px.x - this.draggingBuilding.lastPixel.x) * 10) / 10;
      const dy = Math.round((px.y - this.draggingBuilding.lastPixel.y) * 10) / 10;
      if (Math.abs(dx) >= 0.1 || Math.abs(dy) >= 0.1) {
        this.draggingBuilding.lastPixel = px;
        this.callbacks.onMoveBuildingDrag?.(this.draggingBuilding.buildingId, { dx, dy });
      }
      return;
    }
    if (!this.draggingVertex) return;
    const px = this.raycastGroundPixel(e);
    if (!px) return;
    this.callbacks.onVertexDrag(this.draggingVertex.buildingId, this.draggingVertex.vertexIndex, [
      px.x,
      px.y,
    ]);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.draggingBuilding) {
      this.draggingBuilding = null;
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = "";
      return;
    }
    if (this.draggingVertex) {
      this.draggingVertex = null;
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = "";
      return;
    }

    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    const elapsed = performance.now() - this.pointerDownPos.time;
    if (dist > 6 || elapsed > 380) return;

    this.raycaster.setFromCamera(this.getNdc(e), this.camera);

    // 1. Specialized Admin Erase Tools
    if (this.activeTool === "erase-road" && this.groundResult) {
      const hits = this.raycaster.intersectObjects(this.groundResult.roadsPickGroup.children, true);
      const hit = hits.find((h) => h.object.userData?.pickType === "road");
      if (hit && this.callbacks.onTapRoad) {
        this.callbacks.onTapRoad(hit.object.userData.roadId as string, "road");
      }
      return;
    }

    if (this.activeTool === "erase-footpath" && this.groundResult) {
      const hits = this.raycaster.intersectObjects(
        this.groundResult.footpathsPickGroup.children,
        true
      );
      const hit = hits.find((h) => h.object.userData?.pickType === "footpath");
      if (hit && this.callbacks.onTapRoad) {
        this.callbacks.onTapRoad(hit.object.userData.roadId as string, "footpath");
      }
      return;
    }

    if (this.activeTool === "erase-tree" && this.treesResult) {
      const hits = this.raycaster.intersectObjects(this.treesResult.pickMeshes, false);
      const hit = hits.find((h) => typeof h.instanceId === "number");
      if (hit && typeof hit.instanceId === "number" && this.callbacks.onTapTree) {
        this.callbacks.onTapTree(hit.instanceId);
      }
      return;
    }

    // 2. Drawing / Placement Tools: always forward exact ground pixel coordinates
    const isPlacementTool =
      this.activeTool === "draw-building" ||
      this.activeTool === "quick-add-building" ||
      this.activeTool === "move-building" ||
      this.activeTool === "draw-road" ||
      this.activeTool === "draw-footpath" ||
      this.activeTool === "add-car" ||
      this.activeTool === "add-human" ||
      this.activeTool === "add-bin" ||
      this.activeTool === "add-gate" ||
      this.activeTool === "add-tree";

    if (
      isPlacementTool ||
      this.drawingPoints.length > 0 ||
      (this.editorActive && this.renderer.domElement.dataset.drawing === "true")
    ) {
      // Allow clicking strictly inside the campus plinth for placement tools (or ground plane for drawing)
      if (this.groundResult) {
        const gHits = this.raycaster.intersectObject(this.groundResult.groundPickMesh, false);
        if (gHits.length > 0) {
          const px = worldToPixel(gHits[0].point.x, gHits[0].point.z, this.campusData.meta);
          this.callbacks.onTapGround({
            x: Math.round(px.x * 10) / 10,
            y: Math.round(px.y * 10) / 10,
          });
          return;
        }
      }
      const pt = this.raycastGroundPixel(e);
      if (pt) this.callbacks.onTapGround(pt);
      return;
    }

    // 3. Normal Browse / Select Mode: Check Props first (Gates, Trash Bins, Cars, Humans)
    if (this.compareAmount < 0.85 && this.propsResult && this.callbacks.onTapProp) {
      const propHits = this.raycaster.intersectObjects(this.propsResult.group.children, true);
      const pHit = propHits.find((h) => {
        const t = h.object.userData?.pickType;
        return t === "car" || t === "human" || t === "trashBin" || t === "gate";
      });
      if (pHit) {
        this.callbacks.onTapProp(
          pHit.object.userData.pickType as CampusPropKind,
          pHit.object.userData.propId as string
        );
        return;
      }
    }

    // 4. Check buildings
    if (this.compareAmount < 0.85) {
      const bHits = this.raycaster.intersectObjects(this.buildingsGroup.children, true);
      const validHit = bHits.find((h) => h.object.userData?.pickType === "building");
      if (validHit) {
        const bId = validHit.object.userData.buildingId as string;
        const px = worldToPixel(validHit.point.x, validHit.point.z, this.campusData.meta);
        this.callbacks.onTapBuilding(bId, {
          x: Math.round(px.x * 10) / 10,
          y: Math.round(px.y * 10) / 10,
        });
        return;
      }
    }

    // 5. Otherwise check clipped campus ground
    if (this.groundResult) {
      const gHits = this.raycaster.intersectObject(this.groundResult.groundPickMesh, false);
      if (gHits.length > 0) {
        const px = worldToPixel(gHits[0].point.x, gHits[0].point.z, this.campusData.meta);
        this.callbacks.onTapGround({
          x: Math.round(px.x * 10) / 10,
          y: Math.round(px.y * 10) / 10,
        });
      }
    }
  };

  private handleResize(): void {
    if (this.disposed) return;
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private projectTagsToScreen(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    const meta = this.campusData.meta;

    if (this.callbacks.onProjectedTags) {
      const projected: ProjectedTag[] = [];
      for (const tag of this.tags) {
        const world = pixelToWorld(tag.x, tag.y, meta);
        let floatY = 10;
        if (tag.buildingId) {
          const b = this.campusData.buildings.find((item) => item.id === tag.buildingId);
          if (b) floatY = b.height + 7.5;
        }
        this.tempVec.set(world.x, floatY, world.z);
        const cameraDist = this.camera.position.distanceTo(this.tempVec);
        this.tempVec.project(this.camera);

        const inFront = this.tempVec.z < 1 && this.tempVec.z > -1;
        const sx = (this.tempVec.x * 0.5 + 0.5) * w;
        const sy = (-this.tempVec.y * 0.5 + 0.5) * h;
        const inBounds = sx >= -60 && sx <= w + 60 && sy >= -40 && sy <= h + 40;

        projected.push({
          id: tag.id,
          screenX: sx,
          screenY: sy,
          visible: inFront && inBounds,
          cameraDist,
        });
      }

      let sig = `${Math.round(this.camera.position.y * 2)}|`;
      for (const p of projected) {
        sig += `${p.id}:${p.visible ? 1 : 0}:${Math.round(p.screenX * 2)},${Math.round(p.screenY * 2)};`;
      }
      if (sig !== this.lastProjSignature) {
        this.lastProjSignature = sig;
        this.callbacks.onProjectedTags(projected, this.camera.position.y);
      }
    }

    if (this.callbacks.onProjectedProps) {
      const badges: ProjectedPropBadge[] = [];
      for (const gate of this.campusData.gates ?? []) {
        const world = pixelToWorld(gate.x, gate.y, meta);
        this.tempVec.set(world.x, 10.5, world.z);
        this.tempVec.project(this.camera);
        const inFront = this.tempVec.z < 1 && this.tempVec.z > -1;
        const sx = (this.tempVec.x * 0.5 + 0.5) * w;
        const sy = (-this.tempVec.y * 0.5 + 0.5) * h;
        badges.push({
          id: gate.id,
          kind: "gate",
          name: gate.name,
          screenX: sx,
          screenY: sy,
          visible: inFront && sx >= -50 && sx <= w + 50 && sy >= -30 && sy <= h + 30,
        });
      }
      for (const bin of this.campusData.trashBins ?? []) {
        const world = pixelToWorld(bin.x, bin.y, meta);
        this.tempVec.set(world.x, 4.8, world.z);
        this.tempVec.project(this.camera);
        const inFront = this.tempVec.z < 1 && this.tempVec.z > -1;
        const sx = (this.tempVec.x * 0.5 + 0.5) * w;
        const sy = (-this.tempVec.y * 0.5 + 0.5) * h;
        badges.push({
          id: bin.id,
          kind: "trashBin",
          name: bin.name,
          screenX: sx,
          screenY: sy,
          visible:
            inFront &&
            this.camera.position.y < 520 &&
            sx >= -50 &&
            sx <= w + 50 &&
            sy >= -30 &&
            sy <= h + 30,
        });
      }

      let pSig = "";
      for (const b of badges) {
        pSig += `${b.kind}:${b.id}:${b.name}:${b.visible ? 1 : 0}:${Math.round(b.screenX)},${Math.round(b.screenY)};`;
      }
      if (pSig !== this.lastPropProjSignature) {
        this.lastPropProjSignature = pSig;
        this.callbacks.onProjectedProps(badges);
      }
    }
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const now = performance.now();
    this.animator.update(now);

    this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -520, 520);
    this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -280, 280);
    this.controls.update();

    this.renderer.render(this.scene, this.camera);
    this.projectTagsToScreen();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener("pointerdown", this.handlePointerDown);
    dom.removeEventListener("pointermove", this.handlePointerMove);
    dom.removeEventListener("pointerup", this.handlePointerUp);

    this.controls.dispose();
    this.groundResult?.dispose();
    this.treesResult?.dispose();
    this.propsResult?.dispose();
    for (const obj of this.buildingObjects.values()) obj.dispose();
    this.buildingObjects.clear();
    this.editor3D.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
