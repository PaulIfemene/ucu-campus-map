import { jsPDF } from "jspdf";
import type { BuildingFootprint, CampusData } from "../types/campus";
import type { GeneralSettings } from "../types/settings";
import type { CampusTag } from "../types/tags";

interface MappedLocationEntry {
  number: number;
  name: string;
  type: string;
  description: string;
  x: number;
  y: number;
  floors?: number;
}

function loadImageAsDataUrl(
  url: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d");
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0);
      resolve({
        dataUrl: c.toDataURL("image/png"),
        width: img.naturalWidth,
        height: img.naturalHeight,
      });
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function buildingCentroid(b: BuildingFootprint): { x: number; y: number } {
  const n = Math.max(1, b.points.length);
  return {
    x: b.points.reduce((s, p) => s + p[0], 0) / n,
    y: b.points.reduce((s, p) => s + p[1], 0) / n,
  };
}

/**
 * Collects EVERY mapped location across both `tags` and any named buildings in `campus.buildings`
 * (deduplicated cleanly by buildingId), with zero artificial limit.
 */
function buildCompleteMappedList(campus: CampusData, tags: CampusTag[]): MappedLocationEntry[] {
  const buildingMap = new Map(campus.buildings.map((b) => [b.id, b]));
  const coveredBuildingIds = new Set<string>();
  const entries: MappedLocationEntry[] = [];

  for (const tag of tags) {
    const linked = tag.buildingId ? buildingMap.get(tag.buildingId) : undefined;
    if (tag.buildingId) coveredBuildingIds.add(tag.buildingId);

    entries.push({
      number: entries.length + 1,
      name: (tag.name || linked?.name || "Unnamed Location").trim(),
      type: (tag.type || linked?.type || (linked ? "Building" : "Campus Location")).trim(),
      description: (tag.description || linked?.description || "").trim(),
      x: tag.x,
      y: tag.y,
      floors: linked?.floors,
    });
  }

  // Also include any building that was named directly without a linked tag entry
  for (const b of campus.buildings) {
    if (coveredBuildingIds.has(b.id)) continue;
    const customName = b.name?.trim();
    if (!customName) continue;
    const center = buildingCentroid(b);
    entries.push({
      number: entries.length + 1,
      name: customName,
      type: (b.type || "Building").trim(),
      description: (b.description || "").trim(),
      x: center.x,
      y: center.y,
      floors: b.floors,
    });
  }

  // Also include any named Campus Gates that aren't already listed by a matching tag name
  const existingNames = new Set(entries.map((e) => e.name.toLowerCase()));
  for (const gate of campus.gates ?? []) {
    const gName = gate.name?.trim();
    if (!gName || existingNames.has(gName.toLowerCase())) continue;
    entries.push({
      number: entries.length + 1,
      name: gName,
      type: "Campus Gate",
      description: "University entrance gate",
      x: gate.x,
      y: gate.y,
    });
  }

  return entries;
}

/**
 * Gently nudges overlapping PDF marker circles apart by a tiny offset so dense building
 * clusters keep every pin number legible while preserving true map location via a hairline tick.
 */
function layoutNonOverlappingMarkers(
  rawMarkers: Array<{ entry: MappedLocationEntry; anchorX: number; anchorY: number }>,
  minDistMm: number,
  mapBounds: { minX: number; maxX: number; minY: number; maxY: number }
): Array<{ entry: MappedLocationEntry; anchorX: number; anchorY: number; drawX: number; drawY: number }> {
  const nodes = rawMarkers.map((m) => ({
    ...m,
    drawX: m.anchorX,
    drawY: m.anchorY,
  }));

  for (let iter = 0; iter < 18; iter++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const dx = nodes[j].drawX - nodes[i].drawX;
        const dy = nodes[j].drawY - nodes[i].drawY;
        const dist = Math.hypot(dx, dy);
        if (dist < minDistMm) {
          const push = (minDistMm - dist) * 0.52;
          const ux = dist > 0.01 ? dx / dist : Math.cos((i + j) * 1.7);
          const uy = dist > 0.01 ? dy / dist : Math.sin((i + j) * 1.7);
          nodes[i].drawX -= ux * push;
          nodes[i].drawY -= uy * push;
          nodes[j].drawX += ux * push;
          nodes[j].drawY += uy * push;
          moved = true;
        }
      }
    }
    // Keep pins gently tethered close to their real anchor & strictly inside the map frame
    for (const n of nodes) {
      const pullX = n.anchorX - n.drawX;
      const pullY = n.anchorY - n.drawY;
      const d = Math.hypot(pullX, pullY);
      const maxOffset = 4.2;
      if (d > maxOffset) {
        n.drawX = n.anchorX - (pullX / d) * maxOffset;
        n.drawY = n.anchorY - (pullY / d) * maxOffset;
      }
      n.drawX = Math.max(mapBounds.minX, Math.min(mapBounds.maxX, n.drawX));
      n.drawY = Math.max(mapBounds.minY, Math.min(mapBounds.maxY, n.drawY));
    }
    if (!moved) break;
  }

  return nodes;
}

