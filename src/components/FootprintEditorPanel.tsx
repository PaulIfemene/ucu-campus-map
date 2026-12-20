import React from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  Check,
  Download,
  Maximize2,
  Minimize2,
  Move,
  Plus,
  RotateCcw,
  RotateCw,
  SquarePlus,
  Trash2,
  X,
} from "lucide-react";
import type { BuildingFootprint, Point2D, RoofType } from "../types/campus";

interface FootprintEditorPanelProps {
  selectedBuilding: BuildingFootprint | null;
  drawingMode: boolean;
  quickAddMode: boolean;
  moveBuildingMode: boolean;
  drawingPoints: Point2D[];
  onStartQuickAdd: () => void;
  onCancelQuickAdd: () => void;
  onStartDrawing: () => void;
  onFinishDrawing: () => void;
  onCancelDrawing: () => void;
  onToggleMoveBuildingMode: () => void;
  onNudgeBuilding: (building: BuildingFootprint, dx: number, dy: number) => void;
  onScaleBuilding: (building: BuildingFootprint, factorX: number, factorY: number) => void;
  onRotateBuilding: (building: BuildingFootprint, deltaDeg: number) => void;
  onUpdateBuilding: (updated: BuildingFootprint) => void;
  onDeleteBuilding: (id: string) => void;
  onAddVertex: (building: BuildingFootprint) => void;
  onRemoveLastVertex: (building: BuildingFootprint) => void;
  onSaveExportCampus: () => void;
  onResetCampus: () => void;
  onClose: () => void;
}

