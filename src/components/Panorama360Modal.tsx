import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Compass, Pause, Play, RotateCcw, X } from "lucide-react";
import type { MediaItem } from "../types/settings";

interface Panorama360ModalProps {
  panorama: MediaItem;
  placeTitle: string;
  onClose: () => void;
}

export const Panorama360Modal: React.FC<Panorama360ModalProps> = ({
  panorama,
  placeTitle,
  onClose,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const autoRotateRef = useRef(true);
  const resetViewRef = useRef<() => void>(() => {});

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    setLoading(true);
    setError(null);

    const w = host.clientWidth || 800;
    const h = host.clientHeight || 500;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, w / h, 1, 1100);
    camera.position.set(0, 0, 0.1);

    const geom = new THREE.SphereGeometry(500, 60, 40);
    geom.scale(-1, 1, 1);

    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const sphere = new THREE.Mesh(geom, mat);
    scene.add(sphere);

    const loader = new THREE.TextureLoader();
    let loadedTex: THREE.Texture | null = null;
    loader.load(
      panorama.url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        loadedTex = tex;
        mat.map = tex;
        mat.needsUpdate = true;
        setLoading(false);
      },
      undefined,
      () => {
        setLoading(false);
        setError("Could not load 360-degree panorama image.");
      }
    );

    let lon = 0;
    let lat = 0;
    let isPointerDown = false;
    let downX = 0;
    let downY = 0;
    let downLon = 0;
    let downLat = 0;

    resetViewRef.current = () => {
      lon = 0;
      lat = 0;
      camera.fov = 75;
      camera.updateProjectionMatrix();
    };

    const dom = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      isPointerDown = true;
      downX = e.clientX;
      downY = e.clientY;
      downLon = lon;
      downLat = lat;
      dom.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isPointerDown) return;
      lon = (downX - e.clientX) * 0.18 + downLon;
      lat = THREE.MathUtils.clamp((e.clientY - downY) * 0.18 + downLat, -85, 85);
    };

    const onPointerUp = (e: PointerEvent) => {
      isPointerDown = false;
      try {
        dom.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camera.fov = THREE.MathUtils.clamp(camera.fov + e.deltaY * 0.04, 35, 95);
      camera.updateProjectionMatrix();
    };

    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    const ro = new ResizeObserver(() => {
      const nw = host.clientWidth || 1;
      const nh = host.clientHeight || 1;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(host);

    const target = new THREE.Vector3();
    let raf = 0;
    const renderLoop = () => {
      raf = requestAnimationFrame(renderLoop);
      if (!isPointerDown && autoRotateRef.current) {
        lon += 0.08;
      }
      const phi = THREE.MathUtils.degToRad(90 - lat);
      const theta = THREE.MathUtils.degToRad(lon);
      target.set(
        500 * Math.sin(phi) * Math.cos(theta),
        500 * Math.cos(phi),
        500 * Math.sin(phi) * Math.sin(theta)
      );
      camera.lookAt(target);
      renderer.render(scene, camera);
    };
    renderLoop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("wheel", onWheel);
      loadedTex?.dispose();
      geom.dispose();
      mat.dispose();
      renderer.dispose();
      if (dom.parentElement === host) host.removeChild(dom);
    };
  }, [panorama.url]);

  return (
    <div
      className="pano-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`360-degree view of ${placeTitle}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pano-modal-shell">
        <div className="pano-topbar">
          <div className="pano-title-group">
            <span className="pano-badge">
              <Compass size={13} />
              <span>360&deg; VIEW</span>
            </span>
            <div>
              <h3>{placeTitle}</h3>
              {panorama.caption && <p>{panorama.caption}</p>}
            </div>
          </div>

          <div className="pano-actions">
            <button
              type="button"
              className="pano-ctrl-btn"
              onClick={() => setAutoRotate((v) => !v)}
              title={autoRotate ? "Pause auto-pan" : "Auto-pan"}
            >
              {autoRotate ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <button
              type="button"
              className="pano-ctrl-btn"
              onClick={() => resetViewRef.current()}
              title="Reset view"
            >
              <RotateCcw size={15} />
            </button>
            <button
              type="button"
              className="pano-ctrl-btn close"
              onClick={onClose}
              aria-label="Close 360 viewer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div ref={hostRef} className="pano-canvas-host">
          {loading && <div className="pano-overlay-msg">Loading 360&deg; panorama...</div>}
          {error && <div className="pano-overlay-msg error">{error}</div>}
          <div className="pano-hint">Drag to look around 360&deg; &middot; Scroll to zoom</div>
        </div>
      </div>
    </div>
  );
};
