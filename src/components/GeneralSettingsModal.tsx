import React, { useEffect, useState } from "react";
import {
  CloudUpload,
  Database,
  Download,
  FolderSync,
  RotateCcw,
  Save,
  Settings,
  Upload,
  X,
} from "lucide-react";
import {
  DEFAULT_GENERAL_SETTINGS,
  type AuthState,
  type DbStorageInfo,
  type GeneralSettings,
  type StorageMode,
} from "../types/settings";

interface GeneralSettingsModalProps {
  settings: GeneralSettings;
  dbInfo: DbStorageInfo | null;
  storageMode: StorageMode;
  auth: AuthState;
  githubSyncConfigured: boolean;
  onSave: (next: GeneralSettings) => Promise<void>;
  onSyncStatic?: () => Promise<void>;
  onPublishGithub?: () => Promise<void>;
  onExportCampus: () => void;
  onExportTags: () => void;
  onImportTags: (file: File) => void;
  onClose: () => void;
}

export const GeneralSettingsModal: React.FC<GeneralSettingsModalProps> = ({
  settings,
  dbInfo,
  storageMode,
  auth,
  githubSyncConfigured,
  onSave,
  onSyncStatic,
  onPublishGithub,
  onExportCampus,
  onExportTags,
  onImportTags,
  onClose,
}) => {
  const [form, setForm] = useState<GeneralSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const storageHeading =
    storageMode === "sqlite"
      ? `Connected to Local SQLite (${auth.username || "admin"})`
      : storageMode === "netlify-blobs"
        ? `Connected to Live Netlify Blobs (${auth.username || "admin"})`
        : "Static Read-Only Fallback Mode";

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="settings-modal-card">
        <div className="settings-head">
          <div className="settings-title-row">
            <span className="settings-icon-badge">
              <Settings size={16} />
            </span>
            <div>
              <span className="editor-kicker">ADMIN GENERAL SETTINGS &amp; SYNC</span>
              <h2 id="settings-modal-title">Campus, Storage &amp; Deployment</h2>
            </div>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close settings">
            <X size={16} />
          </button>
        </div>

        <form className="settings-body" onSubmit={handleSubmit}>
          {/* Storage & Sync Status Banner */}
          <div className="db-status-card">
            <Database size={16} className="db-status-icon" />
            <div className="db-status-text">
              <strong>{storageHeading}</strong>
              {dbInfo ? (
                <p>
                  <code>{dbInfo.dbFile}</code> ({Math.max(1, Math.round(dbInfo.dbSizeBytes / 1024))} KB) &middot;{" "}
                  <code>{dbInfo.uploadsFolder}</code> ({dbInfo.uploadFileCount} files) &middot;{" "}
                  {dbInfo.tagsCount} tags
                </p>
              ) : (
                <p>All Admin edits persist securely on the server for every visitor.</p>
              )}

              <div className="btn-row" style={{ marginTop: 8, flexWrap: "wrap" }}>
                {storageMode === "sqlite" && onSyncStatic && (
                  <button
                    type="button"
                    className="btn-secondary-sm"
                    disabled={syncing}
                    onClick={async () => {
                      setSyncing(true);
                      try {
                        await onSyncStatic();
                      } finally {
                        setSyncing(false);
                      }
                    }}
                  >
                    <FolderSync size={13} />
                    <span>{syncing ? "Syncing..." : "Sync SQLite to public/ for Git"}</span>
                  </button>
                )}

                {githubSyncConfigured && onPublishGithub && (
                  <button
                    type="button"
                    className="btn-primary-sm"
                    disabled={syncing}
                    onClick={async () => {
                      setSyncing(true);
                      try {
                        await onPublishGithub();
                      } finally {
                        setSyncing(false);
                      }
                    }}
                  >
                    <CloudUpload size={13} />
                    <span>{syncing ? "Publishing..." : "Push Live Edits to GitHub"}</span>
                  </button>
                )}

                <button type="button" className="btn-secondary-sm" onClick={onExportCampus}>
                  <Download size={13} />
                  <span>campus.json</span>
                </button>
                <button type="button" className="btn-secondary-sm" onClick={onExportTags}>
                  <Download size={13} />
                  <span>tags.json</span>
                </button>
                <label className="btn-secondary-sm" style={{ cursor: "pointer" }}>
                  <Upload size={13} />
                  <span>Import Tags</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) onImportTags(file);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="settings-grid">
            <label className="field-label">
              <span>Campus Name</span>
              <input
                type="text"
                value={form.campusTitle}
                onChange={(e) => setForm({ ...form, campusTitle: e.target.value })}
                required
              />
            </label>

            <label className="field-label">
              <span>Domain Label</span>
              <input
                type="text"
                value={form.domainLabel}
                onChange={(e) => setForm({ ...form, domainLabel: e.target.value })}
                required
              />
            </label>
          </div>

          <label className="field-label">
            <span>Hero Headline</span>
            <input
              type="text"
              value={form.heroHeadline}
              onChange={(e) => setForm({ ...form, heroHeadline: e.target.value })}
              required
            />
          </label>

          <label className="field-label">
            <span>Hero Subtitle</span>
            <textarea
              rows={2}
              value={form.heroSubtitle}
              onChange={(e) => setForm({ ...form, heroSubtitle: e.target.value })}
              required
            />
          </label>

          <label className="field-label">
            <span>Footer Copyright Text</span>
            <input
              type="text"
              value={form.copyrightText}
              onChange={(e) => setForm({ ...form, copyrightText: e.target.value })}
              required
            />
          </label>

          <div className="settings-grid">
            <label className="field-label">
              <span>Campus Lawn Colour</span>
              <div className="color-input-row">
                <input
                  type="color"
                  value={form.baseLawnColor}
                  onChange={(e) => setForm({ ...form, baseLawnColor: e.target.value })}
                />
                <code>{form.baseLawnColor}</code>
              </div>
            </label>

            <label className="field-label">
              <span>Default Map Camera</span>
              <select
                value={form.defaultCameraView}
                onChange={(e) =>
                  setForm({ ...form, defaultCameraView: e.target.value as "3d" | "top" })
                }
              >
                <option value="3d">3D Architectural Overview</option>
                <option value="top">Top-Down Plan View</option>
              </select>
            </label>
          </div>

          <label className="field-label">
            <span>Sunlight Brightness ({Math.round(form.sunBrightness * 100)}%)</span>
            <input
              type="range"
              min={0.85}
              max={2.0}
              step={0.05}
              value={form.sunBrightness}
              onChange={(e) => setForm({ ...form, sunBrightness: Number(e.target.value) })}
            />
          </label>

          <div className="toggle-row-group">
            <label className="checkbox-pill">
              <input
                type="checkbox"
                checked={form.showFloatingTags}
                onChange={(e) => setForm({ ...form, showFloatingTags: e.target.checked })}
              />
              <span>Show Floating Campus Tags</span>
            </label>

            <label className="checkbox-pill">
              <input
                type="checkbox"
                checked={form.enableShadows}
                onChange={(e) => setForm({ ...form, enableShadows: e.target.checked })}
              />
              <span>Soft 3D Sunlight Shadows</span>
            </label>
          </div>

          <div className="settings-footer">
            <button
              type="button"
              className="btn-secondary-sm"
              onClick={() => setForm(DEFAULT_GENERAL_SETTINGS)}
            >
              <RotateCcw size={14} />
              <span>Restore Defaults</span>
            </button>
            <button type="submit" className="btn-primary-sm" disabled={saving} style={{ flex: 1 }}>
              <Save size={14} />
              <span>{saving ? "Saving..." : "Save General Settings"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
