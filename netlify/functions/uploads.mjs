import path from "node:path";
import { getStore } from "@netlify/blobs";

const EXT_TO_MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
};

/**
 * Serves images uploaded live through the deployed Netlify Admin dashboard from Netlify Blobs.
 * Bundled images in public/uploads/ are served directly by Netlify's static CDN first.
 */
export default async function handler(req) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const urlObj = new URL(req.url);
  let rawName = urlObj.pathname;
  if (rawName.startsWith("/.netlify/functions/uploads/")) {
    rawName = rawName.slice("/.netlify/functions/uploads/".length);
  } else if (rawName.startsWith("/uploads/")) {
    rawName = rawName.slice("/uploads/".length);
  }

  const cleanName = path.basename(decodeURIComponent(rawName || ""));
  if (!cleanName || cleanName.includes("..")) {
    return new Response("Not Found", { status: 404 });
  }

  try {
    const uploadsStore = getStore("ucu-campus-uploads");
    const entry = await uploadsStore.getWithMetadata(cleanName, { type: "arrayBuffer" });
    if (!entry || !entry.data) {
      return new Response("Not Found", { status: 404 });
    }

    const ext = path.extname(cleanName).toLowerCase();
    const mimeType =
      (entry.metadata && typeof entry.metadata.mimeType === "string" && entry.metadata.mimeType) ||
      EXT_TO_MIME[ext] ||
      "application/octet-stream";

    return new Response(entry.data, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("Not Found", { status: 404 });
  }
}