export const FootprintEditorPanel: React.FC<FootprintEditorPanelProps> = ({
  selectedBuilding,
  drawingMode,
  quickAddMode,
  moveBuildingMode,
  drawingPoints,
  onStartQuickAdd,
  onCancelQuickAdd,
  onStartDrawing,
  onFinishDrawing,
  onCancelDrawing,
  onToggleMoveBuildingMode,
  onNudgeBuilding,
  onScaleBuilding,
  onRotateBuilding,
  onUpdateBuilding,
  onDeleteBuilding,
  onAddVertex,
  onRemoveLastVertex,
  onSaveExportCampus,
  onResetCampus,
  onClose,
}) => {
  return (
    <aside className="editor-floating-card" aria-label="Admin Building Editor">
      <div className="editor-card-head">
        <div>
          <span className="editor-kicker">ADMIN BUILDING EDITOR</span>
          <h3>Add, Move &amp; Scale Buildings</h3>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          onClick={onClose}
          aria-label="Close Building Editor"
        >
          <X size={16} />
        </button>
      </div>

      {/* Add New Building Controls */}
      <div className="editor-section">
        {!drawingMode && !quickAddMode ? (
          <div className="btn-row">
            <button
              type="button"
              className="btn-primary-sm"
              style={{ flex: 1 }}
              onClick={onStartQuickAdd}
              title="Tap anywhere on campus to place a ready-made rectangular building"
            >
              <Box size={14} />
              <span>Quick Add Box</span>
            </button>
            <button
              type="button"
              className="btn-secondary-sm"
              style={{ flex: 1 }}
              onClick={onStartDrawing}
              title="Click custom corners for L-shaped, U-shaped, or complex buildings"
            >
              <SquarePlus size={14} />
              <span>Draw Polygon</span>
            </button>
          </div>
        ) : quickAddMode ? (
          <div className="drawing-box">
            <p className="helper-text">
              Tap anywhere on the 3D campus map to spawn a new building, then move, scale, or
              rotate it.
            </p>
            <button type="button" className="btn-secondary-sm full-width" onClick={onCancelQuickAdd}>
              Cancel Quick Add
            </button>
          </div>
        ) : (
          <div className="drawing-box">
            <p className="helper-text">
              Tap corners on the map ({drawingPoints.length} point
              {drawingPoints.length === 1 ? "" : "s"} placed). Need at least 3 corners.
            </p>
            <div className="btn-row">
              <button
                type="button"
                className="btn-primary-sm"
                style={{ flex: 1 }}
                disabled={drawingPoints.length < 3}
                onClick={onFinishDrawing}
              >
                <Check size={14} />
                <span>Finish Building</span>
              </button>
              <button type="button" className="btn-secondary-sm" onClick={onCancelDrawing}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Selected Building Controls (Works identically for BOTH new and existing buildings!) */}
      {selectedBuilding ? (
        <div className="editor-section">
          <div className="selected-bldg-bar">
            <strong>{selectedBuilding.name || selectedBuilding.id}</strong>
            <span className="pill-badge">{selectedBuilding.points.length} corners</span>
          </div>
          <p className="helper-text">
            Drag the <strong>blue center orb</strong> to move, drag <strong>pink spheres</strong> to
            reshape corners, or use the precision Move, Scale &amp; Rotate tools below.
          </p>

          {/* Move Building Controls */}
          <div className="transform-box">
            <div className="transform-box-head">
              <span className="transform-label">
                <Move size={12} /> Move Position
              </span>
              <button
                type="button"
                className={`mini-toggle-btn ${moveBuildingMode ? "active" : ""}`}
                onClick={onToggleMoveBuildingMode}
              >
                {moveBuildingMode ? "Tap Map Now..." : "Tap Map to Move"}
              </button>
            </div>
            <div className="nudge-row">
              <button
                type="button"
                className="transform-chip-btn"
                title="Move West"
                onClick={() => onNudgeBuilding(selectedBuilding, -3, 0)}
              >
                <ArrowLeft size={13} />
              </button>
              <button
                type="button"
                className="transform-chip-btn"
                title="Move North"
                onClick={() => onNudgeBuilding(selectedBuilding, 0, -3)}
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                className="transform-chip-btn"
                title="Move South"
                onClick={() => onNudgeBuilding(selectedBuilding, 0, 3)}
              >
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                className="transform-chip-btn"
                title="Move East"
                onClick={() => onNudgeBuilding(selectedBuilding, 3, 0)}
              >
                <ArrowRight size={13} />
              </button>
            </div>
          </div>

          {/* Scale & Rotate Controls */}
          <div className="transform-box">
            <div className="transform-box-head">
              <span className="transform-label">
                <Maximize2 size={12} /> Scale Footprint
              </span>
            </div>
            <div className="transform-grid-4">
              <button
                type="button"
                className="transform-chip-btn"
                onClick={() => onScaleBuilding(selectedBuilding, 0.9, 0.9)}
                title="Shrink uniformly by 10%"
              >
                <Minimize2 size={11} /> -10%
              </button>
              <button
                type="button"
                className="transform-chip-btn"
                onClick={() => onScaleBuilding(selectedBuilding, 0.95, 0.95)}
                title="Shrink uniformly by 5%"
              >
                -5%
              </button>
              <button
                type="button"
                className="transform-chip-btn"
                onClick={() => onScaleBuilding(selectedBuilding, 1.05, 1.05)}
                title="Enlarge uniformly by 5%"
              >
                +5%
              </button>
              <button
                type="button"
                className="transform-chip-btn"
                onClick={() => onScaleBuilding(selectedBuilding, 1.1, 1.1)}
                title="Enlarge uniformly by 10%"
              >
                <Maximize2 size={11} /> +10%
              </button>
            </div>

            <div className="transform-grid-4">
              <button
                type="button"
                className="transform-chip-btn"
                onClick={() => onScaleBuilding(selectedBuilding, 0.92, 1)}
                title="Make building narrower along its front facade"
              >
                Width -
              </button>
              <button
                type="button"
                className="transform-chip-btn"
                onClick={() => onScaleBuilding(selectedBuilding, 1.08, 1)}
                title="Make building wider along its front facade"
              >
                Width +
              </button>
              <button
                type="button"
                className="transform-chip-btn"
                onClick={() => onScaleBuilding(selectedBuilding, 1, 0.92)}
                title="Make building shallower"
              >
                Depth -
              </button>
              <button
                type="button"
                className="transform-chip-btn"
                onClick={() => onScaleBuilding(selectedBuilding, 1, 1.08)}
                title="Make building deeper"
              >
                Depth +
              </button>
            </div>

            <div className="transform-grid-4">
              <button
                type="button"
                className="transform-chip-btn"
                onClick={() => onRotateBuilding(selectedBuilding, -15)}
                title="Rotate counter-clockwise 15°"
              >
                <RotateCcw size={11} /> 15&deg;
              </button>
              <button
                type="button"
                className="transform-chip-btn"
                onClick={() => onRotateBuilding(selectedBuilding, -5)}
                title="Rotate counter-clockwise 5°"
              >
                -5&deg;
              </button>
              <button
                type="button"
                className="transform-chip-btn"
                onClick={() => onRotateBuilding(selectedBuilding, 5)}
                title="Rotate clockwise 5°"
              >
                +5&deg;
              </button>
              <button
                type="button"
                className="transform-chip-btn"
                onClick={() => onRotateBuilding(selectedBuilding, 15)}
                title="Rotate clockwise 15°"
              >
                <RotateCw size={11} /> 15&deg;
              </button>
            </div>
          </div>

          <label className="field-label">
            <span>Height ({selectedBuilding.height.toFixed(1)} u)</span>
            <input
              type="range"
              min={2.5}
              max={24}
              step={0.5}
              value={selectedBuilding.height}
              onChange={(e) =>
                onUpdateBuilding({ ...selectedBuilding, height: Number(e.target.value) })
              }
            />
          </label>

          <div className="field-grid-2">
            <label className="field-label">
              <span>Floors</span>
              <input
                type="number"
                min={1}
                max={8}
                value={selectedBuilding.floors}
                onChange={(e) => {
                  const nextFloors = Math.max(1, Math.min(8, Number(e.target.value) || 1));
                  const nextHeight = Math.max(3.6, Math.min(24, nextFloors * 3.5 + 1.0));
                  onUpdateBuilding({
                    ...selectedBuilding,
                    floors: nextFloors,
                    height: nextHeight,
                  });
                }}
              />
            </label>

            <label className="field-label">
              <span>Roof Type</span>
              <select
                value={selectedBuilding.roofType}
                onChange={(e) =>
                  onUpdateBuilding({
                    ...selectedBuilding,
                    roofType: e.target.value as RoofType,
                  })
                }
              >
                <option value="hipped">Hipped</option>
                <option value="gabled">Gabled</option>
                <option value="flat">Flat</option>
              </select>
            </label>
          </div>

          <div className="field-grid-2">
            <label className="field-label">
              <span>Roof Colour</span>
              <div className="color-input-row">
                <input
                  type="color"
                  value={selectedBuilding.roofColor}
                  onChange={(e) =>
                    onUpdateBuilding({ ...selectedBuilding, roofColor: e.target.value })
                  }
                />
                <code>{selectedBuilding.roofColor}</code>
              </div>
            </label>

            <label className="field-label">
              <span>Front Edge</span>
              <select
                value={selectedBuilding.frontSide ?? 0}
                onChange={(e) =>
                  onUpdateBuilding({ ...selectedBuilding, frontSide: Number(e.target.value) })
                }
              >
                {selectedBuilding.points.map((_, idx) => (
                  <option key={idx} value={idx}>
                    Side #{idx + 1}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn-secondary-sm"
              style={{ flex: 1 }}
              onClick={() => onAddVertex(selectedBuilding)}
              title="Split longest edge to add a corner vertex"
            >
              <Plus size={14} />
              <span>Add Corner</span>
            </button>
            <button
              type="button"
              className="btn-secondary-sm"
              style={{ flex: 1 }}
              disabled={selectedBuilding.points.length <= 3}
              onClick={() => onRemoveLastVertex(selectedBuilding)}
            >
              <span>Remove Corner</span>
            </button>
          </div>

          <button
            type="button"
            className="btn-danger-sm full-width"
            onClick={() => onDeleteBuilding(selectedBuilding.id)}
          >
            <Trash2 size={14} />
            <span>Delete Building</span>
          </button>
        </div>
      ) : (
        <div className="editor-section">
          <p className="helper-text">
            Tap any existing or newly added 3D building on the map to move, scale, rotate, reshape
            corners, adjust floors/height, or delete it.
          </p>
        </div>
      )}

      {/* Save / Export campus.json */}
      <div className="editor-footer-actions">
        <button type="button" className="btn-dark-sm" onClick={onSaveExportCampus}>
          <Download size={14} />
          <span>Export campus.json</span>
        </button>
        <button
          type="button"
          className="btn-secondary-sm"
          onClick={onResetCampus}
          title="Restore bundled campus.json"
        >
          <RotateCcw size={14} />
          <span>Reset</span>
        </button>
      </div>
    </aside>
  );
};
