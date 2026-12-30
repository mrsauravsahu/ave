import { existsSync, readdirSync } from "fs";
import path from "path";

const AVE_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");

// ave ships no LUTs. They are installed by cloning a pack into .assets/luts/, which
// git ignores (README, "LUTs"). Two layouts are read:
//   .assets/luts/          the library repo's own folders, or any pack cloned as
//                         .assets/luts/<pack>; an id is the path below it
//   the roots after it    folders whose ids are relative to themselves, kept
//                         because saved edits name LUTs that way
const LUTS = path.join(AVE_ROOT, ".assets", "luts");
const SAMSUNG = "SamsungLog_to_CineLUT_Rec709_v1.0";
export const LUT_ROOTS = [
  // `skip`: these have roots of their own below, and would be listed twice.
  { dir: LUTS, thumbs: null, skip: ["luts", "thumbnails", "film-luts", SAMSUNG] },
  { dir: path.join(LUTS, "luts"), thumbs: path.join(LUTS, "thumbnails") },
  { dir: path.join(LUTS, "film-luts", "luts"), thumbs: path.join(LUTS, "film-luts", "thumbnails") },
  { dir: path.join(LUTS, SAMSUNG), thumbs: null, label: "SamsungLog to CineLUT Rec709 v1.0" },
];

/** The .cube files under a folder, as paths relative to it, hidden folders left out. */
function cubesIn(dir, skip = [], rel = "") {
  return readdirSync(path.join(dir, rel), { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((e) => {
      const p = path.posix.join(rel, e.name);
      if (e.name.startsWith(".")) return [];
      if (e.isDirectory()) return skip.includes(p) ? [] : cubesIn(dir, skip, p);
      return e.name.endsWith(".cube") ? [p] : [];
    });
}

/**
 * Resolve a LUT id ("basics/cinematic.cube") to an absolute path, or null.
 * Rejects anything that escapes a root or is not a .cube file.
 */
export function resolveLut(id) {
  if (!id || !id.endsWith(".cube")) return null;
  for (const { dir, skip } of LUT_ROOTS) {
    if (skip?.includes(id.split("/")[0])) continue;
    const p = path.join(dir, id);
    if (p.startsWith(dir + path.sep) && existsSync(p)) return p;
  }
  return null;
}

/** Every LUT across every root, as {id, name, category, thumbnailPath}. */
export function listLuts() {
  const seen = new Set();
  const out = [];
  for (const { dir, thumbs, skip, label } of LUT_ROOTS) {
    if (!existsSync(dir)) continue;
    for (const id of cubesIn(dir, skip)) {
      if (seen.has(id)) continue; // first root wins
      seen.add(id);
      const cat = path.posix.dirname(id);
      const stem = path.posix.basename(id, ".cube");
      const thumbPath = thumbs ? path.join(thumbs, cat, `${stem}.jpg`) : null;
      out.push({
        id,
        name: stem.replace(/_/g, " "),
        category: cat === "." ? (label ?? "LUTs") : cat.replace(/_/g, " "),
        thumbnailPath: thumbPath && existsSync(thumbPath) ? { cat, stem } : null,
      });
    }
  }
  return out;
}
