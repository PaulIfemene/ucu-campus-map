import React, { useEffect, useState } from "react";
import {
  Car,
  Check,
  DoorOpen,
  Eraser,
  Footprints,
  Navigation,
  Plus,
  Route,
  Trash2,
  Trees,
  Undo2,
  UserRound,
  X,
} from "lucide-react";
import type { MapInteractionTool } from "../scene/CampusSceneManager";
import type { SelectedPropRef } from "../scene/PropsBuilder";
import type {
  CampusData,
  CarProp,
  GateProp,
  HumanProp,
  Point2D,
  TrashBinProp,
} from "../types/campus";

export type StudioTab = "roads" | "paths" | "cars" | "humans" | "bins" | "gates" | "trees";

export interface StudioDefaults {
  roadWidth: number;
  pathWidth: number;
  carColor: string;
  humanShirtColor: string;
  binName: string;
  gateName: string;
  gateWidth: number;
  treeRadius: number;
}

interface MapStudioPanelProps {
  campus: CampusData;
  activeTab: StudioTab;
  onChangeTab: (tab: StudioTab) => void;
  activeTool: MapInteractionTool;
  onSetTool: (tool: MapInteractionTool) => void;
  defaults: StudioDefaults;
  onChangeDefaults: (next: Partial<StudioDefaults>) => void;
  drawingPoints: Point2D[];
  onUndoDrawPoint: () => void;
  onFinishDrawPath: () => void;
  onCancelDrawPath: () => void;
  selectedProp: SelectedPropRef | null;
  onSelectProp: (prop: SelectedPropRef | null) => void;
  onUpdateCar: (car: CarProp) => void;
  onDeleteCar: (id: string) => void;
  onUpdateHuman: (human: HumanProp) => void;
  onDeleteHuman: (id: string) => void;
  onUpdateBin: (bin: TrashBinProp) => void;
  onDeleteBin: (id: string) => void;
  onUpdateGate: (gate: GateProp) => void;
  onDeleteGate: (id: string) => void;
  onDeleteRoadOrPath: (id: string, kind: "road" | "footpath") => void;
  onFlyToPoint: (x: number, y: number) => void;
  onClose: () => void;
}

const CAR_COLORS = ["#f8fafc", "#1e3a8a", "#dc2626", "#334155", "#0f766e", "#d97706", "#94a3b8"];
const SHIRT_COLORS = ["#e91e63", "#005ca9", "#059669", "#f59e0b", "#7c3aed", "#0284c7", "#ef4444"];

