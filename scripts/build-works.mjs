import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const outFile = path.join(root, "data", "works.js");
const collections = [
  { mediaType: "art", dir: "art" },
  { mediaType: "video", dir: "video" },
  { mediaType: "animation", dir: "animation" },
];
const all = [];
const ids = new Set();

for (const collection of collections) {
  const worksDir = path.join(root, "content", "works", collection.dir);
  const files = (await readdir(worksDir)).filter((name) => name.endsWith(".json")).sort();
  const collectionItems = [];

  for (const file of files) {
    const fullPath = path.join(worksDir, file);
    const item = JSON.parse(await readFile(fullPath, "utf8"));
    const label = path.posix.join("content", "works", collection.dir, file);
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error(`Invalid work object: ${label}`);
    for (const field of ["id", "title", "mediaType", "category"]) {
      if (typeof item[field] !== "string" || !item[field].trim()) throw new Error(`Missing ${field} in ${label}`);
    }
    if (item.mediaType !== collection.mediaType) throw new Error(`Wrong mediaType in ${label}: expected ${collection.mediaType}, got ${item.mediaType}`);
    item.imagePath = typeof item.imagePath === "string" ? item.imagePath.trim() : "";
    item.youtubeId = typeof item.youtubeId === "string" ? item.youtubeId.trim() : "";
    if (item.mediaType === "art" && !item.imagePath) throw new Error(`Missing imagePath for artwork in ${label}`);
    if (["video", "animation"].includes(item.mediaType) && !item.youtubeId) throw new Error(`Missing youtubeId in ${label}`);
    if (!item.imagePath && item.youtubeId) item.imagePath = `https://img.youtube.com/vi/${item.youtubeId}/hqdefault.jpg`;
    if (ids.has(item.id)) throw new Error(`Duplicate work id: ${item.id}`);
    ids.add(item.id);
    const requestedOrder = Number(item.order);
    item.order = Number.isFinite(requestedOrder) ? requestedOrder : 0;
    item.published = item.published !== false;
    item.featured = item.featured !== false;
    item.tags = Array.isArray(item.tags) ? item.tags : [];
    collectionItems.push(item);
  }

  // An order of 0 means automatic placement at the top of this collection.
  // Among automatic items, newer dates appear first; manually numbered items keep
  // their relative order and remain below automatically placed items.
  const automaticItems = collectionItems.filter((item) => item.order <= 0);
  const manualItems = collectionItems.filter((item) => item.order > 0);
  const dateValue = (item) => {
    const parsed = Date.parse(item.date || "");
    if (Number.isFinite(parsed)) return parsed;
    const year = Number(item.year);
    return Number.isFinite(year) ? Date.UTC(year, 0, 1) : 0;
  };
  automaticItems.sort((a, b) =>
    (dateValue(b) - dateValue(a)) || a.title.localeCompare(b.title, "ko")
  );
  automaticItems.forEach((item, index) => {
    item.order = index - automaticItems.length;
  });
  for (const item of [...automaticItems, ...manualItems]) {
    all.push(item);
  }
}

const sortWorks = (a, b) => (a.order - b.order) || a.title.localeCompare(b.title, "ko");
const published = all.filter((item) => item.published);
const result = {
  art: published.filter((item) => item.mediaType === "art").sort(sortWorks),
  video: published.filter((item) => item.mediaType === "video").sort(sortWorks),
  animation: published.filter((item) => item.mediaType === "animation").sort(sortWorks),
};
await mkdir(path.dirname(outFile), { recursive: true });
const payload = "/* Generated from content/works/{art,video,animation}/*.json. Do not edit manually. */\nwindow.PORTFOLIO_WORKS = " + JSON.stringify(result, null, 2) + ";\n";
await writeFile(outFile, payload, "utf8");
console.log(`Validated ${all.length} works; publishing ${published.length} (${result.art.length} illustration, ${result.video.length} video, ${result.animation.length} animation).`);

// Build editable homepage content from Pages CMS.
const sitePath = path.join(root, "content", "site-settings.json");
const siteOutFile = path.join(root, "data", "site.js");
const site = JSON.parse(await readFile(sitePath, "utf8"));
if (!site || typeof site !== "object" || Array.isArray(site)) {
  throw new Error("Invalid site settings: content/site-settings.json");
}
const sitePayload = "/* Generated from content/site-settings.json. Do not edit manually. */\nwindow.PORTFOLIO_SITE = " + JSON.stringify(site, null, 2) + ";\n";
await writeFile(siteOutFile, sitePayload, "utf8");
console.log("Generated homepage site settings.");
