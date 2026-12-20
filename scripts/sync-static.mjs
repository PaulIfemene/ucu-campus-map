import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

const dbPath = path.join(projectRoot, "server-data", "ucu-map.sqlite");
const uploadsSrcDir = path.join(projectRoot, "server-data", "uploads");
const publicDataDir = path.join(projectRoot, "public", "data");
const publicUploadsDir = path.join(projectRoot, "public", "uploads");

if (!fs.existsSync(dbPath)) {
  console.log("[sync:static] No local server-data/ucu-map.sqlite found (CI/Netlify build) - using committed public/data/ files.");
  process.exit(0);
}

fs.mkdirSync(publicDataDir, { recursive: true });
fs.mkdirSync(publicUploadsDir, { recursive: true });

const db = new DatabaseSync(dbPath, { readOnly: true });

const campusRow = db.prepare("SELECT data_json FROM campus_state WHERE id = 1").get();
const campus = campusRow ? JSON.parse(campusRow.data_json) : null;

const tagRows = db
  .prepare(
    "SELECT id, name, description, type, icon, x, y, building_id, cover_photo, photos_json, panoramas_json FROM tags ORDER BY rowid ASC"
  )
  .all();
const tags = tagRows.map((r) => ({
  id: r.id,
  name: r.name,
  description: r.description,
  type: r.type,
  icon: r.icon,
  x: r.x,
  y: r.y,
  ...(r.building_id ? { buildingId: r.building_id } : {}),
  ...(r.cover_photo ? { coverPhoto: r.cover_photo } : {}),
  photos: JSON.parse(r.photos_json || "[]"),
  panoramas: JSON.parse(r.panoramas_json || "[]"),
}));

const settingRows = db.prepare("SELECT key, value FROM settings").all();
const settings = {};
for (const row of settingRows) {
  try {
    settings[row.key] = JSON.parse(row.value);
  } catch {
    settings[row.key] = row.value;
  }
}

db.close();

const updatedAt = new Date().toISOString();

if (campus) {
  fs.writeFileSync(path.join(publicDataDir, "campus.json"), JSON.stringify(campus, null, 2), "utf8");
}
fs.writeFileSync(path.join(publicDataDir, "tags.json"), JSON.stringify(tags, null, 2), "utf8");
fs.writeFileSync(path.join(publicDataDir, "settings.json"), JSON.stringify(settings, null, 2), "utf8");
fs.writeFileSync(
  path.join(publicDataDir, "manifest.json"),
  JSON.stringify(
    {
      updatedAt,
      source: "git-build",
      buildingsCount: Array.isArray(campus?.buildings) ? campus.buildings.length : 0,
      tagsCount: tags.length,
    },
    null,
    2
  ),
  "utf8"
);

let copied = 0;
if (fs.existsSync(uploadsSrcDir)) {
  for (const file of fs.readdirSync(uploadsSrcDir)) {
    const src = path.join(uploadsSrcDir, file);
    const dst = path.join(publicUploadsDir, file);
    if (fs.statSync(src).isFile()) {
      fs.copyFileSync(src, dst);
      copied += 1;
    }
  }
}

console.log(
  `[sync:static] Synced ${campus?.buildings?.length ?? 0} buildings, ${tags.length} mapped locations, settings, and ${copied} uploaded image(s) into public/ (timestamp ${updatedAt}).`
);
