import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DoorOpen, Trash2 } from "lucide-react";
import { AdminLoginModal } from "./components/AdminLoginModal";
import { FloatingTagLayer } from "./components/FloatingTagLayer";
import { FootprintEditorPanel } from "./components/FootprintEditorPanel";
import { GeneralSettingsModal } from "./components/GeneralSettingsModal";
import { HeroSection } from "./components/HeroSection";
import { MapControls } from "./components/MapControls";
import {
  MapStudioPanel,
  type StudioDefaults,
  type StudioTab,
} from "./components/MapStudioPanel";
import { PlaceSidebar, type SyncTagFields } from "./components/PlaceSidebar";
import { SearchBar } from "./components/SearchBar";
import { TopToolbar } from "./components/TopToolbar";
import {
  CampusSceneManager,
  type MapInteractionTool,
  type ProjectedPropBadge,
  type ProjectedTag,
} from "./scene/CampusSceneManager";
import type { CampusPropKind, SelectedPropRef } from "./scene/PropsBuilder";
import { resolveCarPlacement, suggestGateAngle } from "./scene/roadSnapUtils";
import { exportCampusJson } from "./services/campusRepository";
import { downloadTopDownMapPdf } from "./services/pdfExport";
import { parseCurrentRoute, pushRoute, type AppRoute } from "./services/router";
import {
  bootstrapAppData,
  enqueueCampusSave,
  enqueueTagsSave,
  fetchDbInfo,
  fetchLiveVersion,
  hasPendingLocalWrites,
  logoutAdmin,
  persistSettings,
  publishLiveToGithub,
  resetCampusServer,
  subscribeOtherTabs,
  subscribeSaveStatus,
  syncLocalStaticFiles,
  type SaveSyncStatus,
} from "./services/storageApi";
import { exportTagsJson, parseImportedTags } from "./services/tagRepository";
import type {
  BuildingFootprint,
  CampusData,
  CarProp,
  GateProp,
  HumanProp,
  Point2D,
  RoadFeature,
  TrashBinProp,
} from "./types/campus";
import {
  DEFAULT_GENERAL_SETTINGS,
  type AuthState,
  type DbStorageInfo,
  type GeneralSettings,
  type StorageMode,
} from "./types/settings";
import type { AppMode, CampusTag } from "./types/tags";

const INITIAL_STUDIO_DEFAULTS: StudioDefaults = {
  roadWidth: 11,
  pathWidth: 4,
  carColor: "#f8fafc",
  humanShirtColor: "#e91e63",
  binName: "",
  gateName: "",
  gateWidth: 16,
  treeRadius: 4.1,
};

