import React, { useEffect, useState } from "react";
import {
  Building2,
  Camera,
  Compass,
  Crosshair,
  Download,
  Expand,
  Image as ImageIcon,
  ImageOff,
  Layers,
  MapPin,
  Navigation,
  Pencil,
  PenTool,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { deleteMediaFile, uploadMediaFile } from "../services/storageApi";
import type { BuildingFootprint, FloorNote } from "../types/campus";
import type { MediaItem } from "../types/settings";
import {
  getTagTypeMeta,
  TAG_TYPES,
  type AppMode,
  type CampusTag,
  type TagType,
} from "../types/tags";
import { Panorama360Modal } from "./Panorama360Modal";
import { TagIcon } from "./TagIcon";

export interface SyncTagFields {
  name: string;
  description: string;
  type: TagType;
  icon: string;
  coverPhoto?: string;
}

interface PlaceSidebarProps {
  mode: AppMode;
  selectedBuilding: BuildingFootprint | null;
  selectedTag: CampusTag | null;
  movingTagId: string | null;
  onClose: () => void;
  // Unified Tag actions
  onSaveTag: (tag: CampusTag) => void;
  onDeleteTag: (id: string) => void;
  onStartMoveTag: (id: string) => void;
  onStartMoveForBuilding: (building: BuildingFootprint, fields: SyncTagFields) => void;
  onCancelMoveTag: () => void;
  onFlyToTag: (tag: CampusTag) => void;
  onExportTags: () => void;
  onImportTags: (file: File) => void;
  // Building actions
  onUpdateBuilding: (
    updated: BuildingFootprint,
    swoopFront?: boolean,
    syncTagFields?: SyncTagFields
  ) => void;
  onOpenFootprintEditorForBuilding: () => void;
  onSaveExportCampus: () => void;
  onMediaChanged?: () => void;
}

const ICON_OPTIONS = [
  "map-pin",
  "landmark",
  "graduation-cap",
  "briefcase",
  "book-open",
  "building-2",
  "church",
  "utensils",
  "bath",
  "trees",
  "wifi",
  "car",
  "trophy",
  "dumbbell",
  "shield",
  "trash-2",
];

function defaultFloorLabel(floorNum: number): string {
  if (floorNum === 1) return "Ground Floor";
  if (floorNum === 2) return "1st Floor";
  if (floorNum === 3) return "2nd Floor";
  if (floorNum === 4) return "3rd Floor";
  return `Floor ${floorNum}`;
}

function normalizeFloorNotes(floors: number, existing?: FloorNote[]): FloorNote[] {
  const count = Math.max(1, Math.min(6, Math.round(floors || 1)));
  const map = new Map<number, FloorNote>((existing ?? []).map((n) => [n.floor, n]));
  const result: FloorNote[] = [];
  for (let i = 1; i <= count; i++) {
    const prev = map.get(i);
    result.push({
      floor: i,
      label: prev?.label || defaultFloorLabel(i),
      note: prev?.note || "",
    });
  }
  return result;
}

function buildingCentroid(b: BuildingFootprint): { x: number; y: number } {
  const n = Math.max(1, b.points.length);
  return {
    x: b.points.reduce((s, p) => s + p[0], 0) / n,
    y: b.points.reduce((s, p) => s + p[1], 0) / n,
  };
}

export const PlaceSidebar: React.FC<PlaceSidebarProps> = ({
  mode,
  selectedBuilding,
  selectedTag,
  movingTagId,
  onClose,
  onSaveTag,
  onDeleteTag,
  onStartMoveTag,
  onStartMoveForBuilding,
  onCancelMoveTag,
  onFlyToTag,
  onExportTags,
  onImportTags,
  onUpdateBuilding,
  onOpenFootprintEditorForBuilding,
  onSaveExportCampus,
  onMediaChanged,
}) => {
  // Unified standard fields across EVERY building and EVERY pin
  const [placeName, setPlaceName] = useState("");
  const [placeDesc, setPlaceDesc] = useState("");
  const [placeType, setPlaceType] = useState<TagType>("");
  const [placeIcon, setPlaceIcon] = useState("map-pin");

  // Building-specific structure fields
  const [bldgFloors, setBldgFloors] = useState(1);
  const [bldgFrontSide, setBldgFrontSide] = useState(0);
  const [floorNotes, setFloorNotes] = useState<FloorNote[]>([]);

  // Media upload & viewers state
  const [uploadingKind, setUploadingKind] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [activePanorama, setActivePanorama] = useState<MediaItem | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<MediaItem | null>(null);

  const isBuilding = selectedBuilding !== null;
  const activeEntityKey = selectedBuilding
    ? `bldg:${selectedBuilding.id}`
    : selectedTag
      ? `tag:${selectedTag.id}`
      : "";

  useEffect(() => {
    if (selectedBuilding) {
      const resolvedType: TagType = selectedTag?.type ?? selectedBuilding.type ?? "";
      const resolvedIcon =
        selectedTag?.icon ||
        selectedBuilding.icon ||
        (resolvedType ? getTagTypeMeta(resolvedType).icon : "building-2");

      setPlaceName(
        selectedTag?.name ||
          selectedBuilding.name ||
          `Campus Building ${selectedBuilding.id.replace("bldg-", "#")}`
      );
      setPlaceDesc(selectedTag?.description ?? selectedBuilding.description ?? "");
      setPlaceType(resolvedType);
      setPlaceIcon(resolvedIcon);
      setBldgFloors(selectedBuilding.floors || 1);
      setBldgFrontSide(selectedBuilding.frontSide ?? 0);
      setFloorNotes(normalizeFloorNotes(selectedBuilding.floors || 1, selectedBuilding.floorNotes));
      setPhotoError(null);
    } else if (selectedTag) {
      setPlaceName(selectedTag.name);
      setPlaceDesc(selectedTag.description);
      setPlaceType(selectedTag.type);
      setPlaceIcon(selectedTag.icon || getTagTypeMeta(selectedTag.type).icon);
      setPhotoError(null);
    }
    // Only reset form fields when switching to a DIFFERENT building/tag so photo uploads never wipe unsaved typing!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEntityKey]);

  if (!selectedBuilding && !selectedTag) return null;

  const displayTitle = isBuilding
    ? selectedTag?.name ||
      selectedBuilding.name ||
      `Campus Building ${selectedBuilding.id.replace("bldg-", "#")}`
    : selectedTag!.name;

  const displayDesc = isBuilding
    ? selectedTag?.description || selectedBuilding.description || ""
    : selectedTag!.description;

  const currentType: TagType =
    mode === "admin"
      ? placeType
      : selectedTag?.type ?? selectedBuilding?.type ?? "";
  const currentIcon =
    mode === "admin"
      ? placeIcon
      : selectedTag?.icon ||
        selectedBuilding?.icon ||
        (currentType ? getTagTypeMeta(currentType).icon : isBuilding ? "building-2" : "map-pin");
  const badgeMeta = getTagTypeMeta(currentType);
  const badgeLabel = currentType || (isBuilding ? `${selectedBuilding!.floors}-Floor Building` : "Location Pin");

  // Consistent Cover Photo resolution across both Buildings and Standalone Tags
  const coverPhotoUrl = isBuilding
    ? selectedBuilding.frontPhoto || selectedTag?.coverPhoto || null
    : selectedTag?.coverPhoto || null;

  const normalPhotos: MediaItem[] = isBuilding
    ? selectedBuilding.photos ?? selectedTag?.photos ?? []
    : selectedTag?.photos ?? [];

  const panoramas360: MediaItem[] = isBuilding
    ? selectedBuilding.panoramas ?? selectedTag?.panoramas ?? []
    : selectedTag?.panoramas ?? [];

  const coords = selectedTag
    ? { x: selectedTag.x, y: selectedTag.y }
    : buildingCentroid(selectedBuilding!);

  const isMoving = selectedTag !== null && movingTagId === selectedTag.id;

  const buildCurrentSyncFields = (coverOverride?: string): SyncTagFields => ({
    name: placeName.trim() || (isBuilding ? selectedBuilding!.id : "Untitled Place"),
    description: placeDesc.trim(),
    type: placeType,
    icon: placeIcon || "map-pin",
    coverPhoto: coverOverride !== undefined ? coverOverride : coverPhotoUrl ?? undefined,
  });

  const handleBuildingFloorsChange = (nextFloors: number) => {
    const clamped = Math.max(1, Math.min(6, Math.round(nextFloors || 1)));
    setBldgFloors(clamped);
    const syncedNotes = normalizeFloorNotes(clamped, floorNotes);
    setFloorNotes(syncedNotes);
    if (selectedBuilding) {
      const nextHeight = Math.max(3.6, Math.min(20, clamped * 3.5 + 1.0));
      onUpdateBuilding({
        ...selectedBuilding,
        floors: clamped,
        height: nextHeight,
        floorNotes: syncedNotes,
      });
    }
  };

  const handleFrontSideChange = (nextSide: number) => {
    setBldgFrontSide(nextSide);
    if (selectedBuilding) {
      onUpdateBuilding({ ...selectedBuilding, frontSide: nextSide }, true);
    }
  };

  const handleUpload = async (file: File, kind: "front" | "photo" | "panorama360") => {
    setPhotoError(null);
    setUploadingKind(kind);
    try {
      const targetType = isBuilding ? "building" : "tag";
      const targetId = isBuilding ? selectedBuilding!.id : selectedTag!.id;
      const uploaded = await uploadMediaFile({
        file,
        kind,
        targetType,
        targetId,
        caption: file.name.replace(/\.[^.]+$/, ""),
      });

      if (isBuilding && selectedBuilding) {
        if (kind === "front") {
          onUpdateBuilding(
            { ...selectedBuilding, frontPhoto: uploaded.url },
            false,
            selectedTag ? buildCurrentSyncFields(uploaded.url) : undefined
          );
        } else if (kind === "photo") {
          onUpdateBuilding({
            ...selectedBuilding,
            photos: [...(selectedBuilding.photos ?? []), uploaded],
          });
        } else {
          onUpdateBuilding({
            ...selectedBuilding,
            panoramas: [...(selectedBuilding.panoramas ?? []), uploaded],
          });
        }
      } else if (selectedTag) {
        if (kind === "front") {
          onSaveTag({ ...selectedTag, coverPhoto: uploaded.url });
        } else if (kind === "photo") {
          onSaveTag({
            ...selectedTag,
            photos: [...(selectedTag.photos ?? []), uploaded],
          });
        } else {
          onSaveTag({
            ...selectedTag,
            panoramas: [...(selectedTag.panoramas ?? []), uploaded],
          });
        }
      }
      onMediaChanged?.();
    } catch (err) {
      setPhotoError((err as Error).message || "Upload failed.");
    } finally {
      setUploadingKind(null);
    }
  };

  const handleRemoveCoverPhoto = () => {
    if (isBuilding && selectedBuilding) {
      onUpdateBuilding(
        { ...selectedBuilding, frontPhoto: undefined },
        false,
        selectedTag ? buildCurrentSyncFields("") : undefined
      );
    } else if (selectedTag) {
      onSaveTag({ ...selectedTag, coverPhoto: undefined });
    }
  };

  const handleRemoveMedia = async (item: MediaItem) => {
    await deleteMediaFile(item.id);
    if (isBuilding && selectedBuilding) {
      if (item.kind === "photo") {
        onUpdateBuilding({
          ...selectedBuilding,
          photos: (selectedBuilding.photos ?? []).filter((p) => p.id !== item.id),
        });
      } else if (item.kind === "panorama360") {
        onUpdateBuilding({
          ...selectedBuilding,
          panoramas: (selectedBuilding.panoramas ?? []).filter((p) => p.id !== item.id),
        });
      }
    } else if (selectedTag) {
      if (item.kind === "photo") {
        onSaveTag({
          ...selectedTag,
          photos: (selectedTag.photos ?? []).filter((p) => p.id !== item.id),
        });
      } else if (item.kind === "panorama360") {
        onSaveTag({
          ...selectedTag,
          panoramas: (selectedTag.panoramas ?? []).filter((p) => p.id !== item.id),
        });
      }
    }
    onMediaChanged?.();
  };

  const handleUnifiedSave = (e: React.FormEvent) => {
    e.preventDefault();
    const syncFields = buildCurrentSyncFields();

    if (isBuilding && selectedBuilding) {
      onUpdateBuilding(
        {
          ...selectedBuilding,
          name: syncFields.name,
          description: syncFields.description,
          type: syncFields.type,
          icon: syncFields.icon,
          floors: bldgFloors,
          frontSide: bldgFrontSide,
          floorNotes,
        },
        false,
        syncFields
      );
    } else if (selectedTag) {
      onSaveTag({
        ...selectedTag,
        name: syncFields.name,
        description: syncFields.description,
        type: syncFields.type,
        icon: syncFields.icon,
        coverPhoto: coverPhotoUrl ?? undefined,
      });
    }
  };

  return (
    <>
      <aside className="place-sidebar" aria-label="Selected Campus Place Details">
        <div className="sheet-grab-bar" aria-hidden="true" />

        <div className="sidebar-head">
          <div className="sidebar-title-wrap">
            <span
              className="sidebar-type-badge"
              style={{ backgroundColor: `${badgeMeta.color}18`, color: badgeMeta.color }}
            >
              <TagIcon name={currentIcon} size={13} />
              <span>{badgeLabel}</span>
            </span>
            <h2>{displayTitle}</h2>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close panel">
            <X size={16} />
          </button>
        </div>

        <div className="sidebar-body">
          {photoError && <p className="error-text">{photoError}</p>}

          {/* ================= CONSISTENT COVER / FRONT PHOTO CARD (ALL PLACES) ================= */}
          <div className="front-photo-frame">
            {coverPhotoUrl ? (
              <div className="photo-preview-wrap">
                <img
                  src={coverPhotoUrl}
                  alt={`Cover photo of ${displayTitle}`}
                  className="front-photo-img"
                  onClick={() =>
                    setLightboxPhoto({
                      id: "cover",
                      url: coverPhotoUrl,
                      kind: "front",
                      caption: `${displayTitle} (Cover Photo)`,
                      originalName: "cover.jpg",
                      createdAt: "",
                    })
                  }
                  style={{ cursor: "zoom-in" }}
                />
                {mode === "admin" && (
                  <div className="photo-overlay-actions">
                    <label className="photo-pill-btn">
                      <Camera size={13} />
                      <span>{uploadingKind === "front" ? "Uploading..." : "Replace"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUpload(f, "front");
                          e.target.value = "";
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="photo-pill-btn danger"
                      onClick={handleRemoveCoverPhoto}
                    >
                      <Trash2 size={13} />
                      <span>Remove</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="photo-placeholder">
                <ImageOff size={24} className="placeholder-icon" />
                <p className="placeholder-title">No cover photo yet</p>
                <p className="placeholder-sub">
                  {mode === "admin"
                    ? "Upload a real cover photo (also shown on pin hover/hold)."
                    : "An administrator has not uploaded a cover photo for this location yet."}
                </p>
                {mode === "admin" && (
                  <label className="btn-primary-sm photo-upload-cta">
                    <Camera size={14} />
                    <span>{uploadingKind === "front" ? "Uploading..." : "Upload Cover Photo"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUpload(f, "front");
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </div>
            )}
          </div>

          {/* ================= VIEWER MODE ================= */}
          {mode === "viewer" ? (
            <>
              <p className="sidebar-desc">
                {displayDesc ||
                  (isBuilding
                    ? "Tap any other building or use the Back button to return to the campus map."
                    : "No description has been added for this campus location yet.")}
              </p>

              {isBuilding ? (
                <>
                  <div className="building-stats-row">
                    <div className="stat-chip">
                      <Layers size={13} />
                      <span>
                        {selectedBuilding.floors}{" "}
                        {selectedBuilding.floors === 1 ? "Floor" : "Floors"}
                      </span>
                    </div>
                    <div className="stat-chip">
                      <Building2 size={13} />
                      <span className="cap-text">{selectedBuilding.roofType} roof</span>
                    </div>
                  </div>

                  <div className="floors-section">
                    <h3 className="section-mini-title">Floor Directory</h3>
                    <div className="floor-list">
                      {normalizeFloorNotes(selectedBuilding.floors, selectedBuilding.floorNotes)
                        .slice()
                        .reverse()
                        .map((fl) => (
                          <div key={fl.floor} className="floor-card">
                            <span className="floor-badge">F{fl.floor}</span>
                            <div className="floor-card-text">
                              <strong>{fl.label}</strong>
                              <p>{fl.note || "No floor notes added yet."}</p>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="coords-chip">
                    <MapPin size={13} />
                    <span>
                      Map coordinates: ({Math.round(coords.x)}, {Math.round(coords.y)})
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-primary-sm full-width"
                    onClick={() => onFlyToTag(selectedTag!)}
                  >
                    <Navigation size={14} />
                    <span>Center on Location</span>
                  </button>
                </>
              )}
            </>
          ) : (
            /* ================= UNIFIED STANDARD ADMIN EDITOR (CONSISTENT ACROSS WHOLE MAP) ================= */
            <form className="admin-building-form" onSubmit={handleUnifiedSave}>
              <div className="admin-tag-banner">
                <Pencil size={13} />
                <span>
                  Admin Tag &amp; Place Editor
                  {isBuilding ? ` (${selectedBuilding.id.toUpperCase()})` : ""}
                </span>
              </div>

              <label className="field-label">
                <span>Place Name</span>
                <input
                  type="text"
                  value={placeName}
                  onChange={(e) => setPlaceName(e.target.value)}
                  placeholder="e.g. Hamu Mukasa Library"
                  required
                />
              </label>

              <label className="field-label">
                <span>Short Description</span>
                <textarea
                  rows={2}
                  value={placeDesc}
                  onChange={(e) => setPlaceDesc(e.target.value)}
                  placeholder="e.g. Admin office: get your documents stamped here"
                />
              </label>

              <label className="field-label">
                <span>Type</span>
                <select
                  value={placeType}
                  onChange={(e) => {
                    const next = e.target.value as TagType;
                    setPlaceType(next);
                    setPlaceIcon(next ? getTagTypeMeta(next).icon : "map-pin");
                  }}
                >
                  <option value="">No type (Plain location pin)</option>
                  {TAG_TYPES.map((t) => (
                    <option key={t.type} value={t.type}>
                      {t.type}
                    </option>
                  ))}
                </select>
              </label>

              <div className="field-label">
                <span>Icon</span>
                <div className="icon-picker-grid">
                  {ICON_OPTIONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      className={`icon-choice ${placeIcon === ic ? "active" : ""}`}
                      onClick={() => setPlaceIcon(ic)}
                      title={ic}
                    >
                      <TagIcon name={ic} size={15} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="coords-chip">
                <MapPin size={13} />
                <span>
                  Position: ({Math.round(coords.x)}, {Math.round(coords.y)})
                </span>
              </div>

              {isMoving ? (
                <div className="drawing-box">
                  <p className="helper-text">Tap anywhere on the 3D map to move this pin.</p>
                  <button type="button" className="btn-secondary-sm" onClick={onCancelMoveTag}>
                    Cancel Move
                  </button>
                </div>
              ) : (
                <div className="btn-row">
                  <button type="submit" className="btn-primary-sm" style={{ flex: 1 }}>
                    Save Tag
                  </button>
                  <button
                    type="button"
                    className="btn-secondary-sm"
                    onClick={() => {
                      if (selectedTag) {
                        onStartMoveTag(selectedTag.id);
                      } else if (selectedBuilding) {
                        onStartMoveForBuilding(selectedBuilding, buildCurrentSyncFields());
                      }
                    }}
                  >
                    <Crosshair size={14} />
                    <span>Move</span>
                  </button>
                </div>
              )}

              {selectedTag && (
                <button
                  type="button"
                  className="btn-danger-sm full-width"
                  onClick={() => onDeleteTag(selectedTag.id)}
                >
                  <Trash2 size={14} />
                  <span>Delete Tag</span>
                </button>
              )}

              {/* Building-Specific Structure Controls (Consistent Add-On for All 91 Buildings) */}
              {isBuilding && selectedBuilding && (
                <div className="floors-section">
                  <h3 className="section-mini-title">Building Structure &amp; Floors</h3>
                  <div className="field-grid-2">
                    <label className="field-label">
                      <span>Front Side (Arrow)</span>
                      <select
                        value={bldgFrontSide}
                        onChange={(e) => handleFrontSideChange(Number(e.target.value))}
                      >
                        {selectedBuilding.points.map((_, idx) => (
                          <option key={idx} value={idx}>
                            Side #{idx + 1}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="field-label">
                      <span>Number of Floors</span>
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={bldgFloors}
                        onChange={(e) => handleBuildingFloorsChange(Number(e.target.value))}
                      />
                    </label>
                  </div>

                  <div className="floor-edit-list">
                    {floorNotes.map((fl, idx) => (
                      <div key={fl.floor} className="floor-edit-row">
                        <span className="floor-badge">F{fl.floor}</span>
                        <input
                          type="text"
                          value={fl.note}
                          placeholder={`${fl.label}: e.g. Offices, lecture rooms...`}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFloorNotes((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, note: val } : item))
                            );
                          }}
                        />
                      </div>
                    ))}
                  </div>

                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn-secondary-sm"
                      onClick={() => onUpdateBuilding(selectedBuilding, true)}
                      title="Re-center camera facing front side"
                    >
                      <Compass size={14} />
                      <span>Face Front</span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary-sm"
                      onClick={onOpenFootprintEditorForBuilding}
                    >
                      <PenTool size={14} />
                      <span>Edit Footprint</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Consistent Export / Import Data Row */}
              <div className="editor-footer-actions">
                <button type="button" className="btn-dark-sm" onClick={onExportTags}>
                  <Download size={14} />
                  <span>Export tags.json</span>
                </button>
                <label className="btn-secondary-sm file-upload-btn">
                  <Upload size={14} />
                  <span>Import</span>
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

              {isBuilding && (
                <button
                  type="button"
                  className="btn-secondary-sm full-width"
                  onClick={onSaveExportCampus}
                >
                  <Download size={14} />
                  <span>Export campus.json</span>
                </button>
              )}
            </form>
          )}

          {/* ================= 360-DEGREE PANORAMAS SECTION (ALL PLACES) ================= */}
          {(mode === "admin" || panoramas360.length > 0) && (
            <div className="media-section">
              <div className="media-section-head">
                <h3 className="section-mini-title">
                  360&deg; Panoramic Views ({panoramas360.length})
                </h3>
                {mode === "admin" && (
                  <label className="mini-upload-btn">
                    <Plus size={13} />
                    <span>{uploadingKind === "panorama360" ? "Uploading..." : "Add 360°"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUpload(f, "panorama360");
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </div>

              {panoramas360.length === 0 ? (
                <p className="media-empty-hint">
                  Upload a 360&deg; equirectangular photo so visitors can interactively look around.
                </p>
              ) : (
                <div className="media-grid">
                  {panoramas360.map((pano) => (
                    <div key={pano.id} className="media-thumb-card">
                      <button
                        type="button"
                        className="media-thumb-btn"
                        onClick={() => setActivePanorama(pano)}
                        title="Open interactive 360-degree viewer"
                      >
                        <img src={pano.url} alt={pano.caption || "360 panorama"} />
                        <span className="thumb-360-badge">
                          <Compass size={11} /> 360&deg;
                        </span>
                      </button>
                      {mode === "admin" && (
                        <button
                          type="button"
                          className="media-del-btn"
                          onClick={() => handleRemoveMedia(pano)}
                          aria-label="Delete 360 photo"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= NORMAL PICTURES GALLERY SECTION (ALL PLACES) ================= */}
          {(mode === "admin" || normalPhotos.length > 0) && (
            <div className="media-section">
              <div className="media-section-head">
                <h3 className="section-mini-title">Photos ({normalPhotos.length})</h3>
                {mode === "admin" && (
                  <label className="mini-upload-btn">
                    <ImageIcon size={13} />
                    <span>{uploadingKind === "photo" ? "Uploading..." : "Add Photo"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUpload(f, "photo");
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </div>

              {normalPhotos.length === 0 ? (
                <p className="media-empty-hint">
                  Upload normal pictures of this place. Images save to{" "}
                  <code>server-data/uploads/</code>.
                </p>
              ) : (
                <div className="media-grid">
                  {normalPhotos.map((photo) => (
                    <div key={photo.id} className="media-thumb-card">
                      <button
                        type="button"
                        className="media-thumb-btn"
                        onClick={() => setLightboxPhoto(photo)}
                        title="View full photo"
                      >
                        <img src={photo.url} alt={photo.caption || "Campus photo"} />
                        <span className="thumb-expand-badge">
                          <Expand size={11} />
                        </span>
                      </button>
                      {mode === "admin" && (
                        <button
                          type="button"
                          className="media-del-btn"
                          onClick={() => handleRemoveMedia(photo)}
                          aria-label="Delete photo"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {activePanorama && (
        <Panorama360Modal
          panorama={activePanorama}
          placeTitle={displayTitle}
          onClose={() => setActivePanorama(null)}
        />
      )}

      {lightboxPhoto && (
        <div
          className="pano-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxPhoto(null);
          }}
        >
          <div className="lightbox-shell">
            <button
              type="button"
              className="pano-ctrl-btn close lightbox-close"
              onClick={() => setLightboxPhoto(null)}
              aria-label="Close photo"
            >
              <X size={18} />
            </button>
            <img src={lightboxPhoto.url} alt={lightboxPhoto.caption || displayTitle} />
            <div className="lightbox-caption">
              <strong>{displayTitle}</strong>
              {lightboxPhoto.caption && <span> &middot; {lightboxPhoto.caption}</span>}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
