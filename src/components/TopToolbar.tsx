import React from "react";
import {
  CheckCircle2,
  Eye,
  FileDown,
  Home,
  Layers,
  Loader2,
  Lock,
  LogOut,
  MapPinPlus,
  PenTool,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import type { SaveSyncStatus } from "../services/storageApi";
import type { AuthState } from "../types/settings";
import type { AppMode } from "../types/tags";

interface TopToolbarProps {
  mode: AppMode;
  auth: AuthState;
  saveStatus?: SaveSyncStatus;
  onModeChange: (mode: AppMode) => void;
  onOpenAdminLogin: () => void;
  onLogout: () => void;
  compareAmount: number;
  onCompareChange: (val: number) => void;
  addTagMode: boolean;
  onToggleAddTagMode: () => void;
  mapStudioOpen: boolean;
  onToggleMapStudio: () => void;
  footprintEditorOpen: boolean;
  onToggleFootprintEditor: () => void;
  onOpenSettings: () => void;
  onDownloadPdf: () => void;
  exportingPdf: boolean;
  onBackToHero: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  mode,
  auth,
  saveStatus = "idle",
  onModeChange,
  onOpenAdminLogin,
  onLogout,
  compareAmount,
  onCompareChange,
  addTagMode,
  onToggleAddTagMode,
  mapStudioOpen,
  onToggleMapStudio,
  footprintEditorOpen,
  onToggleFootprintEditor,
  onOpenSettings,
  onDownloadPdf,
  exportingPdf,
  onBackToHero,
}) => {
  return (
    <div className="map-topbar">
      <div className="topbar-group">
        <button
          type="button"
          className="topbar-home-btn"
          onClick={onBackToHero}
          title="Return to map.ucu.ac.ug Hero"
        >
          <Home size={15} />
          <span className="hide-sm">Home</span>
        </button>

        {/* Authenticated Admins can switch Guest/Admin preview; Guests see secure Admin Login button */}
        {auth.authenticated ? (
          <div className="mode-segmented" role="group" aria-label="Map Mode">
            <button
              type="button"
              className={`seg-btn ${mode === "viewer" ? "active" : ""}`}
              onClick={() => onModeChange("viewer")}
              title="Preview as Guest Visitor"
            >
              <Eye size={14} />
              <span>Guest</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${mode === "admin" ? "active admin" : ""}`}
              onClick={() => onModeChange("admin")}
              title={`Signed in as ${auth.username || "Admin"}`}
            >
              <ShieldCheck size={14} />
              <span>Admin</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="topbar-action-btn"
            onClick={onOpenAdminLogin}
            title="Admin sign-in (username & password required)"
          >
            <Lock size={14} />
            <span className="hide-sm">Admin Login</span>
          </button>
        )}

        {/* Download Top-View Full Campus PDF (available in both Guest & Admin) */}
        <button
          type="button"
          className="topbar-action-btn"
          onClick={onDownloadPdf}
          disabled={exportingPdf}
          title="Download print-ready top-down PDF of the full campus map"
        >
          <FileDown size={14} />
          <span className="hide-sm">{exportingPdf ? "PDF..." : "PDF Map"}</span>
        </button>

        {/* Admin-only Map Studio, Tagging, Footprint, Settings & Logout */}
        {auth.authenticated && mode === "admin" && (
          <>
            <button
              type="button"
              className={`topbar-action-btn ${addTagMode ? "active" : ""}`}
              onClick={onToggleAddTagMode}
              title="Tap any point on the map to add a tag"
            >
              <MapPinPlus size={14} />
              <span className="hide-sm">Tag</span>
            </button>

            <button
              type="button"
              className={`topbar-action-btn ${mapStudioOpen ? "active" : ""}`}
              onClick={onToggleMapStudio}
              title="Draw/erase roads & walk paths, add cars, avatars, trash bins, gates & trees"
            >
              <SlidersHorizontal size={14} />
              <span className="hide-sm">Studio</span>
            </button>

            <button
              type="button"
              className={`topbar-action-btn ${footprintEditorOpen ? "active" : ""}`}
              onClick={onToggleFootprintEditor}
              title="Edit building footprints & heights"
            >
              <PenTool size={14} />
              <span className="hide-sm">Buildings</span>
            </button>

            <button
              type="button"
              className="topbar-action-btn"
              onClick={onOpenSettings}
              title="Campus Settings, Storage & GitHub Sync"
            >
              <Settings size={14} />
            </button>

            <button
              type="button"
              className="topbar-action-btn"
              onClick={onLogout}
              title={`Sign out (${auth.username || "Admin"})`}
            >
              <LogOut size={14} />
            </button>

            {saveStatus !== "idle" && (
              <span
                className={`save-status-pill ${saveStatus}`}
                title={
                  saveStatus === "saving"
                    ? "Saving changes to database..."
                    : saveStatus === "saved"
                      ? "All changes saved live"
                      : "Save failed — check connection or sign in again"
                }
              >
                {saveStatus === "saving" ? (
                  <Loader2 size={12} className="spin-icon" />
                ) : (
                  <CheckCircle2 size={12} />
                )}
                <span className="hide-sm">
                  {saveStatus === "saving"
                    ? "Saving"
                    : saveStatus === "saved"
                      ? "Saved"
                      : "Error"}
                </span>
              </span>
            )}
          </>
        )}
      </div>

      {/* Compare Slider: Fade between 3D Illustrated Model and original campus.png */}
      <div className="compare-control" title="Fade between 3D model and original campus.png">
        <Layers size={14} className="compare-icon" />
        <label htmlFor="compare-slider" className="compare-label">
          Compare
        </label>
        <input
          id="compare-slider"
          type="range"
          min={0}
          max={100}
          value={Math.round(compareAmount * 100)}
          onChange={(e) => onCompareChange(Number(e.target.value) / 100)}
          className="compare-range"
        />
        <span className="compare-val">{Math.round(compareAmount * 100)}%</span>
      </div>
    </div>
  );
};