export const App: React.FC = () => {
  const initialRoute = useMemo(() => parseCurrentRoute(), []);

  const [view, setView] = useState<"hero" | "map">(initialRoute.view);
  const [mode, setMode] = useState<AppMode>("viewer");
  const [auth, setAuth] = useState<AuthState>({
    authenticated: false,
    username: null,
    configured: true,
  });
  const [adminLoginOpen, setAdminLoginOpen] = useState(false);

  const [campusData, setCampusData] = useState<CampusData | null>(null);
  const [tags, setTags] = useState<CampusTag[]>([]);
  const [settings, setSettings] = useState<GeneralSettings>(DEFAULT_GENERAL_SETTINGS);
  const [dbInfo, setDbInfo] = useState<DbStorageInfo | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode>("sqlite");
  const [saveStatus, setSaveStatus] = useState<SaveSyncStatus>("idle");
  const [githubSyncConfigured, setGithubSyncConfigured] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const [compareAmount, setCompareAmount] = useState(0);
  const [addTagMode, setAddTagMode] = useState(false);
  const [footprintEditorOpen, setFootprintEditorOpen] = useState(false);
  const [mapStudioOpen, setMapStudioOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Admin Map Studio state (roads, walk paths, cars, avatars, trash bins, gates, trees)
  const [studioTab, setStudioTab] = useState<StudioTab>("roads");
  const [studioTool, setStudioTool] = useState<MapInteractionTool>("browse");
  const [studioDefaults, setStudioDefaults] = useState<StudioDefaults>(INITIAL_STUDIO_DEFAULTS);
  const [studioDrawPoints, setStudioDrawPoints] = useState<Point2D[]>([]);
  const [selectedProp, setSelectedProp] = useState<SelectedPropRef | null>(null);

  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(
    initialRoute.buildingId
  );
  const [selectedTagId, setSelectedTagId] = useState<string | null>(initialRoute.tagId);
  const [movingTagId, setMovingTagId] = useState<string | null>(null);

  const [drawingMode, setDrawingMode] = useState(false);
  const [quickAddBuildingMode, setQuickAddBuildingMode] = useState(false);
  const [moveBuildingMode, setMoveBuildingMode] = useState(false);
  const [drawingPoints, setDrawingPoints] = useState<Point2D[]>([]);
  const [pendingFlyTarget, setPendingFlyTarget] = useState<{
    buildingId?: string | null;
    tagId?: string | null;
    x?: number;
    y?: number;
  } | null>(
    initialRoute.buildingId || initialRoute.tagId
      ? { buildingId: initialRoute.buildingId, tagId: initialRoute.tagId }
      : null
  );

  const [projectedTags, setProjectedTags] = useState<ProjectedTag[]>([]);
  const [projectedProps, setProjectedProps] = useState<ProjectedPropBadge[]>([]);
  const [cameraHeight, setCameraHeight] = useState(505);

  const mapMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<CampusSceneManager | null>(null);
  const campusRef = useRef<CampusData | null>(null);
  const tagsRef = useRef<CampusTag[]>([]);
  const lastRevisionRef = useRef<string>("");

  const flashToast = useCallback((msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => {
      setStatusToast((curr) => (curr === msg ? null : curr));
    }, 3400);
  }, []);

  const refreshDbInfo = useCallback(async () => {
    const info = await fetchDbInfo();
    if (info) setDbInfo(info);
  }, []);

  useEffect(() => subscribeSaveStatus(setSaveStatus), []);

  const handleAuthExpired = useCallback(() => {
    setAuth((prev) => ({ ...prev, authenticated: false, username: null }));
    setMode("viewer");
    setFootprintEditorOpen(false);
    setMapStudioOpen(false);
    setAddTagMode(false);
    setSettingsOpen(false);
    setStudioTool("browse");
    setStudioDrawPoints([]);
    setSelectedProp(null);
    setAdminLoginOpen(true);
    flashToast("Admin session required. Please sign in.");
  }, [flashToast]);

  /**
   * Race-free synchronous state commit + single-flight serialized persistence.
   * Updates campusRef immediately (never inside React setState!) so rapid drags,
   * React StrictMode, and consecutive clicks NEVER lose edits or race out of order.
   */
  const commitCampusChange = useCallback(
    (
      updater: (prev: CampusData) => CampusData,
      rebuildPart?: "ground" | "trees" | "props" | "all",
      debounceMs = 0
    ): CampusData | null => {
      const prev = campusRef.current;
      if (!prev) return null;
      const next = updater(prev);
      campusRef.current = next;
      setCampusData(next);

      if (rebuildPart === "ground") sceneRef.current?.rebuildGround(next);
      else if (rebuildPart === "trees") sceneRef.current?.rebuildTrees(next);
      else if (rebuildPart === "props") sceneRef.current?.rebuildProps(next);
      else if (rebuildPart === "all") sceneRef.current?.rebuildAll(next);

      enqueueCampusSave(next, {
        debounceMs,
        onSaved: (updatedAt) => {
          lastRevisionRef.current = updatedAt;
          void refreshDbInfo();
        },
        onAuthError: handleAuthExpired,
        onError: (err) => flashToast(`Save error: ${err.message}`),
      });
      return next;
    },
    [refreshDbInfo, handleAuthExpired, flashToast]
  );

  const stateRef = useRef({
    mode,
    authenticated: auth.authenticated,
    addTagMode,
    footprintEditorOpen,
    mapStudioOpen,
    studioTool,
    studioDefaults,
    drawingMode,
    quickAddBuildingMode,
    moveBuildingMode,
    selectedBuildingId,
    drawingPoints,
    movingTagId,
    campusData,
  });
  stateRef.current = {
    mode,
    authenticated: auth.authenticated,
    addTagMode,
    footprintEditorOpen,
    mapStudioOpen,
    studioTool,
    studioDefaults,
    drawingMode,
    quickAddBuildingMode,
    moveBuildingMode,
    selectedBuildingId,
    drawingPoints,
    movingTagId,
    campusData,
  };

  // Load persisted data & verified server session on startup
  useEffect(() => {
    bootstrapAppData()
      .then((payload) => {
        campusRef.current = payload.campus;
        tagsRef.current = payload.tags;
        lastRevisionRef.current = payload.updatedAt;
        setCampusData(payload.campus);
        setTags(payload.tags);
        setSettings(payload.settings);
        setDbInfo(payload.dbInfo);
        setStorageMode(payload.storageMode);
        setAuth(payload.auth);
        setGithubSyncConfigured(payload.githubSyncConfigured);

        if (initialRoute.mode === "admin") {
          if (payload.auth.authenticated) {
            setMode("admin");
          } else {
            setMode("viewer");
            pushRoute(
              {
                view: initialRoute.view,
                mode: "viewer",
                buildingId: initialRoute.buildingId,
                tagId: initialRoute.tagId,
              },
              true
            );
            if (initialRoute.view === "map") {
              setAdminLoginOpen(true);
            }
          }
        }
      })
      .catch((err) => setLoadError(String(err)));
  }, [initialRoute]);

  // Real-time live sync across tabs & visitors (SSE locally, BroadcastChannel, + live poll on Netlify)
  useEffect(() => {
    let reloading = false;
    const syncFromRemoteIfNewer = async (incomingUpdatedAt?: string) => {
      if (reloading || hasPendingLocalWrites()) return;
      if (incomingUpdatedAt && incomingUpdatedAt === lastRevisionRef.current) return;
      reloading = true;
      try {
        const fresh = await bootstrapAppData();
        if (hasPendingLocalWrites()) return;
        if (fresh.updatedAt && fresh.updatedAt === lastRevisionRef.current) return;
        lastRevisionRef.current = fresh.updatedAt;
        campusRef.current = fresh.campus;
        tagsRef.current = fresh.tags;
        setCampusData(fresh.campus);
        setTags(fresh.tags);
        setSettings(fresh.settings);
        if (fresh.dbInfo) setDbInfo(fresh.dbInfo);
        sceneRef.current?.rebuildAll(fresh.campus);
        sceneRef.current?.setTags(fresh.tags);
        sceneRef.current?.applySettings(fresh.settings);
      } catch {
        // ignore transient network glitches
      } finally {
        reloading = false;
      }
    };

    // 1. Instant cross-tab sync within the same browser
    const unsubTabs = subscribeOtherTabs((msg) => {
      void syncFromRemoteIfNewer(msg.updatedAt);
    });

    // 2. Real-time Server-Sent Events when connected to local SQLite backend
    let es: EventSource | null = null;
    if (storageMode === "sqlite" && typeof EventSource !== "undefined") {
      es = new EventSource("/api/events");
      es.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data);
          if (parsed?.type === "update") {
            void syncFromRemoteIfNewer(parsed.updatedAt);
          }
        } catch {
          // ignore
        }
      };
    }

    // 3. Lightweight real-time polling for live Netlify Blobs visitors
    let pollId: number | null = null;
    if (storageMode === "netlify-blobs") {
      pollId = window.setInterval(async () => {
        if (document.hidden || hasPendingLocalWrites()) return;
        const ver = await fetchLiveVersion();
        if (ver && ver !== lastRevisionRef.current) {
          await syncFromRemoteIfNewer(ver);
        }
      }, 5000);
    }

    return () => {
      unsubTabs();
      es?.close();
      if (pollId !== null) window.clearInterval(pollId);
    };
  }, [storageMode]);

  // Sync browser Back / Forward navigation securely
  useEffect(() => {
    const onPopState = () => {
      const next = parseCurrentRoute();
      const canAdmin = stateRef.current.authenticated;
      const effectiveMode: AppMode = next.mode === "admin" && canAdmin ? "admin" : "viewer";
      setView(next.view);
      setMode(effectiveMode);
      setSelectedBuildingId(next.buildingId);
      setSelectedTagId(next.tagId);
      if (next.view === "hero" || effectiveMode === "viewer") {
        setFootprintEditorOpen(false);
        setMapStudioOpen(false);
        setAddTagMode(false);
        setSettingsOpen(false);
        setDrawingMode(false);
        setDrawingPoints([]);
        setStudioTool("browse");
        setStudioDrawPoints([]);
        setSelectedProp(null);
        setMovingTagId(null);
      }
      if (next.view === "map") {
        if (next.buildingId) {
          sceneRef.current?.setFocusedBuilding(next.buildingId, true);
        } else {
          sceneRef.current?.setFocusedBuilding(null, false);
        }
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const syncUrl = useCallback(
    (override?: Partial<AppRoute>, replace = true) => {
      const route: AppRoute = {
        view: override?.view ?? view,
        mode: override?.mode ?? mode,
        buildingId: override?.buildingId !== undefined ? override.buildingId : selectedBuildingId,
        tagId: override?.tagId !== undefined ? override.tagId : selectedTagId,
      };
      pushRoute(route, replace);
    },
    [view, mode, selectedBuildingId, selectedTagId]
  );

  const selectedBuilding = useMemo(
    () => campusData?.buildings.find((b) => b.id === selectedBuildingId) ?? null,
    [campusData, selectedBuildingId]
  );

  const selectedTag = useMemo(() => {
    if (selectedTagId) {
      return tags.find((t) => t.id === selectedTagId) ?? null;
    }
    if (selectedBuildingId) {
      return tags.find((t) => t.buildingId === selectedBuildingId) ?? null;
    }
    return null;
  }, [tags, selectedTagId, selectedBuildingId]);

  const updateTags = useCallback(
    (updater: (prev: CampusTag[]) => CampusTag[], debounceMs = 0) => {
      const next = updater(tagsRef.current);
      tagsRef.current = next;
      setTags(next);
      sceneRef.current?.setTags(next);
      enqueueTagsSave(next, {
        debounceMs,
        onSaved: (updatedAt) => {
          lastRevisionRef.current = updatedAt;
          void refreshDbInfo();
        },
        onAuthError: handleAuthExpired,
        onError: (err) => flashToast(`Tag save error: ${err.message}`),
      });
    },
    [refreshDbInfo, handleAuthExpired, flashToast]
  );

  const handleUpdateBuilding = useCallback(
    (
      updated: BuildingFootprint,
      swoopFront = false,
      syncTagFields?: SyncTagFields,
      debounceMs = 0
    ) => {
      commitCampusChange(
        (prev) => {
          const exists = prev.buildings.some((b) => b.id === updated.id);
          const buildings = exists
            ? prev.buildings.map((b) => (b.id === updated.id ? updated : b))
            : [...prev.buildings, updated];
          return { ...prev, buildings };
        },
        undefined,
        debounceMs
      );
      sceneRef.current?.updateSingleBuilding(updated);

      if (syncTagFields) {
        const cx = updated.points.reduce((s, p) => s + p[0], 0) / Math.max(1, updated.points.length);
        const cy = updated.points.reduce((s, p) => s + p[1], 0) / Math.max(1, updated.points.length);
        updateTags((prev) => {
          const existing = prev.find((t) => t.buildingId === updated.id);
          if (existing) {
            return prev.map((t) =>
              t.id === existing.id
                ? {
                    ...t,
                    name: syncTagFields.name,
                    description: syncTagFields.description,
                    type: syncTagFields.type,
                    icon: syncTagFields.icon,
                    coverPhoto:
                      syncTagFields.coverPhoto !== undefined
                        ? syncTagFields.coverPhoto || undefined
                        : t.coverPhoto,
                  }
                : t
            );
          }
          const linkedTag: CampusTag = {
            id: `tag-${updated.id}`,
            name: syncTagFields.name,
            description: syncTagFields.description,
            type: syncTagFields.type,
            icon: syncTagFields.icon || "map-pin",
            x: Math.round(cx * 10) / 10,
            y: Math.round(cy * 10) / 10,
            buildingId: updated.id,
            coverPhoto: syncTagFields.coverPhoto || undefined,
          };
          return [...prev, linkedTag];
        });
      }

      if (swoopFront) {
        sceneRef.current?.setFocusedBuilding(updated.id, true);
      }
    },
    [commitCampusChange, updateTags]
  );

  const handleStartMoveForBuilding = useCallback(
    (building: BuildingFootprint, fields: SyncTagFields) => {
      const cx = building.points.reduce((s, p) => s + p[0], 0) / Math.max(1, building.points.length);
      const cy = building.points.reduce((s, p) => s + p[1], 0) / Math.max(1, building.points.length);
      const newId = `tag-${building.id}`;
      updateTags((prev) => {
        if (prev.some((t) => t.buildingId === building.id)) return prev;
        return [
          ...prev,
          {
            id: newId,
            name: fields.name,
            description: fields.description,
            type: fields.type,
            icon: fields.icon || "map-pin",
            x: Math.round(cx * 10) / 10,
            y: Math.round(cy * 10) / 10,
            buildingId: building.id,
            coverPhoto: fields.coverPhoto || undefined,
          },
        ];
      });
      setSelectedTagId(newId);
      setAddTagMode(false);
      setMovingTagId(newId);
    },
    [updateTags]
  );

  const handleDeleteBuilding = useCallback(
    (id: string) => {
      commitCampusChange((prev) => ({
        ...prev,
        buildings: prev.buildings.filter((b) => b.id !== id),
      }));
      updateTags((prev) => prev.filter((t) => t.buildingId !== id));
      setSelectedBuildingId((curr) => (curr === id ? null : curr));
      setMoveBuildingMode(false);
      sceneRef.current?.removeBuilding(id);
      flashToast("Building deleted and saved.");
    },
    [commitCampusChange, updateTags, flashToast]
  );

  const handleMoveBuildingBy = useCallback(
    (building: BuildingFootprint, dx: number, dy: number, debounceMs = 0) => {
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
      const movedPts: Point2D[] = building.points.map(([px, py]) => [
        Math.round((px + dx) * 10) / 10,
        Math.round((py + dy) * 10) / 10,
      ]);
      const updated: BuildingFootprint = { ...building, points: movedPts };
      commitCampusChange(
        (prev) => ({
          ...prev,
          buildings: prev.buildings.map((b) => (b.id === updated.id ? updated : b)),
        }),
        undefined,
        debounceMs
      );
      sceneRef.current?.updateSingleBuilding(updated);

      // Keep any linked floating pin moving right along with the building
      if (tagsRef.current.some((t) => t.buildingId === updated.id)) {
        updateTags(
          (prev) =>
            prev.map((t) =>
              t.buildingId === updated.id
                ? {
                    ...t,
                    x: Math.round((t.x + dx) * 10) / 10,
                    y: Math.round((t.y + dy) * 10) / 10,
                  }
                : t
            ),
          debounceMs
        );
      }
    },
    [commitCampusChange, updateTags]
  );

  const handleScaleBuilding = useCallback(
    (building: BuildingFootprint, factorWidth: number, factorDepth: number) => {
      const n = building.points.length;
      if (n < 3) return;
      const cx = building.points.reduce((s, p) => s + p[0], 0) / n;
      const cy = building.points.reduce((s, p) => s + p[1], 0) / n;

      // Local front-facade unit axis (ux, uy) and perpendicular depth axis (vx, vy)
      const fIdx = Math.max(0, Math.min(n - 1, building.frontSide ?? 0));
      const a = building.points[fIdx];
      const b = building.points[(fIdx + 1) % n];
      const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ux = edgeLen > 0.01 ? (b[0] - a[0]) / edgeLen : 1;
      const uy = edgeLen > 0.01 ? (b[1] - a[1]) / edgeLen : 0;
      const vx = -uy;
      const vy = ux;

      const scaledPts: Point2D[] = building.points.map(([px, py]) => {
        const rx = px - cx;
        const ry = py - cy;
        const projU = (rx * ux + ry * uy) * factorWidth;
        const projV = (rx * vx + ry * vy) * factorDepth;
        return [
          Math.round((cx + projU * ux + projV * vx) * 10) / 10,
          Math.round((cy + projU * uy + projV * vy) * 10) / 10,
        ];
      });

      // Prevent collapsing below usable minimum footprint size
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const [px, py] of scaledPts) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      if (Math.hypot(maxX - minX, maxY - minY) < 6) {
        flashToast("Minimum building size reached.");
        return;
      }

      handleUpdateBuilding({ ...building, points: scaledPts });
    },
    [handleUpdateBuilding, flashToast]
  );

  const handleRotateBuilding = useCallback(
    (building: BuildingFootprint, deltaDeg: number) => {
      const n = building.points.length;
      if (n < 3) return;
      const cx = building.points.reduce((s, p) => s + p[0], 0) / n;
      const cy = building.points.reduce((s, p) => s + p[1], 0) / n;
      const rad = (deltaDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      const rotatedPts: Point2D[] = building.points.map(([px, py]) => {
        const rx = px - cx;
        const ry = py - cy;
        return [
          Math.round((cx + rx * cos - ry * sin) * 10) / 10,
          Math.round((cy + rx * sin + ry * cos) * 10) / 10,
        ];
      });
      handleUpdateBuilding({ ...building, points: rotatedPts });
    },
    [handleUpdateBuilding]
  );

  const spawnQuickBoxBuildingAt = useCallback(
    (pt: { x: number; y: number }) => {
      const camp = stateRef.current.campusData;
      if (!camp) return;
      const hw = 12;
      const hh = 7.5;
      const newId = `bldg-${camp.buildings.length + 1}-${Date.now().toString().slice(-3)}`;
      const newBldg: BuildingFootprint = {
        id: newId,
        name: `New Building #${camp.buildings.length + 1}`,
        points: [
          [Math.round((pt.x - hw) * 10) / 10, Math.round((pt.y - hh) * 10) / 10],
          [Math.round((pt.x + hw) * 10) / 10, Math.round((pt.y - hh) * 10) / 10],
          [Math.round((pt.x + hw) * 10) / 10, Math.round((pt.y + hh) * 10) / 10],
          [Math.round((pt.x - hw) * 10) / 10, Math.round((pt.y + hh) * 10) / 10],
        ],
        height: 6,
        floors: 1,
        roofType: "hipped",
        roofColor: "#c86c52",
        frontSide: 2,
      };
      handleUpdateBuilding(newBldg);
      setSelectedBuildingId(newId);
      sceneRef.current?.setFocusedBuilding(newId, false);
      setQuickAddBuildingMode(false);
      flashToast("New building placed! Drag the blue center orb to move or use Scale/Rotate.");
    },
    [handleUpdateBuilding, flashToast]
  );

  const dropNewTagAt = useCallback(
    (pt: { x: number; y: number }, buildingId?: string) => {
      const newTag: CampusTag = {
        id: `tag-${Date.now()}`,
        name: "New Campus Place",
        description: "",
        type: "",
        icon: "map-pin",
        x: pt.x,
        y: pt.y,
        buildingId,
        photos: [],
        panoramas: [],
      };
      updateTags((prev) => [...prev, newTag]);
      setSelectedTagId(newTag.id);
      setSelectedBuildingId(buildingId ?? null);
      setAddTagMode(false);
      pushRoute(
        { view: "map", mode: "admin", buildingId: buildingId ?? null, tagId: newTag.id },
        true
      );
      flashToast("Tag placed and saved. Customize it in the sidebar.");
    },
    [updateTags, flashToast]
  );

  // --- Studio Prop Handlers ---
  const handleDeleteRoadOrPath = useCallback(
    (roadId: string, kind: "road" | "footpath") => {
      commitCampusChange(
        (prev) =>
          kind === "road"
            ? { ...prev, roads: prev.roads.filter((r) => r.id !== roadId) }
            : { ...prev, footpaths: prev.footpaths.filter((f) => f.id !== roadId) },
        "ground"
      );
      flashToast(kind === "road" ? "Road erased and saved." : "Walk path erased and saved.");
    },
    [commitCampusChange, flashToast]
  );

  const handleFinishStudioDraw = useCallback(() => {
    if (studioDrawPoints.length < 2) return;
    const isRoad = studioTool === "draw-road";
    const newFeature: RoadFeature = {
      id: `${isRoad ? "road" : "path"}-${Date.now()}`,
      width: isRoad ? studioDefaults.roadWidth : studioDefaults.pathWidth,
      points: studioDrawPoints,
    };
    commitCampusChange(
      (prev) =>
        isRoad
          ? { ...prev, roads: [...prev.roads, newFeature] }
          : { ...prev, footpaths: [...prev.footpaths, newFeature] },
      "ground"
    );
    setStudioDrawPoints([]);
    flashToast(
      isRoad ? "New striped road saved to map." : "New narrow walk path saved to map."
    );
  }, [studioDrawPoints, studioTool, studioDefaults, commitCampusChange, flashToast]);

  const handleSelectPropFromMap = useCallback(
    (kind: CampusPropKind, propId: string) => {
      const st = stateRef.current;
      const camp = st.campusData;
      if (!camp) return;

      if (st.mode === "admin" && st.authenticated) {
        setFootprintEditorOpen(false);
        setAddTagMode(false);
        setSelectedBuildingId(null);
        setSelectedTagId(null);
        setMapStudioOpen(true);
        setStudioTool("browse");
        setSelectedProp({ kind, id: propId });
        if (kind === "car") setStudioTab("cars");
        else if (kind === "human") setStudioTab("humans");
        else if (kind === "trashBin") setStudioTab("bins");
        else if (kind === "gate") setStudioTab("gates");
        return;
      }

      // Guest Viewer friendly tap inspection
      if (kind === "gate") {
        const g = (camp.gates ?? []).find((item) => item.id === propId);
        if (g) {
          sceneRef.current?.flyToPixelPoint(g.x, g.y);
          flashToast(`Campus Gate: ${g.name}`);
        }
      } else if (kind === "trashBin") {
        const b = (camp.trashBins ?? []).find((item) => item.id === propId);
        if (b) {
          sceneRef.current?.flyToPixelPoint(b.x, b.y);
          flashToast(`Trash Bin: ${b.name}`);
        }
      }
    },
    [flashToast]
  );

  // Mount Three.js CampusSceneManager when entering map view
  useEffect(() => {
    if (view !== "map" || !campusData || !mapMountRef.current) return;

    const mgr = new CampusSceneManager(mapMountRef.current, campusData, {
      onTapBuilding: (buildingId, pt) => {
        const st = stateRef.current;
        if (st.drawingMode) return;

        if (st.mode === "admin" && st.authenticated && st.movingTagId) {
          const targetId = st.movingTagId;
          updateTags((prev) =>
            prev.map((t) =>
              t.id === targetId ? { ...t, x: pt.x, y: pt.y, buildingId } : t
            )
          );
          setMovingTagId(null);
          flashToast("Tag moved and saved.");
          return;
        }

        if (st.mode === "admin" && st.authenticated && st.addTagMode) {
          dropNewTagAt(pt, buildingId);
          return;
        }

        setSelectedProp(null);
        setSelectedTagId(null);
        setSelectedBuildingId(buildingId);
        pushRoute({ view: "map", mode: st.mode, buildingId, tagId: null }, true);
        mgr.setFocusedBuilding(buildingId, !st.footprintEditorOpen && !st.mapStudioOpen);
      },

      onTapRoad: (roadId, kind) => {
        const st = stateRef.current;
        if (st.mode !== "admin" || !st.authenticated) return;
        handleDeleteRoadOrPath(roadId, kind);
      },

      onTapTree: (treeIndex) => {
        const st = stateRef.current;
        if (st.mode !== "admin" || !st.authenticated || st.studioTool !== "erase-tree") return;
        commitCampusChange(
          (prev) => ({
            ...prev,
            trees: prev.trees.filter((_, idx) => idx !== treeIndex),
          }),
          "trees"
        );
        flashToast("Tree removed and saved.");
      },

      onTapProp: (kind, propId) => {
        handleSelectPropFromMap(kind, propId);
      },

      onTapGround: (pt) => {
        const st = stateRef.current;

        // Admin Building Editor: Quick Add Box, Tap-to-Move Building, or Polygon Drawing
        if (st.mode === "admin" && st.authenticated && st.footprintEditorOpen) {
          if (st.quickAddBuildingMode) {
            spawnQuickBoxBuildingAt(pt);
            return;
          }
          if (st.moveBuildingMode && st.selectedBuildingId && st.campusData) {
            const target = st.campusData.buildings.find((b) => b.id === st.selectedBuildingId);
            if (target && target.points.length >= 3) {
              const cx = target.points.reduce((s, p) => s + p[0], 0) / target.points.length;
              const cy = target.points.reduce((s, p) => s + p[1], 0) / target.points.length;
              handleMoveBuildingBy(target, pt.x - cx, pt.y - cy);
              setMoveBuildingMode(false);
              flashToast(`Moved "${target.name || target.id}" to new location.`);
              return;
            }
          }
          if (st.drawingMode) {
            setDrawingPoints((prev) => [...prev, [pt.x, pt.y]]);
            return;
          }
        }

        // Admin Map Studio Tools
        if (st.mode === "admin" && st.authenticated && st.mapStudioOpen) {
          const camp = st.campusData;
          if (!camp) return;

          if (st.studioTool === "draw-road" || st.studioTool === "draw-footpath") {
            setStudioDrawPoints((prev) => [...prev, [pt.x, pt.y]]);
            return;
          }

          if (st.studioTool === "add-car") {
            const placed = resolveCarPlacement(pt.x, pt.y, camp, 0);
            if (!placed.allowed) {
              flashToast("Cars can only be placed on roads or parking lots.");
              return;
            }
            const car: CarProp = {
              id: `car-${Date.now()}`,
              x: placed.x,
              y: placed.y,
              rotationDeg: placed.rotationDeg,
              color: st.studioDefaults.carColor,
            };
            commitCampusChange((prev) => ({ ...prev, cars: [...(prev.cars ?? []), car] }), "props");
            setSelectedProp({ kind: "car", id: car.id });
            flashToast(
              placed.surface === "road"
                ? "Car placed and aligned with road lane."
                : "Car parked in parking lot."
            );
            return;
          }

          if (st.studioTool === "add-human") {
            const human: HumanProp = {
              id: `human-${Date.now()}`,
              x: pt.x,
              y: pt.y,
              rotationDeg: Math.round((Math.random() * 360) / 15) * 15,
              shirtColor: st.studioDefaults.humanShirtColor,
            };
            commitCampusChange(
              (prev) => ({ ...prev, humans: [...(prev.humans ?? []), human] }),
              "props"
            );
            setSelectedProp({ kind: "human", id: human.id });
            flashToast("Human avatar placed and saved.");
            return;
          }

          if (st.studioTool === "add-bin") {
            const existingCount = (camp.trashBins ?? []).length;
            const label =
              st.studioDefaults.binName.trim() || `Campus Trash Bin #${existingCount + 1}`;
            const bin: TrashBinProp = {
              id: `bin-${Date.now()}`,
              name: label,
              x: pt.x,
              y: pt.y,
            };
            commitCampusChange(
              (prev) => ({ ...prev, trashBins: [...(prev.trashBins ?? []), bin] }),
              "props"
            );
            setSelectedProp({ kind: "trashBin", id: bin.id });
            setStudioDefaults((prev) => ({ ...prev, binName: "" }));
            flashToast(`Trash bin "${label}" added and saved.`);
            return;
          }

          if (st.studioTool === "add-gate") {
            const existingCount = (camp.gates ?? []).length;
            const label =
              st.studioDefaults.gateName.trim() || `Campus Gate #${existingCount + 1}`;
            const angle = suggestGateAngle(pt.x, pt.y, camp, 0);
            const gate: GateProp = {
              id: `gate-${Date.now()}`,
              name: label,
              x: pt.x,
              y: pt.y,
              rotationDeg: angle,
              width: st.studioDefaults.gateWidth,
            };
            commitCampusChange(
              (prev) => ({ ...prev, gates: [...(prev.gates ?? []), gate] }),
              "props"
            );
            setSelectedProp({ kind: "gate", id: gate.id });
            setStudioDefaults((prev) => ({ ...prev, gateName: "" }));
            flashToast(`Gate "${label}" placed and saved.`);
            return;
          }

          if (st.studioTool === "add-tree") {
            commitCampusChange(
              (prev) => ({
                ...prev,
                trees: [
                  ...prev.trees,
                  { x: pt.x, y: pt.y, radius: st.studioDefaults.treeRadius },
                ],
              }),
              "trees"
            );
            flashToast("Tree planted and saved.");
            return;
          }
        }

        if (st.mode === "admin" && st.authenticated && st.movingTagId) {
          const targetId = st.movingTagId;
          updateTags((prev) =>
            prev.map((t) =>
              t.id === targetId ? { ...t, x: pt.x, y: pt.y, buildingId: undefined } : t
            )
          );
          setMovingTagId(null);
          flashToast("Tag moved and saved.");
          return;
        }

        if (st.mode === "admin" && st.authenticated && st.addTagMode) {
          dropNewTagAt(pt);
          return;
        }

        if (!st.footprintEditorOpen && !st.mapStudioOpen) {
          setSelectedBuildingId(null);
          setSelectedTagId(null);
          setSelectedProp(null);
          pushRoute({ view: "map", mode: st.mode, buildingId: null, tagId: null }, true);
          mgr.setFocusedBuilding(null, false);
        }
      },

      onVertexDrag: (buildingId, vertexIndex, newPoint) => {
        const st = stateRef.current;
        if (!st.authenticated) return;
        const b = campusRef.current?.buildings.find((item) => item.id === buildingId);
        if (!b) return;
        const nextPts = b.points.map((p, idx) => (idx === vertexIndex ? newPoint : p));
        handleUpdateBuilding({ ...b, points: nextPts }, false, undefined, 140);
      },

      onMoveBuildingDrag: (buildingId, delta) => {
        const st = stateRef.current;
        if (!st.authenticated) return;
        const b = campusRef.current?.buildings.find((item) => item.id === buildingId);
        if (!b) return;
        handleMoveBuildingBy(b, delta.dx, delta.dy, 140);
      },

      onProjectedTags: (projected, camY) => {
        setProjectedTags(projected);
        setCameraHeight(camY);
      },

      onProjectedProps: (badges) => {
        setProjectedProps(badges);
      },
    });

    mgr.setTags(tags);
    mgr.applySettings(settings);
    if (settings.defaultCameraView === "top" && !pendingFlyTarget) {
      mgr.resetToTopView();
    }
    sceneRef.current = mgr;

    const initialBuilding = stateRef.current.campusData?.buildings.find(
      (b) => b.id === selectedBuildingId
    );
    if (initialBuilding) {
      mgr.setFocusedBuilding(initialBuilding.id, true);
    }

    return () => {
      mgr.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, Boolean(campusData)]);

  useEffect(() => {
    sceneRef.current?.setTags(tags);
  }, [tags]);

  useEffect(() => {
    sceneRef.current?.applySettings(settings);
  }, [settings]);

  useEffect(() => {
    sceneRef.current?.setSelectedProp(selectedProp);
  }, [selectedProp]);

  // Execute pending fly-to
  useEffect(() => {
    if (view !== "map" || !pendingFlyTarget || !sceneRef.current || !campusData) return;
    const target = pendingFlyTarget;
    setPendingFlyTarget(null);
    const timer = window.setTimeout(() => {
      if (target.buildingId) {
        setSelectedBuildingId(target.buildingId);
        sceneRef.current?.setFocusedBuilding(target.buildingId, true);
      } else if (target.tagId) {
        const found = tags.find((t) => t.id === target.tagId);
        if (found) {
          setSelectedTagId(found.id);
          if (found.buildingId) {
            setSelectedBuildingId(found.buildingId);
            sceneRef.current?.setFocusedBuilding(found.buildingId, true);
          } else {
            sceneRef.current?.flyToPixelPoint(found.x, found.y);
          }
        }
      } else if (typeof target.x === "number" && typeof target.y === "number") {
        sceneRef.current?.flyToPixelPoint(target.x, target.y);
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [view, pendingFlyTarget, campusData, tags]);

  useEffect(() => {
    sceneRef.current?.setCompareAmount(compareAmount);
  }, [compareAmount]);

  // Keep Three.js editor overlays, active interaction tool, and cursor strictly synchronized
  useEffect(() => {
    const isAdmin = auth.authenticated && mode === "admin";
    const footprintActive = isAdmin && footprintEditorOpen;
    const studioActive = isAdmin && mapStudioOpen;
    const showFront = isAdmin && selectedBuildingId !== null;

    let effectiveTool: MapInteractionTool = "browse";
    let activeDrawPts: Point2D[] = [];
    let previewMode: "building" | "road" | "footpath" = "building";
    let previewWidth = 11;

    if (footprintActive && quickAddBuildingMode) {
      effectiveTool = "quick-add-building";
    } else if (footprintActive && moveBuildingMode) {
      effectiveTool = "move-building";
    } else if (footprintActive && drawingMode) {
      effectiveTool = "draw-building";
      activeDrawPts = drawingPoints;
      previewMode = "building";
    } else if (studioActive) {
      effectiveTool = studioTool;
      if (studioTool === "draw-road") {
        activeDrawPts = studioDrawPoints;
        previewMode = "road";
        previewWidth = studioDefaults.roadWidth;
      } else if (studioTool === "draw-footpath") {
        activeDrawPts = studioDrawPoints;
        previewMode = "footpath";
        previewWidth = studioDefaults.pathWidth;
      }
    }

    sceneRef.current?.setInteractionTool(effectiveTool);
    sceneRef.current?.setEditorState(
      footprintActive,
      showFront,
      activeDrawPts,
      previewMode,
      previewWidth
    );

    if (mapMountRef.current) {
      const canvas = mapMountRef.current.querySelector("canvas");
      if (canvas) {
        canvas.dataset.drawing = effectiveTool !== "browse" ? "true" : "false";
        canvas.style.cursor =
          isAdmin && (addTagMode || movingTagId || effectiveTool !== "browse") ? "crosshair" : "";
      }
    }
  }, [
    auth.authenticated,
    mode,
    footprintEditorOpen,
    mapStudioOpen,
    studioTool,
    studioDrawPoints,
    studioDefaults.roadWidth,
    studioDefaults.pathWidth,
    drawingMode,
    quickAddBuildingMode,
    moveBuildingMode,
    drawingPoints,
    selectedBuilding,
    selectedBuildingId,
    addTagMode,
    movingTagId,
  ]);

  const clearAdminTools = () => {
    setFootprintEditorOpen(false);
    setMapStudioOpen(false);
    setAddTagMode(false);
    setSettingsOpen(false);
    setDrawingMode(false);
    setQuickAddBuildingMode(false);
    setMoveBuildingMode(false);
    setDrawingPoints([]);
    setStudioTool("browse");
    setStudioDrawPoints([]);
    setSelectedProp(null);
    setMovingTagId(null);
  };

  const handleAdminAuthenticated = (username: string) => {
    setAuth({ authenticated: true, username, configured: true });
    setMode("admin");
    setView("map");
    setAdminLoginOpen(false);
    void refreshDbInfo();
    pushRoute(
      { view: "map", mode: "admin", buildingId: selectedBuildingId, tagId: selectedTagId },
      false
    );
    flashToast(`Signed in securely as ${username}. Admin controls unlocked.`);
  };

  const handleLogout = async () => {
    await logoutAdmin();
    setAuth((prev) => ({ ...prev, authenticated: false, username: null }));
    setMode("viewer");
    clearAdminTools();
    syncUrl({ mode: "viewer" }, true);
    flashToast("Signed out. Switched to Guest Viewer mode.");
  };

  const handleEnterMap = (nextMode: AppMode, initialTag?: CampusTag) => {
    const safeMode: AppMode = nextMode === "admin" && auth.authenticated ? "admin" : "viewer";
    setMode(safeMode);
    setCompareAmount(0);
    clearAdminTools();

    const bId = initialTag?.buildingId ?? null;
    const tId = initialTag?.id ?? null;
    setSelectedBuildingId(bId);
    setSelectedTagId(tId);
    if (initialTag) {
      setPendingFlyTarget({ buildingId: bId, tagId: tId, x: initialTag.x, y: initialTag.y });
    } else {
      setPendingFlyTarget(null);
    }

    setView("map");
    pushRoute({ view: "map", mode: safeMode, buildingId: bId, tagId: tId }, false);
  };

  const handleBackToHero = () => {
    clearAdminTools();
    setSelectedBuildingId(null);
    setSelectedTagId(null);
    setCompareAmount(0);
    setView("hero");
    pushRoute({ view: "hero", mode: "viewer", buildingId: null, tagId: null }, false);
  };

  const handleModeChange = (nextMode: AppMode) => {
    if (nextMode === "admin" && !auth.authenticated) {
      setAdminLoginOpen(true);
      return;
    }
    setMode(nextMode);
    if (nextMode === "viewer") {
      clearAdminTools();
    }
    syncUrl({ mode: nextMode }, true);
  };

  const handleSelectTag = (tag: CampusTag) => {
    setFootprintEditorOpen(false);
    setMapStudioOpen(false);
    setStudioTool("browse");
    setSelectedProp(null);
    setSelectedTagId(tag.id);
    if (tag.buildingId) {
      setSelectedBuildingId(tag.buildingId);
      syncUrl({ buildingId: tag.buildingId, tagId: tag.id }, true);
      sceneRef.current?.setFocusedBuilding(tag.buildingId, true);
    } else {
      setSelectedBuildingId(null);
      syncUrl({ buildingId: null, tagId: tag.id }, true);
      sceneRef.current?.setFocusedBuilding(null, false);
      sceneRef.current?.flyToPixelPoint(tag.x, tag.y);
    }
  };

  const handleSelectCluster = (clusterTags: CampusTag[]) => {
    const avgX = clusterTags.reduce((s, t) => s + t.x, 0) / clusterTags.length;
    const avgY = clusterTags.reduce((s, t) => s + t.y, 0) / clusterTags.length;
    sceneRef.current?.flyToPixelPoint(avgX, avgY);
  };

  const handleImportTagsFile = async (file: File) => {
    try {
      const text = await file.text();
      const imported = parseImportedTags(text);
      updateTags(() => imported);
      setSelectedTagId(null);
      flashToast(`Imported ${imported.length} tags.`);
    } catch (err) {
      flashToast(`Import failed: ${(err as Error).message}`);
    }
  };

  const handleSaveGeneralSettings = async (next: GeneralSettings) => {
    try {
      const saved = await persistSettings(next);
      lastRevisionRef.current = new Date().toISOString();
      setSettings(saved);
      if (campusRef.current && next.baseLawnColor !== campusRef.current.meta.baseLawnColor) {
        commitCampusChange((prev) => ({
          ...prev,
          meta: { ...prev.meta, baseLawnColor: next.baseLawnColor, name: next.campusTitle },
        }));
      }
      sceneRef.current?.applySettings(saved);
      await refreshDbInfo();
      flashToast("General settings saved live.");
    } catch (err) {
      if (String(err).includes("session") || String(err).includes("401")) {
        handleAuthExpired();
      } else {
        flashToast(`Settings save failed: ${(err as Error).message}`);
      }
    }
  };

  const handleSyncStaticLocal = async () => {
    const res = await syncLocalStaticFiles();
    if (res.ok) {
      flashToast(
        `Synced ${res.tagsCount ?? tags.length} places & ${res.copiedUploads ?? 0} images into public/ for GitHub!`
      );
    } else {
      flashToast(res.error || "Failed to sync static files.");
    }
  };

  const handlePublishToGithub = async () => {
    const res = await publishLiveToGithub();
    if (res.ok) {
      flashToast(
        `Published ${res.filesCommitted ?? 4} files to GitHub (${res.repo}@${res.branch})!`
      );
    } else {
      flashToast(res.error || "GitHub publish failed.");
    }
  };

  const handleDownloadTopViewPdf = async () => {
    if (!sceneRef.current || !campusData) return;
    setExportingPdf(true);
    try {
      const { dataUrl, bounds } = sceneRef.current.captureTopDownSnapshot();
      const totalExported = await downloadTopDownMapPdf({
        snapshotDataUrl: dataUrl,
        bounds,
        campus: campusData,
        tags,
        settings,
      });
      flashToast(`Downloaded UCU-Campus-Map-Top-View.pdf (${totalExported} mapped locations)`);
    } catch (err) {
      flashToast(`PDF export failed: ${(err as Error).message}`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleFinishDrawing = () => {
    if (drawingPoints.length < 3 || !campusData) return;
    const newId = `bldg-${campusData.buildings.length + 1}-${Date.now().toString().slice(-3)}`;
    const newBldg: BuildingFootprint = {
      id: newId,
      points: drawingPoints,
      height: 5.5,
      floors: 1,
      roofType: "hipped",
      roofColor: "#c86c52",
      frontSide: 0,
    };
    handleUpdateBuilding(newBldg);
    setSelectedBuildingId(newId);
    sceneRef.current?.setFocusedBuilding(newId, false);
    setDrawingMode(false);
    setDrawingPoints([]);
    flashToast("New building saved.");
  };

  const handleAddVertex = (b: BuildingFootprint) => {
    let bestIdx = 0;
    let bestLen = -1;
    for (let i = 0; i < b.points.length; i++) {
      const a = b.points[i];
      const c = b.points[(i + 1) % b.points.length];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len > bestLen) {
        bestLen = len;
        bestIdx = i;
      }
    }
    const a = b.points[bestIdx];
    const c = b.points[(bestIdx + 1) % b.points.length];
    const mid: Point2D = [
      Math.round(((a[0] + c[0]) / 2) * 10) / 10,
      Math.round(((a[1] + c[1]) / 2) * 10) / 10,
    ];
    const pts = [...b.points.slice(0, bestIdx + 1), mid, ...b.points.slice(bestIdx + 1)];
    handleUpdateBuilding({ ...b, points: pts });
  };

  const handleRemoveLastVertex = (b: BuildingFootprint) => {
    if (b.points.length <= 3) return;
    handleUpdateBuilding({ ...b, points: b.points.slice(0, -1) });
  };

  const handleResetCampus = async () => {
    if (
      !window.confirm(
        "Reset campus geometry back to the saved public/data/campus.json snapshot? Any unsynced edits will be replaced."
      )
    ) {
      return;
    }
    try {
      const fresh = await resetCampusServer();
      campusRef.current = fresh;
      setCampusData(fresh);
      setSelectedBuildingId(null);
      sceneRef.current?.rebuildAll(fresh);
      await refreshDbInfo();
      flashToast("Reset campus footprints to saved campus.json.");
    } catch {
      handleAuthExpired();
    }
  };

  if (loadError) {
    return (
      <div className="loading-screen">
        <p>Could not load campus data: {loadError}</p>
      </div>
    );
  }

  if (view === "hero") {
    return (
      <HeroSection
        tags={tags}
        settings={settings}
        auth={auth}
        onAdminAuthenticated={handleAdminAuthenticated}
        onEnterMap={handleEnterMap}
      />
    );
  }

  const isAdmin = auth.authenticated && mode === "admin";
  const sidebarIsOpen = Boolean(
    (!footprintEditorOpen && !mapStudioOpen && (selectedBuilding || selectedTag)) ||
      (isAdmin && (footprintEditorOpen || mapStudioOpen))
  );

  // Determine helpful active Admin banner text
  let adminActionText: string | null = null;
  if (isAdmin) {
    if (movingTagId) adminActionText = "Tap ANY point on campus to move this tag";
    else if (addTagMode) adminActionText = "Tap ANY building, road, lawn, or court to add a tag";
    else if (footprintEditorOpen && quickAddBuildingMode)
      adminActionText = "Quick Add Building — tap anywhere on campus to spawn a new building";
    else if (footprintEditorOpen && moveBuildingMode)
      adminActionText = "Move Building — tap the new center spot on campus";
    else if (mapStudioOpen) {
      if (studioTool === "draw-road")
        adminActionText = `Draw Road (${studioDrawPoints.length} pts) — tap along the road path, then click Finish Road`;
      else if (studioTool === "erase-road") adminActionText = "Erase Road — tap any grey road to remove it";
      else if (studioTool === "draw-footpath")
        adminActionText = `Draw Walk Path (${studioDrawPoints.length} pts) — tap along the walkway, then click Finish Path`;
      else if (studioTool === "erase-footpath")
        adminActionText = "Erase Walk Path — tap any narrow sandstone walkway to remove it";
      else if (studioTool === "add-car") adminActionText = "Place Car — tap any road or parking lot";
      else if (studioTool === "add-human") adminActionText = "Add Avatar — tap any walkway or point on campus";
      else if (studioTool === "add-bin") adminActionText = "Place Trash Bin — tap anywhere on campus";
      else if (studioTool === "add-gate") adminActionText = "Place Gate — tap any road entrance or boundary";
      else if (studioTool === "add-tree") adminActionText = "Plant Tree — tap anywhere on campus lawns";
      else if (studioTool === "erase-tree") adminActionText = "Erase Tree — tap any 3D tree canopy to remove it";
    }
  }

  return (
    <div className="map-shell">
      <div ref={mapMountRef} className="map-canvas-host" />

      {/* Camera-facing floating tags with adaptive zoom clustering + hover/hold cover preview */}
      <FloatingTagLayer
        tags={tags}
        buildings={campusData?.buildings ?? []}
        projected={projectedTags}
        cameraHeight={cameraHeight}
        selectedTagId={selectedTagId}
        focusedBuildingId={selectedBuildingId}
        rightSidebarOpen={sidebarIsOpen}
        hidden={!settings.showFloatingTags || compareAmount > 0.85}
        onSelectTag={handleSelectTag}
        onSelectCluster={handleSelectCluster}
      />

      {/* Subtle floating labels for named 3D Campus Gates and Trash Bins */}
      {compareAmount < 0.85 && projectedProps.length > 0 && (
        <div className="floating-props-layer" aria-hidden="false">
          {projectedProps
            .filter((b) => b.visible)
            .map((b) => (
              <button
                key={`${b.kind}-${b.id}`}
                type="button"
                className={`prop-float-badge ${b.kind} ${selectedProp?.id === b.id ? "selected" : ""}`}
                style={{ transform: `translate(${b.screenX}px, ${b.screenY}px) translate(-50%, -100%)` }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleSelectPropFromMap(b.kind, b.id);
                }}
                title={b.kind === "gate" ? `Gate: ${b.name}` : `Trash Bin: ${b.name}`}
              >
                {b.kind === "gate" ? <DoorOpen size={11} /> : <Trash2 size={10} />}
                <span>{b.name}</span>
              </button>
            ))}
        </div>
      )}

      {/* Top-Left Live Search Bar across tag names, types, and descriptions */}
      <SearchBar tags={tags} onSelectTag={handleSelectTag} />

      <TopToolbar
        mode={isAdmin ? "admin" : "viewer"}
        auth={auth}
        saveStatus={saveStatus}
        onModeChange={handleModeChange}
        onOpenAdminLogin={() => setAdminLoginOpen(true)}
        onLogout={handleLogout}
        compareAmount={compareAmount}
        onCompareChange={setCompareAmount}
        addTagMode={addTagMode}
        onToggleAddTagMode={() => {
          setAddTagMode((prev) => {
            if (!prev) {
              setFootprintEditorOpen(false);
              setMapStudioOpen(false);
              setStudioTool("browse");
              setStudioDrawPoints([]);
              setMovingTagId(null);
            }
            return !prev;
          });
        }}
        mapStudioOpen={mapStudioOpen}
        onToggleMapStudio={() => {
          if (mapStudioOpen) {
            if (
              studioDrawPoints.length >= 2 &&
              (studioTool === "draw-road" || studioTool === "draw-footpath")
            ) {
              handleFinishStudioDraw();
            } else {
              setStudioDrawPoints([]);
            }
            setMapStudioOpen(false);
            setStudioTool("browse");
            setSelectedProp(null);
          } else {
            setAddTagMode(false);
            setFootprintEditorOpen(false);
            setDrawingMode(false);
            setQuickAddBuildingMode(false);
            setMoveBuildingMode(false);
            setDrawingPoints([]);
            setSelectedBuildingId(null);
            setSelectedTagId(null);
            setMovingTagId(null);
            sceneRef.current?.setFocusedBuilding(null, false);
            setMapStudioOpen(true);
            setStudioTool(
              studioTab === "roads"
                ? "draw-road"
                : studioTab === "paths"
                  ? "draw-footpath"
                  : studioTab === "cars"
                    ? "add-car"
                    : studioTab === "humans"
                      ? "add-human"
                      : studioTab === "bins"
                        ? "add-bin"
                        : studioTab === "gates"
                          ? "add-gate"
                          : "add-tree"
            );
          }
        }}
        footprintEditorOpen={footprintEditorOpen}
        onToggleFootprintEditor={() => {
          setFootprintEditorOpen((open) => {
            if (!open) {
              setAddTagMode(false);
              setMapStudioOpen(false);
              setStudioTool("browse");
              setStudioDrawPoints([]);
              setSelectedProp(null);
              setSelectedTagId(null);
              setMovingTagId(null);
            } else {
              setDrawingMode(false);
              setDrawingPoints([]);
            }
            return !open;
          });
        }}
        onOpenSettings={() => {
          void refreshDbInfo();
          setSettingsOpen(true);
        }}
        onDownloadPdf={handleDownloadTopViewPdf}
        exportingPdf={exportingPdf}
        onBackToHero={handleBackToHero}
      />

      {adminActionText && (
        <div className="admin-action-pill">
          <span>{adminActionText}</span>
          {studioDrawPoints.length >= 2 &&
            (studioTool === "draw-road" || studioTool === "draw-footpath") && (
              <button
                type="button"
                className="pill-finish-btn"
                onClick={handleFinishStudioDraw}
              >
                Save Path
              </button>
            )}
          <button
            type="button"
            onClick={() => {
              if (
                studioDrawPoints.length >= 2 &&
                (studioTool === "draw-road" || studioTool === "draw-footpath")
              ) {
                handleFinishStudioDraw();
              } else {
                setStudioDrawPoints([]);
              }
              setAddTagMode(false);
              setMovingTagId(null);
              setQuickAddBuildingMode(false);
              setMoveBuildingMode(false);
              setStudioTool("browse");
            }}
          >
            Done
          </button>
        </div>
      )}

      {statusToast && <div className="status-toast">{statusToast}</div>}

      <MapControls
        inBuildingView={selectedBuildingId !== null && !footprintEditorOpen && !mapStudioOpen}
        onExitBuildingView={() => {
          setSelectedBuildingId(null);
          setSelectedTagId(null);
          syncUrl({ buildingId: null, tagId: null }, true);
          sceneRef.current?.exitBuildingView();
        }}
        onRotateLeft={() => sceneRef.current?.rotateBy(-24)}
        onRotateRight={() => sceneRef.current?.rotateBy(24)}
        onTiltUp={() => sceneRef.current?.tiltBy(-12)}
        onTiltDown={() => sceneRef.current?.tiltBy(12)}
        onZoomIn={() => sceneRef.current?.zoomBy(0.78)}
        onZoomOut={() => sceneRef.current?.zoomBy(1.28)}
        onResetTop={() => sceneRef.current?.resetToTopView()}
        onResetOverview={() => sceneRef.current?.resetToOverview()}
      />

      {/* Unified Right Sidebar / Mobile Bottom Sheet for Building View, Tags, Photos & 360° */}
      {!footprintEditorOpen && !mapStudioOpen && (selectedBuilding || selectedTag) && (
        <PlaceSidebar
          mode={isAdmin ? "admin" : "viewer"}
          selectedBuilding={selectedBuilding}
          selectedTag={selectedTag}
          movingTagId={movingTagId}
          onClose={() => {
            if (selectedBuildingId) {
              setSelectedBuildingId(null);
              sceneRef.current?.exitBuildingView();
            }
            setSelectedTagId(null);
            setMovingTagId(null);
            syncUrl({ buildingId: null, tagId: null }, true);
          }}
          onSaveTag={(updated) => {
            updateTags((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
            flashToast(`Saved "${updated.name}".`);
          }}
          onDeleteTag={(id) => {
            updateTags((prev) => prev.filter((t) => t.id !== id));
            setSelectedTagId(null);
            setMovingTagId(null);
            syncUrl({ tagId: null }, true);
            flashToast("Tag deleted.");
          }}
          onStartMoveTag={(id) => {
            setAddTagMode(false);
            setMovingTagId(id);
          }}
          onStartMoveForBuilding={handleStartMoveForBuilding}
          onCancelMoveTag={() => setMovingTagId(null)}
          onFlyToTag={(tag) => sceneRef.current?.flyToPixelPoint(tag.x, tag.y)}
          onExportTags={() => exportTagsJson(tags)}
          onImportTags={handleImportTagsFile}
          onUpdateBuilding={(updated, swoop, syncFields) => {
            handleUpdateBuilding(updated, swoop, syncFields);
            if (!swoop) flashToast(`Saved "${updated.name || updated.id}".`);
          }}
          onOpenFootprintEditorForBuilding={() => {
            setFootprintEditorOpen(true);
            setMapStudioOpen(false);
            setAddTagMode(false);
          }}
          onSaveExportCampus={() => campusData && exportCampusJson(campusData)}
          onMediaChanged={() => {
            void refreshDbInfo();
            flashToast("Media uploaded and saved.");
          }}
        />
      )}

      {/* Admin Map Studio (Roads, Walk Paths, Cars, Human Avatars, Trash Bins, Gates, Trees) */}
      {isAdmin && mapStudioOpen && campusData && (
        <MapStudioPanel
          campus={campusData}
          activeTab={studioTab}
          onChangeTab={setStudioTab}
          activeTool={studioTool}
          onSetTool={setStudioTool}
          defaults={studioDefaults}
          onChangeDefaults={(patch) => setStudioDefaults((prev) => ({ ...prev, ...patch }))}
          drawingPoints={studioDrawPoints}
          onUndoDrawPoint={() => setStudioDrawPoints((prev) => prev.slice(0, -1))}
          onFinishDrawPath={handleFinishStudioDraw}
          onCancelDrawPath={() => setStudioDrawPoints([])}
          selectedProp={selectedProp}
          onSelectProp={setSelectedProp}
          onUpdateCar={(updatedCar) => {
            commitCampusChange(
              (prev) => ({
                ...prev,
                cars: (prev.cars ?? []).map((c) => (c.id === updatedCar.id ? updatedCar : c)),
              }),
              "props"
            );
          }}
          onDeleteCar={(id) => {
            commitCampusChange(
              (prev) => ({ ...prev, cars: (prev.cars ?? []).filter((c) => c.id !== id) }),
              "props"
            );
            setSelectedProp((curr) => (curr?.id === id ? null : curr));
            flashToast("Car removed.");
          }}
          onUpdateHuman={(updatedHuman) => {
            commitCampusChange(
              (prev) => ({
                ...prev,
                humans: (prev.humans ?? []).map((h) => (h.id === updatedHuman.id ? updatedHuman : h)),
              }),
              "props"
            );
          }}
          onDeleteHuman={(id) => {
            commitCampusChange(
              (prev) => ({ ...prev, humans: (prev.humans ?? []).filter((h) => h.id !== id) }),
              "props"
            );
            setSelectedProp((curr) => (curr?.id === id ? null : curr));
            flashToast("Avatar removed.");
          }}
          onUpdateBin={(updatedBin) => {
            commitCampusChange(
              (prev) => ({
                ...prev,
                trashBins: (prev.trashBins ?? []).map((b) =>
                  b.id === updatedBin.id ? updatedBin : b
                ),
              }),
              "props"
            );
            flashToast(`Trash bin renamed to "${updatedBin.name}".`);
          }}
          onDeleteBin={(id) => {
            commitCampusChange(
              (prev) => ({ ...prev, trashBins: (prev.trashBins ?? []).filter((b) => b.id !== id) }),
              "props"
            );
            setSelectedProp((curr) => (curr?.id === id ? null : curr));
            flashToast("Trash bin removed.");
          }}
          onUpdateGate={(updatedGate) => {
            commitCampusChange(
              (prev) => ({
                ...prev,
                gates: (prev.gates ?? []).map((g) => (g.id === updatedGate.id ? updatedGate : g)),
              }),
              "props"
            );
            flashToast(`Gate "${updatedGate.name}" updated.`);
          }}
          onDeleteGate={(id) => {
            commitCampusChange(
              (prev) => ({ ...prev, gates: (prev.gates ?? []).filter((g) => g.id !== id) }),
              "props"
            );
            setSelectedProp((curr) => (curr?.id === id ? null : curr));
            flashToast("Gate removed.");
          }}
          onDeleteRoadOrPath={handleDeleteRoadOrPath}
          onFlyToPoint={(x, y) => sceneRef.current?.flyToPixelPoint(x, y)}
          onClose={() => {
            if (
              studioDrawPoints.length >= 2 &&
              (studioTool === "draw-road" || studioTool === "draw-footpath")
            ) {
              handleFinishStudioDraw();
            } else {
              setStudioDrawPoints([]);
            }
            setMapStudioOpen(false);
            setStudioTool("browse");
            setSelectedProp(null);
          }}
        />
      )}

      {isAdmin && footprintEditorOpen && (
        <FootprintEditorPanel
          selectedBuilding={selectedBuilding}
          drawingMode={drawingMode}
          quickAddMode={quickAddBuildingMode}
          moveBuildingMode={moveBuildingMode}
          drawingPoints={drawingPoints}
          onStartQuickAdd={() => {
            setDrawingMode(false);
            setDrawingPoints([]);
            setMoveBuildingMode(false);
            setQuickAddBuildingMode(true);
          }}
          onCancelQuickAdd={() => setQuickAddBuildingMode(false)}
          onStartDrawing={() => {
            setQuickAddBuildingMode(false);
            setMoveBuildingMode(false);
            setDrawingMode(true);
            setDrawingPoints([]);
            setSelectedBuildingId(null);
            sceneRef.current?.setFocusedBuilding(null, false);
          }}
          onFinishDrawing={handleFinishDrawing}
          onCancelDrawing={() => {
            setDrawingMode(false);
            setDrawingPoints([]);
          }}
          onToggleMoveBuildingMode={() => {
            setQuickAddBuildingMode(false);
            setDrawingMode(false);
            setMoveBuildingMode((v) => !v);
          }}
          onNudgeBuilding={handleMoveBuildingBy}
          onScaleBuilding={handleScaleBuilding}
          onRotateBuilding={handleRotateBuilding}
          onUpdateBuilding={handleUpdateBuilding}
          onDeleteBuilding={handleDeleteBuilding}
          onAddVertex={handleAddVertex}
          onRemoveLastVertex={handleRemoveLastVertex}
          onSaveExportCampus={() => campusData && exportCampusJson(campusData)}
          onResetCampus={handleResetCampus}
          onClose={() => {
            setFootprintEditorOpen(false);
            setDrawingMode(false);
            setQuickAddBuildingMode(false);
            setMoveBuildingMode(false);
            setDrawingPoints([]);
          }}
        />
      )}

      {/* Admin General Settings, Storage & GitHub Sync Modal */}
      {isAdmin && settingsOpen && (
        <GeneralSettingsModal
          settings={settings}
          dbInfo={dbInfo}
          storageMode={storageMode}
          auth={auth}
          githubSyncConfigured={githubSyncConfigured}
          onSave={handleSaveGeneralSettings}
          onSyncStatic={storageMode === "sqlite" ? handleSyncStaticLocal : undefined}
          onPublishGithub={githubSyncConfigured ? handlePublishToGithub : undefined}
          onExportCampus={() => campusData && exportCampusJson(campusData)}
          onExportTags={() => exportTagsJson(tags)}
          onImportTags={handleImportTagsFile}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* Secure Username + Password Admin Login Modal (from Map Toolbar or /map?mode=admin) */}
      {adminLoginOpen && (
        <AdminLoginModal
          onSuccess={handleAdminAuthenticated}
          onClose={() => setAdminLoginOpen(false)}
        />
      )}

      <div className="map-watermark">
        <span>{settings.domainLabel}</span>
        <span>&middot;</span>
        <span>{settings.copyrightText}</span>
      </div>
    </div>
  );
};
