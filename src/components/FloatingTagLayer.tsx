import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import type { ProjectedTag } from "../scene/CampusSceneManager";
import type { BuildingFootprint } from "../types/campus";
import { getTagTypeMeta, type CampusTag } from "../types/tags";
import { TagIcon } from "./TagIcon";

interface FloatingTagLayerProps {
  tags: CampusTag[];
  buildings: BuildingFootprint[];
  projected: ProjectedTag[];
  cameraHeight: number;
  selectedTagId: string | null;
  focusedBuildingId: string | null;
  rightSidebarOpen: boolean;
  hidden: boolean;
  onSelectTag: (tag: CampusTag) => void;
  onSelectCluster: (clusterTags: CampusTag[]) => void;
}

interface TagCluster {
  id: string;
  x: number;
  y: number;
  tags: CampusTag[];
}

const HOLD_DELAY_MS = 340;
const CARD_WIDTH = 236;
const CARD_APPROX_HEIGHT = 212;

export const FloatingTagLayer: React.FC<FloatingTagLayerProps> = ({
  tags,
  buildings,
  projected,
  cameraHeight,
  selectedTagId,
  focusedBuildingId,
  rightSidebarOpen,
  hidden,
  onSelectTag,
  onSelectCluster,
}) => {
  const [previewTagId, setPreviewTagId] = useState<string | null>(null);

  // Touch press-and-hold refs (mobile view)
  const holdTimerRef = useRef<number | null>(null);
  const holdOriginRef = useRef<{ x: number; y: number } | null>(null);
  const didTriggerHoldRef = useRef(false);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearHoldTimer();
  }, [clearHoldTimer]);

  // Dismiss preview if tags layer hides
  useEffect(() => {
    if (hidden) {
      setPreviewTagId(null);
      clearHoldTimer();
    }
  }, [hidden, clearHoldTimer]);

  // Map buildingId -> building for fast cover photo lookup
  const buildingMap = useMemo(
    () => new Map(buildings.map((b) => [b.id, b])),
    [buildings]
  );

  const getCoverImageUrl = useCallback(
    (tag: CampusTag): string | null => {
      if (tag.coverPhoto) return tag.coverPhoto;
      if (tag.buildingId) {
        const b = buildingMap.get(tag.buildingId);
        if (b?.frontPhoto) return b.frontPhoto;
        if (b?.photos && b.photos.length > 0) return b.photos[0].url;
        if (b?.panoramas && b.panoramas.length > 0) return b.panoramas[0].url;
      }
      if (tag.photos && tag.photos.length > 0) return tag.photos[0].url;
      if (tag.panoramas && tag.panoramas.length > 0) return tag.panoramas[0].url;
      return null;
    },
    [buildingMap]
  );

  const clusters = useMemo(() => {
    if (hidden) return [];
    const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
    const vh = typeof window !== "undefined" ? window.innerHeight : 900;
    const rightSafeEdge = rightSidebarOpen && vw > 768 ? vw - 392 : vw - 26;
    const leftSafeEdge = 26;
    const topSafeEdge = 64;
    const bottomSafeEdge = vw <= 768 && rightSidebarOpen ? vh * 0.42 : vh - 26;

    const projMap = new Map(projected.map((p) => [p.id, p]));
    const visibleItems: Array<{ tag: CampusTag; proj: ProjectedTag }> = [];

    for (const tag of tags) {
      const p = projMap.get(tag.id);
      if (
        p &&
        p.visible &&
        p.screenX >= leftSafeEdge &&
        p.screenX <= rightSafeEdge &&
        p.screenY >= topSafeEdge &&
        p.screenY <= bottomSafeEdge
      ) {
        visibleItems.push({ tag, proj: p });
      }
    }

    visibleItems.sort((a, b) => {
      if (a.tag.id === previewTagId) return -1;
      if (b.tag.id === previewTagId) return 1;
      if (a.tag.id === selectedTagId) return -1;
      if (b.tag.id === selectedTagId) return 1;
      return a.proj.cameraDist - b.proj.cameraDist;
    });

    const clusterRadius = cameraHeight > 560 ? 64 : cameraHeight > 340 ? 46 : 28;
    const result: TagCluster[] = [];

    for (const item of visibleItems) {
      const isPriority = item.tag.id === selectedTagId || item.tag.id === previewTagId;
      let merged = false;
      if (!isPriority) {
        for (const cl of result) {
          if (
            cl.tags.length === 1 &&
            (cl.tags[0].id === selectedTagId || cl.tags[0].id === previewTagId)
          ) {
            continue;
          }
          const dist = Math.hypot(item.proj.screenX - cl.x, item.proj.screenY - cl.y);
          if (dist < clusterRadius) {
            const n = cl.tags.length;
            cl.x = (cl.x * n + item.proj.screenX) / (n + 1);
            cl.y = (cl.y * n + item.proj.screenY) / (n + 1);
            cl.tags.push(item.tag);
            merged = true;
            break;
          }
        }
      }
      if (!merged) {
        result.push({
          id: item.tag.id,
          x: item.proj.screenX,
          y: item.proj.screenY,
          tags: [item.tag],
        });
      }
    }

    return result;
  }, [tags, projected, cameraHeight, selectedTagId, previewTagId, rightSidebarOpen, hidden]);

  // Resolve active preview card anchor & smart viewport-clamped position
  const activePreview = useMemo(() => {
    if (!previewTagId || hidden) return null;
    const cluster = clusters.find((c) => c.tags.length === 1 && c.tags[0].id === previewTagId);
    if (!cluster) return null;

    const tag = cluster.tags[0];
    const coverUrl = getCoverImageUrl(tag);
    const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
    const halfCard = CARD_WIDTH * 0.5;
    const minCenterX = 14 + halfCard;
    const maxCenterX = vw - 14 - halfCard;
    const clampedCenterX = Math.max(minCenterX, Math.min(maxCenterX, cluster.x));
    const caretOffsetPx = Math.max(
      -halfCard + 18,
      Math.min(halfCard - 18, cluster.x - clampedCenterX)
    );

    // Flip below the pin if there isn't enough room above it
    const flipBelow = cluster.y < CARD_APPROX_HEIGHT + 34;

    return {
      tag,
      coverUrl,
      cardX: clampedCenterX,
      pinY: cluster.y,
      caretOffsetPx,
      flipBelow,
    };
  }, [previewTagId, hidden, clusters, getCoverImageUrl]);

  if (hidden || clusters.length === 0) return null;

  const compactMode = cameraHeight > 560;

  return (
    <div className="floating-tags-layer" aria-label="Campus map tags">
      {clusters.map((cluster) => {
        if (cluster.tags.length > 1) {
          const dimmed = focusedBuildingId !== null;
          return (
            <button
              key={`cluster-${cluster.id}`}
              type="button"
              className={`tag-cluster-pin ${dimmed ? "dimmed" : ""}`}
              style={{
                transform: `translate3d(${cluster.x.toFixed(1)}px, ${cluster.y.toFixed(1)}px, 0) translate(-50%, -100%)`,
              }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectCluster(cluster.tags);
              }}
              title={cluster.tags.map((t) => t.name).join(" • ")}
            >
              <span className="cluster-count">{cluster.tags.length}</span>
              <span className="cluster-label">places</span>
            </button>
          );
        }

        const tag = cluster.tags[0];
        const meta = getTagTypeMeta(tag.type);
        const isSelected =
          tag.id === selectedTagId ||
          (focusedBuildingId !== null && tag.buildingId === focusedBuildingId);
        const isPreviewed = tag.id === previewTagId;
        const isDimmed = focusedBuildingId !== null && !isSelected && !isPreviewed;
        const iconName = tag.icon || meta.icon || "map-pin";
        const showLabel = !compactMode || isSelected;

        return (
          <button
            key={tag.id}
            type="button"
            className={`floating-tag-pin ${isSelected ? "selected" : ""} ${
              isPreviewed ? "previewing" : ""
            } ${showLabel ? "" : "compact"} ${isDimmed ? "dimmed" : ""}`}
            style={{
              transform: `translate3d(${cluster.x.toFixed(1)}px, ${cluster.y.toFixed(1)}px, 0) translate(-50%, -100%)`,
              ["--tag-accent" as string]: meta.color,
            }}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") {
                setPreviewTagId(tag.id);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") {
                setPreviewTagId((curr) => (curr === tag.id ? null : curr));
              }
            }}
            onPointerDown={(e) => {
              if (e.pointerType !== "mouse") {
                didTriggerHoldRef.current = false;
                holdOriginRef.current = { x: e.clientX, y: e.clientY };
                clearHoldTimer();
                holdTimerRef.current = window.setTimeout(() => {
                  didTriggerHoldRef.current = true;
                  setPreviewTagId(tag.id);
                  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
                    try {
                      navigator.vibrate(12);
                    } catch {
                      // ignore unsupported haptics
                    }
                  }
                }, HOLD_DELAY_MS);
              }
            }}
            onPointerMove={(e) => {
              if (e.pointerType !== "mouse" && holdOriginRef.current) {
                const moved = Math.hypot(
                  e.clientX - holdOriginRef.current.x,
                  e.clientY - holdOriginRef.current.y
                );
                if (moved > 10) {
                  clearHoldTimer();
                  setPreviewTagId((curr) => (curr === tag.id ? null : curr));
                }
              }
            }}
            onPointerUp={(e) => {
              if (e.pointerType !== "mouse") {
                clearHoldTimer();
                holdOriginRef.current = null;
                if (didTriggerHoldRef.current) {
                  setPreviewTagId((curr) => (curr === tag.id ? null : curr));
                }
              }
            }}
            onPointerCancel={() => {
              clearHoldTimer();
              holdOriginRef.current = null;
              didTriggerHoldRef.current = false;
              setPreviewTagId((curr) => (curr === tag.id ? null : curr));
            }}
            onContextMenu={(e) => {
              // Prevent long-press mobile context menu from interrupting touch-hold preview
              e.preventDefault();
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (didTriggerHoldRef.current) {
                didTriggerHoldRef.current = false;
                return;
              }
              setPreviewTagId(null);
              onSelectTag(tag);
            }}
            aria-label={tag.name}
          >
            <span className="tag-pin-icon">
              <TagIcon name={iconName} size={13} />
            </span>
            {showLabel && <span className="tag-pin-text">{tag.name}</span>}
            <span className="tag-pin-stem" aria-hidden="true" />
          </button>
        );
      })}

      {/* Sleek Dark Cover-Image Hover / Hold Preview Card (No Buttons — Pure Micro-Interaction) */}
      {activePreview && (
        <div
          key={activePreview.tag.id}
          className={`pin-hover-card ${activePreview.flipBelow ? "flip-below" : ""}`}
          style={{
            left: `${activePreview.cardX.toFixed(1)}px`,
            top: `${(activePreview.flipBelow ? activePreview.pinY + 10 : activePreview.pinY - 40).toFixed(1)}px`,
            ["--caret-shift" as string]: `${activePreview.caretOffsetPx.toFixed(1)}px`,
          }}
          role="tooltip"
          aria-hidden="true"
        >
          <div className="pin-hover-title">{activePreview.tag.name}</div>
          <div className="pin-hover-media">
            {activePreview.coverUrl ? (
              <img
                src={activePreview.coverUrl}
                alt={activePreview.tag.name}
                className="pin-hover-img"
              />
            ) : (
              <div className="pin-hover-empty">
                <ImageOff size={20} />
                <span>No cover image yet</span>
              </div>
            )}
          </div>
          <span className="pin-hover-caret" aria-hidden="true" />
        </div>
      )}
    </div>
  );
};