export const MapStudioPanel: React.FC<MapStudioPanelProps> = ({
  campus,
  activeTab,
  onChangeTab,
  activeTool,
  onSetTool,
  defaults,
  onChangeDefaults,
  drawingPoints,
  onUndoDrawPoint,
  onFinishDrawPath,
  onCancelDrawPath,
  selectedProp,
  onSelectProp,
  onUpdateCar,
  onDeleteCar,
  onUpdateHuman,
  onDeleteHuman,
  onUpdateBin,
  onDeleteBin,
  onUpdateGate,
  onDeleteGate,
  onDeleteRoadOrPath,
  onFlyToPoint,
  onClose,
}) => {
  const cars = campus.cars ?? [];
  const humans = campus.humans ?? [];
  const bins = campus.trashBins ?? [];
  const gates = campus.gates ?? [];

  const selectedCar =
    selectedProp?.kind === "car" ? cars.find((c) => c.id === selectedProp.id) ?? null : null;
  const selectedHuman =
    selectedProp?.kind === "human" ? humans.find((h) => h.id === selectedProp.id) ?? null : null;
  const selectedBin =
    selectedProp?.kind === "trashBin" ? bins.find((b) => b.id === selectedProp.id) ?? null : null;
  const selectedGate =
    selectedProp?.kind === "gate" ? gates.find((g) => g.id === selectedProp.id) ?? null : null;

  const [editBinName, setEditBinName] = useState("");
  const [editGateName, setEditGateName] = useState("");

  useEffect(() => {
    if (selectedBin) setEditBinName(selectedBin.name);
  }, [selectedBin]);

  useEffect(() => {
    if (selectedGate) setEditGateName(selectedGate.name);
  }, [selectedGate]);

  const tabs: Array<{ id: StudioTab; label: string; icon: React.ReactNode }> = [
    { id: "roads", label: "Roads", icon: <Route size={13} /> },
    { id: "paths", label: "Paths", icon: <Footprints size={13} /> },
    { id: "cars", label: "Cars", icon: <Car size={13} /> },
    { id: "humans", label: "Avatars", icon: <UserRound size={13} /> },
    { id: "bins", label: "Bins", icon: <Trash2 size={13} /> },
    { id: "gates", label: "Gates", icon: <DoorOpen size={13} /> },
    { id: "trees", label: "Trees", icon: <Trees size={13} /> },
  ];

  const handleTabSwitch = (tab: StudioTab) => {
    if (drawingPoints.length >= 2) {
      onFinishDrawPath();
    } else {
      onCancelDrawPath();
    }
    onChangeTab(tab);
    if (tab === "roads") onSetTool("draw-road");
    else if (tab === "paths") onSetTool("draw-footpath");
    else if (tab === "cars") onSetTool("add-car");
    else if (tab === "humans") onSetTool("add-human");
    else if (tab === "bins") onSetTool("add-bin");
    else if (tab === "gates") onSetTool("add-gate");
    else if (tab === "trees") onSetTool("add-tree");
  };

  return (
    <aside className="place-sidebar studio-sidebar" aria-label="Admin Map Studio">
      <div className="sidebar-head">
        <div>
          <span className="editor-kicker">ADMIN MAP STUDIO</span>
          <h2 className="sidebar-title">Roads, Props &amp; Details</h2>
        </div>
        <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close studio">
          <X size={16} />
        </button>
      </div>

      {/* Category Switcher */}
      <div className="studio-tabs-grid">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`studio-tab-btn ${activeTab === t.id ? "active" : ""}`}
            onClick={() => handleTabSwitch(t.id)}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div className="sidebar-scroll">
        {/* ================= ROADS TAB ================= */}
        {activeTab === "roads" && (
          <div className="studio-section">
            <p className="editor-help">
              Draw wider campus roads with white center dividing lines, or switch to Erase to remove
              any road by tapping it.
            </p>

            <div className="btn-row">
              <button
                type="button"
                className={activeTool === "draw-road" ? "btn-primary-sm" : "btn-secondary-sm"}
                style={{ flex: 1 }}
                onClick={() => {
                  onCancelDrawPath();
                  onSetTool("draw-road");
                }}
              >
                <Plus size={14} />
                <span>Draw Road</span>
              </button>
              <button
                type="button"
                className={activeTool === "erase-road" ? "btn-danger-solid-sm" : "btn-secondary-sm"}
                style={{ flex: 1 }}
                onClick={() => {
                  onCancelDrawPath();
                  onSetTool("erase-road");
                }}
              >
                <Eraser size={14} />
                <span>Erase Road</span>
              </button>
            </div>

            {activeTool === "draw-road" && (
              <div className="studio-box">
                <label className="field-label">
                  <span>Road Width ({defaults.roadWidth} px, striped center)</span>
                  <input
                    type="range"
                    min={8}
                    max={18}
                    step={1}
                    value={defaults.roadWidth}
                    onChange={(e) => onChangeDefaults({ roadWidth: Number(e.target.value) })}
                  />
                </label>

                <div className="studio-draw-status">
                  <strong>{drawingPoints.length}</strong> point{drawingPoints.length === 1 ? "" : "s"}{" "}
                  placed — tap along the road path on the map
                </div>

                {drawingPoints.length > 0 && (
                  <div className="btn-row">
                    <button type="button" className="btn-secondary-sm" onClick={onUndoDrawPoint}>
                      <Undo2 size={13} />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      className="btn-primary-sm"
                      style={{ flex: 1 }}
                      disabled={drawingPoints.length < 2}
                      onClick={onFinishDrawPath}
                    >
                      <Check size={14} />
                      <span>Finish Road</span>
                    </button>
                    <button type="button" className="btn-secondary-sm" onClick={onCancelDrawPath}>
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeTool === "erase-road" && (
              <div className="studio-hint-danger">
                Tap any grey road directly on the 3D map to erase it, or remove from the list below.
              </div>
            )}

            <div className="studio-list-head">Existing Roads ({campus.roads.length})</div>
            <div className="studio-item-list">
              {campus.roads.map((road, idx) => (
                <div key={road.id} className="studio-item-row">
                  <button
                    type="button"
                    className="studio-item-main"
                    onClick={() => {
                      const mid = road.points[Math.floor(road.points.length / 2)];
                      if (mid) onFlyToPoint(mid[0], mid[1]);
                    }}
                  >
                    <Route size={13} />
                    <span>
                      Road #{idx + 1} ({road.points.length} pts &middot; w:{road.width})
                    </span>
                  </button>
                  <button
                    type="button"
                    className="studio-del-icon"
                    title="Delete road"
                    onClick={() => onDeleteRoadOrPath(road.id, "road")}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= WALK PATHS TAB ================= */}
        {activeTab === "paths" && (
          <div className="studio-section">
            <p className="editor-help">
              Draw narrower pedestrian walkways without road markings, or tap Erase Path to remove
              any walkway.
            </p>

            <div className="btn-row">
              <button
                type="button"
                className={activeTool === "draw-footpath" ? "btn-primary-sm" : "btn-secondary-sm"}
                style={{ flex: 1 }}
                onClick={() => {
                  onCancelDrawPath();
                  onSetTool("draw-footpath");
                }}
              >
                <Plus size={14} />
                <span>Draw Path</span>
              </button>
              <button
                type="button"
                className={
                  activeTool === "erase-footpath" ? "btn-danger-solid-sm" : "btn-secondary-sm"
                }
                style={{ flex: 1 }}
                onClick={() => {
                  onCancelDrawPath();
                  onSetTool("erase-footpath");
                }}
              >
                <Eraser size={14} />
                <span>Erase Path</span>
              </button>
            </div>

            {activeTool === "draw-footpath" && (
              <div className="studio-box">
                <label className="field-label">
                  <span>Walk Path Width ({defaults.pathWidth} px, narrow)</span>
                  <input
                    type="range"
                    min={2.5}
                    max={6.5}
                    step={0.5}
                    value={defaults.pathWidth}
                    onChange={(e) => onChangeDefaults({ pathWidth: Number(e.target.value) })}
                  />
                </label>

                <div className="studio-draw-status">
                  <strong>{drawingPoints.length}</strong> point{drawingPoints.length === 1 ? "" : "s"}{" "}
                  placed — tap along the pedestrian path
                </div>

                {drawingPoints.length > 0 && (
                  <div className="btn-row">
                    <button type="button" className="btn-secondary-sm" onClick={onUndoDrawPoint}>
                      <Undo2 size={13} />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      className="btn-primary-sm"
                      style={{ flex: 1 }}
                      disabled={drawingPoints.length < 2}
                      onClick={onFinishDrawPath}
                    >
                      <Check size={14} />
                      <span>Finish Path</span>
                    </button>
                    <button type="button" className="btn-secondary-sm" onClick={onCancelDrawPath}>
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeTool === "erase-footpath" && (
              <div className="studio-hint-danger">
                Tap any light sandstone walkway on the map to erase it, or delete below.
              </div>
            )}

            <div className="studio-list-head">Existing Walk Paths ({campus.footpaths.length})</div>
            <div className="studio-item-list">
              {campus.footpaths.map((fp, idx) => (
                <div key={fp.id} className="studio-item-row">
                  <button
                    type="button"
                    className="studio-item-main"
                    onClick={() => {
                      const mid = fp.points[Math.floor(fp.points.length / 2)];
                      if (mid) onFlyToPoint(mid[0], mid[1]);
                    }}
                  >
                    <Footprints size={13} />
                    <span>
                      Walk Path #{idx + 1} ({fp.points.length} pts &middot; w:{fp.width})
                    </span>
                  </button>
                  <button
                    type="button"
                    className="studio-del-icon"
                    title="Delete walk path"
                    onClick={() => onDeleteRoadOrPath(fp.id, "footpath")}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= CARS TAB ================= */}
        {activeTab === "cars" && (
          <div className="studio-section">
            <p className="editor-help">
              Tap any <strong>road</strong> or <strong>parking lot</strong> to place a car. Cars on
              roads automatically align with the lane direction.
            </p>

            <div className="btn-row">
              <button
                type="button"
                className={activeTool === "add-car" ? "btn-primary-sm" : "btn-secondary-sm"}
                style={{ flex: 1 }}
                onClick={() => onSetTool("add-car")}
              >
                <Car size={14} />
                <span>Place Car Mode</span>
              </button>
              <button
                type="button"
                className={activeTool === "browse" ? "btn-primary-sm" : "btn-secondary-sm"}
                onClick={() => onSetTool("browse")}
              >
                Select
              </button>
            </div>

            <div className="studio-box">
              <span className="field-caption">Car Paint Colour</span>
              <div className="swatch-row">
                {CAR_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`color-swatch ${defaults.carColor === hex ? "active" : ""}`}
                    style={{ backgroundColor: hex }}
                    onClick={() => onChangeDefaults({ carColor: hex })}
                    aria-label={`Car color ${hex}`}
                  />
                ))}
              </div>
            </div>

            {selectedCar && (
              <div className="studio-selected-card">
                <div className="studio-selected-head">
                  <strong>Selected Car</strong>
                  <button
                    type="button"
                    className="studio-del-icon"
                    onClick={() => onDeleteCar(selectedCar.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <label className="field-label">
                  <span>Heading Angle ({Math.round(selectedCar.rotationDeg)}&deg;)</span>
                  <input
                    type="range"
                    min={0}
                    max={355}
                    step={5}
                    value={((Math.round(selectedCar.rotationDeg) % 360) + 360) % 360}
                    onChange={(e) =>
                      onUpdateCar({ ...selectedCar, rotationDeg: Number(e.target.value) })
                    }
                  />
                </label>
                <div className="swatch-row">
                  {CAR_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`color-swatch ${selectedCar.color === hex ? "active" : ""}`}
                      style={{ backgroundColor: hex }}
                      onClick={() => onUpdateCar({ ...selectedCar, color: hex })}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="studio-list-head">Placed Cars ({cars.length})</div>
            <div className="studio-item-list">
              {cars.length === 0 && <p className="empty-hint">No cars placed yet.</p>}
              {cars.map((car, idx) => (
                <div
                  key={car.id}
                  className={`studio-item-row ${selectedCar?.id === car.id ? "active" : ""}`}
                >
                  <button
                    type="button"
                    className="studio-item-main"
                    onClick={() => {
                      onSelectProp({ kind: "car", id: car.id });
                      onFlyToPoint(car.x, car.y);
                    }}
                  >
                    <span className="mini-dot" style={{ background: car.color }} />
                    <span>
                      Car #{idx + 1} ({Math.round(car.x)}, {Math.round(car.y)})
                    </span>
                  </button>
                  <button
                    type="button"
                    className="studio-del-icon"
                    onClick={() => onDeleteCar(car.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= HUMAN AVATARS TAB ================= */}
        {activeTab === "humans" && (
          <div className="studio-section">
            <p className="editor-help">
              Tap walkways, lawns, courtyards, or anywhere on campus to add small 3D student/visitor
              avatars.
            </p>

            <div className="btn-row">
              <button
                type="button"
                className={activeTool === "add-human" ? "btn-primary-sm" : "btn-secondary-sm"}
                style={{ flex: 1 }}
                onClick={() => onSetTool("add-human")}
              >
                <UserRound size={14} />
                <span>Add Avatar Mode</span>
              </button>
              <button
                type="button"
                className={activeTool === "browse" ? "btn-primary-sm" : "btn-secondary-sm"}
                onClick={() => onSetTool("browse")}
              >
                Select
              </button>
            </div>

            <div className="studio-box">
              <span className="field-caption">Avatar Outfit Colour</span>
              <div className="swatch-row">
                {SHIRT_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`color-swatch ${defaults.humanShirtColor === hex ? "active" : ""}`}
                    style={{ backgroundColor: hex }}
                    onClick={() => onChangeDefaults({ humanShirtColor: hex })}
                  />
                ))}
              </div>
            </div>

            {selectedHuman && (
              <div className="studio-selected-card">
                <div className="studio-selected-head">
                  <strong>Selected Avatar</strong>
                  <button
                    type="button"
                    className="studio-del-icon"
                    onClick={() => onDeleteHuman(selectedHuman.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <label className="field-label">
                  <span>Facing Direction ({Math.round(selectedHuman.rotationDeg)}&deg;)</span>
                  <input
                    type="range"
                    min={0}
                    max={355}
                    step={15}
                    value={((Math.round(selectedHuman.rotationDeg) % 360) + 360) % 360}
                    onChange={(e) =>
                      onUpdateHuman({ ...selectedHuman, rotationDeg: Number(e.target.value) })
                    }
                  />
                </label>
                <div className="swatch-row">
                  {SHIRT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`color-swatch ${selectedHuman.shirtColor === hex ? "active" : ""}`}
                      style={{ backgroundColor: hex }}
                      onClick={() => onUpdateHuman({ ...selectedHuman, shirtColor: hex })}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="studio-list-head">Placed Avatars ({humans.length})</div>
            <div className="studio-item-list">
              {humans.length === 0 && <p className="empty-hint">No avatars placed yet.</p>}
              {humans.map((h, idx) => (
                <div
                  key={h.id}
                  className={`studio-item-row ${selectedHuman?.id === h.id ? "active" : ""}`}
                >
                  <button
                    type="button"
                    className="studio-item-main"
                    onClick={() => {
                      onSelectProp({ kind: "human", id: h.id });
                      onFlyToPoint(h.x, h.y);
                    }}
                  >
                    <span className="mini-dot" style={{ background: h.shirtColor }} />
                    <span>
                      Avatar #{idx + 1} ({Math.round(h.x)}, {Math.round(h.y)})
                    </span>
                  </button>
                  <button
                    type="button"
                    className="studio-del-icon"
                    onClick={() => onDeleteHuman(h.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= TRASH BINS TAB ================= */}
        {activeTab === "bins" && (
          <div className="studio-section">
            <p className="editor-help">
              Enter a label below and tap anywhere on campus to add a named 3D trash bin. Click any
              bin to rename or remove it.
            </p>

            <div className="studio-box">
              <label className="field-label">
                <span>New Trash Bin Name</span>
                <input
                  type="text"
                  value={defaults.binName}
                  onChange={(e) => onChangeDefaults({ binName: e.target.value })}
                  placeholder="e.g. Library Courtyard Bin"
                />
              </label>

              <div className="btn-row">
                <button
                  type="button"
                  className={activeTool === "add-bin" ? "btn-primary-sm" : "btn-secondary-sm"}
                  style={{ flex: 1 }}
                  onClick={() => onSetTool("add-bin")}
                >
                  <Plus size={14} />
                  <span>Tap Map to Place Bin</span>
                </button>
                <button
                  type="button"
                  className={activeTool === "browse" ? "btn-primary-sm" : "btn-secondary-sm"}
                  onClick={() => onSetTool("browse")}
                >
                  Select
                </button>
              </div>
            </div>

            {selectedBin && (
              <div className="studio-selected-card">
                <div className="studio-selected-head">
                  <strong>Edit Trash Bin</strong>
                  <button
                    type="button"
                    className="studio-del-icon"
                    onClick={() => onDeleteBin(selectedBin.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <label className="field-label">
                  <span>Bin Name</span>
                  <input
                    type="text"
                    value={editBinName}
                    onChange={(e) => setEditBinName(e.target.value)}
                  />
                </label>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn-primary-sm"
                    style={{ flex: 1 }}
                    onClick={() =>
                      onUpdateBin({ ...selectedBin, name: editBinName.trim() || "Campus Trash Bin" })
                    }
                  >
                    <Check size={14} />
                    <span>Save Name</span>
                  </button>
                  <button
                    type="button"
                    className="btn-danger-sm"
                    onClick={() => onDeleteBin(selectedBin.id)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            )}

            <div className="studio-list-head">Campus Trash Bins ({bins.length})</div>
            <div className="studio-item-list">
              {bins.length === 0 && <p className="empty-hint">No trash bins placed yet.</p>}
              {bins.map((bin) => (
                <div
                  key={bin.id}
                  className={`studio-item-row ${selectedBin?.id === bin.id ? "active" : ""}`}
                >
                  <button
                    type="button"
                    className="studio-item-main"
                    onClick={() => {
                      onSelectProp({ kind: "trashBin", id: bin.id });
                      onFlyToPoint(bin.x, bin.y);
                    }}
                  >
                    <Trash2 size={13} />
                    <span>{bin.name}</span>
                  </button>
                  <button
                    type="button"
                    className="studio-del-icon"
                    onClick={() => onDeleteBin(bin.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= GATES TAB ================= */}
        {activeTab === "gates" && (
          <div className="studio-section">
            <p className="editor-help">
              Name and place stylized 3D university gates anywhere (auto-aligns across roads). Click
              any gate to rename, rotate, resize, or remove it.
            </p>

            <div className="studio-box">
              <label className="field-label">
                <span>New Gate Name</span>
                <input
                  type="text"
                  value={defaults.gateName}
                  onChange={(e) => onChangeDefaults({ gateName: e.target.value })}
                  placeholder="e.g. UCU Main Gate"
                />
              </label>

              <label className="field-label">
                <span>Gate Span Width ({defaults.gateWidth} px)</span>
                <input
                  type="range"
                  min={10}
                  max={26}
                  step={1}
                  value={defaults.gateWidth}
                  onChange={(e) => onChangeDefaults({ gateWidth: Number(e.target.value) })}
                />
              </label>

              <div className="btn-row">
                <button
                  type="button"
                  className={activeTool === "add-gate" ? "btn-primary-sm" : "btn-secondary-sm"}
                  style={{ flex: 1 }}
                  onClick={() => onSetTool("add-gate")}
                >
                  <Plus size={14} />
                  <span>Tap Map to Place Gate</span>
                </button>
                <button
                  type="button"
                  className={activeTool === "browse" ? "btn-primary-sm" : "btn-secondary-sm"}
                  onClick={() => onSetTool("browse")}
                >
                  Select
                </button>
              </div>
            </div>

            {selectedGate && (
              <div className="studio-selected-card">
                <div className="studio-selected-head">
                  <strong>Edit Gate</strong>
                  <button
                    type="button"
                    className="studio-del-icon"
                    onClick={() => onDeleteGate(selectedGate.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <label className="field-label">
                  <span>Gate Name</span>
                  <input
                    type="text"
                    value={editGateName}
                    onChange={(e) => setEditGateName(e.target.value)}
                  />
                </label>
                <label className="field-label">
                  <span>Gate Angle ({Math.round(selectedGate.rotationDeg)}&deg;)</span>
                  <input
                    type="range"
                    min={0}
                    max={355}
                    step={5}
                    value={((Math.round(selectedGate.rotationDeg) % 360) + 360) % 360}
                    onChange={(e) =>
                      onUpdateGate({ ...selectedGate, rotationDeg: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="field-label">
                  <span>Gate Span ({selectedGate.width ?? 16} px)</span>
                  <input
                    type="range"
                    min={10}
                    max={26}
                    step={1}
                    value={selectedGate.width ?? 16}
                    onChange={(e) =>
                      onUpdateGate({ ...selectedGate, width: Number(e.target.value) })
                    }
                  />
                </label>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn-primary-sm"
                    style={{ flex: 1 }}
                    onClick={() =>
                      onUpdateGate({ ...selectedGate, name: editGateName.trim() || "Campus Gate" })
                    }
                  >
                    <Check size={14} />
                    <span>Save Gate</span>
                  </button>
                  <button
                    type="button"
                    className="btn-danger-sm"
                    onClick={() => onDeleteGate(selectedGate.id)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            )}

            <div className="studio-list-head">Campus Gates ({gates.length})</div>
            <div className="studio-item-list">
              {gates.length === 0 && <p className="empty-hint">No gates added yet.</p>}
              {gates.map((gate) => (
                <div
                  key={gate.id}
                  className={`studio-item-row ${selectedGate?.id === gate.id ? "active" : ""}`}
                >
                  <button
                    type="button"
                    className="studio-item-main"
                    onClick={() => {
                      onSelectProp({ kind: "gate", id: gate.id });
                      onFlyToPoint(gate.x, gate.y);
                    }}
                  >
                    <Navigation size={13} />
                    <span>{gate.name}</span>
                  </button>
                  <button
                    type="button"
                    className="studio-del-icon"
                    onClick={() => onDeleteGate(gate.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= TREES TAB ================= */}
        {activeTab === "trees" && (
          <div className="studio-section">
            <p className="editor-help">
              Plant stylized 3D trees anywhere on campus lawns, or switch to Erase Tree and tap any
              tree to remove it.
            </p>

            <div className="btn-row">
              <button
                type="button"
                className={activeTool === "add-tree" ? "btn-primary-sm" : "btn-secondary-sm"}
                style={{ flex: 1 }}
                onClick={() => onSetTool("add-tree")}
              >
                <Trees size={14} />
                <span>Plant Tree</span>
              </button>
              <button
                type="button"
                className={activeTool === "erase-tree" ? "btn-danger-solid-sm" : "btn-secondary-sm"}
                style={{ flex: 1 }}
                onClick={() => onSetTool("erase-tree")}
              >
                <Eraser size={14} />
                <span>Erase Tree</span>
              </button>
            </div>

            {activeTool === "add-tree" && (
              <div className="studio-box">
                <label className="field-label">
                  <span>Tree Canopy Size ({defaults.treeRadius.toFixed(1)})</span>
                  <input
                    type="range"
                    min={2.6}
                    max={5.6}
                    step={0.3}
                    value={defaults.treeRadius}
                    onChange={(e) => onChangeDefaults({ treeRadius: Number(e.target.value) })}
                  />
                </label>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn-secondary-sm"
                    style={{ flex: 1 }}
                    onClick={() => onChangeDefaults({ treeRadius: 3.0 })}
                  >
                    Small
                  </button>
                  <button
                    type="button"
                    className="btn-secondary-sm"
                    style={{ flex: 1 }}
                    onClick={() => onChangeDefaults({ treeRadius: 4.1 })}
                  >
                    Medium
                  </button>
                  <button
                    type="button"
                    className="btn-secondary-sm"
                    style={{ flex: 1 }}
                    onClick={() => onChangeDefaults({ treeRadius: 5.2 })}
                  >
                    Large
                  </button>
                </div>
              </div>
            )}

            {activeTool === "erase-tree" && (
              <div className="studio-hint-danger">
                Tap any 3D tree canopy on the map to remove it immediately.
              </div>
            )}

            <div className="studio-box" style={{ textAlign: "center" }}>
              <strong>{campus.trees.length}</strong> stylized trees currently modeled on campus
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
