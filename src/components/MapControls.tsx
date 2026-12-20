import React from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Compass,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  Scan,
} from "lucide-react";

interface MapControlsProps {
  inBuildingView: boolean;
  onExitBuildingView: () => void;
  onRotateLeft: () => void;
  onRotateRight: () => void;
  onTiltUp: () => void;
  onTiltDown: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetTop: () => void;
  onResetOverview: () => void;
}

export const MapControls: React.FC<MapControlsProps> = ({
  inBuildingView,
  onExitBuildingView,
  onRotateLeft,
  onRotateRight,
  onTiltUp,
  onTiltDown,
  onZoomIn,
  onZoomOut,
  onResetTop,
  onResetOverview,
}) => {
  return (
    <>
      {inBuildingView && (
        <button
          type="button"
          className="building-back-btn"
          onClick={onExitBuildingView}
        >
          <ArrowLeft size={16} />
          <span>Back to Map</span>
        </button>
      )}

      <div className="map-controls-dock" aria-label="3D Map Camera Controls">
        <div className="ctrl-group">
          <button type="button" className="ctrl-btn" onClick={onZoomIn} title="Zoom In">
            <Plus size={16} />
          </button>
          <button type="button" className="ctrl-btn" onClick={onZoomOut} title="Zoom Out">
            <Minus size={16} />
          </button>
        </div>

        <div className="ctrl-group">
          <button type="button" className="ctrl-btn" onClick={onRotateLeft} title="Rotate Left">
            <RotateCcw size={15} />
          </button>
          <button type="button" className="ctrl-btn" onClick={onRotateRight} title="Rotate Right">
            <RotateCw size={15} />
          </button>
        </div>

        <div className="ctrl-group">
          <button type="button" className="ctrl-btn" onClick={onTiltUp} title="Tilt Higher">
            <ChevronUp size={16} />
          </button>
          <button type="button" className="ctrl-btn" onClick={onTiltDown} title="Tilt Lower">
            <ChevronDown size={16} />
          </button>
        </div>

        <div className="ctrl-group">
          <button
            type="button"
            className="ctrl-btn ctrl-btn-labeled"
            onClick={onResetTop}
            title="Reset to Top-Down View"
          >
            <Scan size={15} />
            <span>Top</span>
          </button>
          <button
            type="button"
            className="ctrl-btn ctrl-btn-labeled"
            onClick={onResetOverview}
            title="3D Campus Overview"
          >
            <Compass size={15} />
            <span>3D</span>
          </button>
        </div>
      </div>
    </>
  );
};