/**
 * Generates and downloads a print-ready Landscape A4 PDF of the full top-down campus map:
 * - Page 1: Full-campus orthographic top-down render with ALL mapped locations pinned + start of legend
 * - Page 2+: Automatically paginated complete Campus Locations Directory so zero mapped places are ever omitted
 */
export async function downloadTopDownMapPdf(params: {
  snapshotDataUrl: string;
  bounds: { left: number; right: number; top: number; bottom: number };
  campus: CampusData;
  tags: CampusTag[];
  settings: GeneralSettings;
}): Promise<number> {
  const { snapshotDataUrl, bounds, campus, tags, settings } = params;
  const allEntries = buildCompleteMappedList(campus, tags);

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth(); // 297mm
  const pageH = doc.internal.pageSize.getHeight(); // 210mm
  const margin = 10;

  const logo = await loadImageAsDataUrl("/assets/ucu-logo.png");
  const dateStr = new Date().toLocaleDateString("en-UG", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  // Compute total pages ahead of time for clean "Page X of Y" footers
  const page1LegendCount = Math.min(16, allEntries.length);
  const remainingCount = Math.max(0, allEntries.length - page1LegendCount);
  const dirCols = 3;
  const dirRowsPerCol = 12; // 36 spacious entries per directory page
  const perDirectoryPage = dirCols * dirRowsPerCol;
  const extraPages = remainingCount > 0 ? Math.ceil(remainingCount / perDirectoryPage) : 0;
  const totalPages = 1 + extraPages;

  const drawHeader = (subtitle: string) => {
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageW, pageH, "F");

    if (logo) {
      const logoH = 11.2;
      const logoW = logoH * (logo.width / Math.max(1, logo.height));
      doc.addImage(logo.dataUrl, "PNG", margin, 6.2, logoW, logoH);
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12.8);
    doc.setTextColor(15, 23, 42);
    doc.text(`${settings.campusTitle} (${subtitle})`, pageW - margin, 11.2, { align: "right" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${settings.domainLabel}  |  ${allEntries.length} Mapped Locations  |  Exported ${dateStr}`,
      pageW - margin,
      16.2,
      { align: "right" }
    );

    doc.setDrawColor(233, 30, 99);
    doc.setLineWidth(0.55);
    doc.line(margin, 20.2, pageW - margin, 20.2);
  };

  const drawFooter = (pageNum: number) => {
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(margin, pageH - 10, pageW - margin, pageH - 10);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);
    doc.setTextColor(71, 85, 105);
    doc.text(settings.copyrightText, margin, pageH - 5.5);
    doc.text(
      `${campus.buildings.length} Modeled Buildings  |  ${allEntries.length} Mapped Places  |  Page ${pageNum} of ${totalPages}`,
      pageW - margin,
      pageH - 5.5,
      { align: "right" }
    );
  };

  // =========================================================================
  // PAGE 1: FULL TOP-DOWN CAMPUS MAP WITH EVERY MAPPED LOCATION PINNED
  // =========================================================================
  drawHeader("Top-Down Map");

  const mapX = margin;
  const mapY = 23;
  const mapW = pageW - margin * 2; // 277mm
  const mapH = mapW * 0.5; // 138.5mm (exact 2:1 aspect ratio)

  doc.addImage(snapshotDataUrl, "PNG", mapX, mapY, mapW, mapH);

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.rect(mapX, mapY, mapW, mapH, "S");

  // Compass North indicator
  const compX = mapX + mapW - 10.5;
  const compY = mapY + 10.5;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(148, 163, 184);
  doc.circle(compX, compY, 5.8, "FD");
  doc.setFillColor(233, 30, 99);
  doc.triangle(compX, compY - 4.0, compX - 1.7, compY + 0.5, compX + 1.7, compY + 0.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.2);
  doc.setTextColor(15, 23, 42);
  doc.text("N", compX, compY + 4.1, { align: "center" });

  // Project and plot ALL mapped locations (no 16-item cap!)
  const spanX = bounds.right - bounds.left;
  const spanZ = bounds.bottom - bounds.top;
  const pinRadius = allEntries.length > 55 ? 1.85 : allEntries.length > 25 ? 2.15 : 2.55;
  const pinFontSize = allEntries.length > 55 ? 4.8 : allEntries.length > 25 ? 5.4 : 6.1;

  const rawMarkers: Array<{ entry: MappedLocationEntry; anchorX: number; anchorY: number }> = [];
  for (const entry of allEntries) {
    const wx = entry.x - campus.meta.imageWidth * 0.5;
    const wz = entry.y - campus.meta.imageHeight * 0.5;
    const u = (wx - bounds.left) / spanX;
    const v = (wz - bounds.top) / spanZ;
    if (u < 0 || u > 1 || v < 0 || v > 1) continue;
    rawMarkers.push({
      entry,
      anchorX: mapX + u * mapW,
      anchorY: mapY + v * mapH,
    });
  }

  const placedMarkers = layoutNonOverlappingMarkers(rawMarkers, pinRadius * 2.18, {
    minX: mapX + pinRadius + 1,
    maxX: mapX + mapW - pinRadius - 1,
    minY: mapY + pinRadius + 1,
    maxY: mapY + mapH - pinRadius - 1,
  });

  // Draw subtle leader ticks first if any pin was gently nudged from its anchor
  for (const m of placedMarkers) {
    if (Math.hypot(m.drawX - m.anchorX, m.drawY - m.anchorY) > 1.1) {
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.25);
      doc.line(m.anchorX, m.anchorY, m.drawX, m.drawY);
      doc.setFillColor(233, 30, 99);
      doc.circle(m.anchorX, m.anchorY, 0.55, "F");
    }
  }

  // Draw numbered circles on top
  for (const m of placedMarkers) {
    doc.setFillColor(15, 23, 42);
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.4);
    doc.circle(m.drawX, m.drawY, pinRadius, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(pinFontSize);
    doc.setTextColor(255, 255, 255);
    doc.text(String(m.entry.number), m.drawX, m.drawY + pinRadius * 0.33, { align: "center" });
  }

  // Page 1 Bottom Legend Strip (1..16)
  const legY = mapY + mapH + 5.2;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  const legendHeading =
    remainingCount > 0
      ? `CAMPUS LOCATIONS LEGEND (1-${page1LegendCount} of ${allEntries.length}  |  Full Directory Continues on Page 2)`
      : `CAMPUS LOCATIONS LEGEND (${allEntries.length} Mapped Places)`;
  doc.text(legendHeading, margin, legY);

  const p1Cols = 4;
  const p1ColW = (pageW - margin * 2) / p1Cols;
  const p1RowsPerCol = 4;

  allEntries.slice(0, page1LegendCount).forEach((entry, idx) => {
    const col = Math.floor(idx / p1RowsPerCol);
    const row = idx % p1RowsPerCol;
    const lx = margin + col * p1ColW;
    const ly = legY + 5 + row * 6.2;

    doc.setFillColor(233, 30, 99);
    doc.circle(lx + 2.2, ly - 1.1, 2.0, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.9);
    doc.setTextColor(255, 255, 255);
    doc.text(String(entry.number), lx + 2.2, ly - 0.3, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.1);
    doc.setTextColor(30, 41, 59);
    const cleanName = entry.name.length > 29 ? `${entry.name.slice(0, 27)}...` : entry.name;
    doc.text(cleanName, lx + 5.5, ly - 1.2);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.1);
    doc.setTextColor(100, 116, 139);
    doc.text(entry.type, lx + 5.5, ly + 1.6);
  });

  drawFooter(1);

  // =========================================================================
  // PAGE 2+: COMPLETE MULTI-PAGE CAMPUS LOCATIONS DIRECTORY (ALL REMAINING)
  // =========================================================================
  for (let pIdx = 0; pIdx < extraPages; pIdx++) {
    doc.addPage("a4", "landscape");
    const pageNum = 2 + pIdx;
    const startIdx = page1LegendCount + pIdx * perDirectoryPage;
    const slice = allEntries.slice(startIdx, startIdx + perDirectoryPage);
    const firstNum = slice[0]?.number ?? startIdx + 1;
    const lastNum = slice[slice.length - 1]?.number ?? startIdx + slice.length;

    drawHeader(`Locations Directory ${firstNum}-${lastNum}`);

    const gridTop = 26.5;
    const colGap = 6;
    const colW = (pageW - margin * 2 - colGap * (dirCols - 1)) / dirCols;
    const rowH = 13.8;

    slice.forEach((entry, idx) => {
      const col = Math.floor(idx / dirRowsPerCol);
      const row = idx % dirRowsPerCol;
      const x = margin + col * (colW + colGap);
      const y = gridTop + row * rowH;

      // Subtle card backdrop per directory entry
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.roundedRect(x, y, colW, rowH - 1.8, 1.8, 1.8, "FD");

      // Numbered pin badge matching Page 1 map
      doc.setFillColor(233, 30, 99);
      doc.circle(x + 4.4, y + 4.8, 2.6, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(255, 255, 255);
      doc.text(String(entry.number), x + 4.4, y + 5.7, { align: "center" });

      // Name
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.1);
      doc.setTextColor(15, 23, 42);
      const maxTitle = 38;
      const titleText =
        entry.name.length > maxTitle ? `${entry.name.slice(0, maxTitle - 2)}...` : entry.name;
      doc.text(titleText, x + 8.8, y + 4.8);

      // Type + Floors + Description line
      const metaBits = [entry.type];
      if (entry.floors && entry.floors > 1) metaBits.push(`${entry.floors} Floors`);
      const detail = entry.description
        ? `${metaBits.join(" | ")} - ${entry.description}`
        : metaBits.join(" | ");

      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.6);
      doc.setTextColor(71, 85, 105);
      const cleanDetail = detail.length > 56 ? `${detail.slice(0, 54)}...` : detail;
      doc.text(cleanDetail, x + 8.8, y + 8.9);
    });

    drawFooter(pageNum);
  }

  doc.save("UCU-Campus-Map-Top-View.pdf");
  return allEntries.length;
}
