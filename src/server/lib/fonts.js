import { execFileSync } from "child_process";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "fs";
import path from "path";

// Fonts dropped in automated-video-editing/.assets/fonts/ (subfolders included) are
// offered in the font picker next to the system ones, without being installed
// on the machine. A render that uses one runs melt against a fontconfig setup
// that also reads this directory: see meltFontEnv().
export const FONT_DIR = path.resolve(import.meta.dirname, "..", "..", "..", ".assets", "fonts");

// Web fonts are not font files as far as the renderer is concerned.
const FONT_EXTS = new Set([".ttf", ".otf", ".ttc", ".otc"]);

/** The font files in FONT_DIR, searched recursively. */
export function localFontFiles() {
  if (!existsSync(FONT_DIR)) return [];
  return readdirSync(FONT_DIR, { recursive: true })
    .filter((f) => FONT_EXTS.has(path.extname(f).toLowerCase()))
    .map((f) => path.join(FONT_DIR, f))
    .sort();
}

/**
 * A signature of the local font dir: it changes when a font is added,
 * removed or replaced. The route uses it to know when to rebuild the list.
 */
export function localSignature() {
  return localFontFiles()
    .map((f) => {
      const s = statSync(f);
      return `${path.relative(FONT_DIR, f)}:${s.size}:${Math.round(s.mtimeMs)}`;
    })
    .join("|");
}

/** The families the system has, as fontconfig reports them. */
function systemFamilies() {
  const families = new Set();
  try {
    const out = execFileSync("fc-list", [":", "family"], {
      encoding: "utf-8",
      maxBuffer: 8 * 1024 * 1024,
    });
    for (const line of out.split("\n")) {
      // A line is a comma-separated list of aliases for one face; the first is
      // the family name in the default locale, which is what melt matches on.
      const first = line.split(",")[0].trim();
      if (first) families.add(first);
    }
  } catch {
    // no fontconfig: the local fonts below are still offered
  }
  return families;
}

/** The families of the fonts in FONT_DIR, as fontconfig reports them. */
export function localFamilies() {
  const families = new Set();
  for (const file of localFontFiles()) {
    try {
      const out = execFileSync("fc-query", ["--format=%{family}\n", file], {
        encoding: "utf-8",
      });
      for (const line of out.split("\n")) {
        const first = line.split(",")[0].trim();
        if (first) families.add(first);
      }
    } catch {
      // fc-query could not read the file: not a font, or no fontconfig. The
      // picker simply does not offer it.
    }
  }
  return [...families];
}

/**
 * The faces in FONT_DIR, one per file: the name the picker shows, the family
 * and weight fontconfig knows it by, and whether it slants.
 *
 * A family is not enough to name a face. "Britti Sans Trial" has eight files in
 * it and the picker could only ever ask for the family, so the render always
 * drew the Regular. The full name ("Britti Sans Trial Bold") names the file,
 * and `resolveFontName` turns it back into the family + weight + slant that
 * fontconfig matches on — asking for the full name as a family does not work:
 * fc-match "Britti Sans Trial Bold" returns the *italic* file, because that is
 * the one carrying the name as an alias.
 */
const LOCAL_FACE_FORMAT = "%{file}\t%{family}\t%{fullname}\t%{weight}\t%{slant}\n";

/** Lines of LOCAL_FACE_FORMAT as faces. Exported for testing. */
export function parseLocalFaces(out) {
  const faces = [];
  for (const line of out.split("\n")) {
    const [file, family, fullname, weight, slant] = line.split("\t");
    if (!file || !family) continue;
    const fam = family.split(",")[0].trim();
    const label = (fullname ?? "").split(",")[0].trim() || fam;
    faces.push({
      file,
      family: fam,
      label,
      weight: cssWeight(weight),
      italic: Number(slant) > 0,
    });
  }
  return faces;
}

let localFacesCache = null;
let localFacesSig = null;

/** Every face in FONT_DIR, cached until a file there changes. */
export function localFaces() {
  const sig = localSignature();
  if (localFacesCache && sig === localFacesSig) return localFacesCache;
  let out = "";
  for (const file of localFontFiles()) {
    try {
      out += execFileSync("fc-query", [`--format=${LOCAL_FACE_FORMAT}`, file], { encoding: "utf-8" });
    } catch {
      // not a font fontconfig can read; it simply is not offered
    }
  }
  // Two files claiming one name would make the picker ambiguous; the first wins.
  const seen = new Set();
  localFacesCache = parseLocalFaces(out).filter((f) => !seen.has(f.label) && seen.add(f.label));
  localFacesSig = sig;
  return localFacesCache;
}

/** The names the picker offers for FONT_DIR: one per face, not per family. */
export function localFaceNames() {
  return localFaces().map((f) => f.label);
}

/**
 * What to render a chosen font name as. A FONT_DIR face's name resolves to its
 * family, weight and slant; anything else is a family name and passes through.
 */
export function resolveFontName(name) {
  const face = localFaces().find((f) => f.label === name);
  if (face) return { family: face.family, weight: face.weight, italic: face.italic };
  return { family: name, weight: null, italic: false };
}

/** Each group sorted, the fonts in FONT_DIR first, and a family in both listed once. */
export function orderFamilies(local, system) {
  const sorted = (list) => [...list].sort((a, b) => a.localeCompare(b));
  const own = new Set(local);
  return [...sorted(own), ...sorted([...new Set(system)].filter((f) => !own.has(f)))];
}

/**
 * Everything the renderer can be asked for: each face in FONT_DIR by its own
 * name, then the system's families. A system family is still one entry — its
 * faces are the machine's, not files this project ships, and listing every one
 * would bury the fonts in fonts/ under hundreds of rows.
 */
export function fontFamilies() {
  return orderFamilies(localFaceNames(), systemFamilies());
}

// Font files a browser can load. Most of macOS's own fonts are .ttc collections,
// which it cannot: on the same machine those still resolve by name.
const BROWSER_FONT_EXTS = new Set([".ttf", ".otf", ".woff", ".woff2"]);
const FACE_FORMAT = "%{file}\t%{family}\t%{weight}\t%{slant}\n";

// fontconfig's weight scale to CSS's.
const CSS_WEIGHTS = [[0, 100], [40, 200], [50, 300], [55, 350], [75, 400], [80, 400], [100, 500], [180, 600], [200, 700], [205, 800], [210, 900], [215, 950]];

function cssWeightOf(fc) {
  let best = CSS_WEIGHTS[0];
  for (const w of CSS_WEIGHTS) if (Math.abs(w[0] - fc) < Math.abs(best[0] - fc)) best = w;
  return best[1];
}

/** A fontconfig weight, or a variable font's "[0 210]" range, as a CSS font-weight. */
export function cssWeight(value) {
  const range = /^\[(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)\]$/.exec(String(value).trim());
  if (range) return `${cssWeightOf(Number(range[1]))} ${cssWeightOf(Number(range[2]))}`;
  return String(cssWeightOf(Number(value) || 80));
}

/** Lines of FACE_FORMAT as faces: { family, file, weight, style }, browser-loadable ones only. */
export function parseFaces(out) {
  const faces = [];
  for (const line of out.split("\n")) {
    const [file, family, weight, slant] = line.split("\t");
    if (!file || !family || !BROWSER_FONT_EXTS.has(path.extname(file).toLowerCase())) continue;
    faces.push({
      family: family.split(",")[0].trim(),
      file,
      weight: cssWeight(weight),
      style: Number(slant) === 100 ? "italic" : Number(slant) === 110 ? "oblique" : "normal",
    });
  }
  return faces;
}

let facesCache = null;
let facesSig = null;

/** The loadable faces of a family, from FONT_DIR first, then the system. */
export function fontFaces(family) {
  const sig = localSignature();
  if (!facesCache || sig !== facesSig) {
    let out = "";
    for (const file of localFontFiles()) {
      try {
        out += execFileSync("fc-query", [`--format=${FACE_FORMAT}`, file], { encoding: "utf-8" });
      } catch {
        // not a font fontconfig can read
      }
    }
    try {
      out += execFileSync("fc-list", [`--format=${FACE_FORMAT}`], { encoding: "utf-8", maxBuffer: 16 * 1024 * 1024 });
    } catch {
      // no fontconfig: only what FONT_DIR gave, if anything
    }
    facesCache = parseFaces(out);
    facesSig = sig;
  }
  // A FONT_DIR face asked for by its own name is that one file, registered
  // under the name the picker showed: the browser then draws the face the
  // render will use, whatever weight the CSS around it asks for.
  const own = localFaces().find((f) => f.label === family);
  if (own) return [{ family, file: own.file, weight: own.weight, style: own.italic ? "italic" : "normal" }];
  // FONT_DIR comes first, so a font also installed on the system is served from there.
  const seen = new Set();
  return facesCache.filter((f) => {
    const key = `${f.weight}/${f.style}`;
    if (f.family !== family || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The system's own fontconfig file, which the generated one includes. */
function systemFontsConf() {
  try {
    const prefix = execFileSync("brew", ["--prefix"], { encoding: "utf-8" }).trim();
    const conf = path.join(prefix, "etc", "fonts", "fonts.conf");
    if (existsSync(conf)) return conf;
  } catch {
    // not Homebrew
  }
  return "/etc/fonts/fonts.conf";
}

/**
 * Write a fontconfig file that reads the system's fonts plus FONT_DIR, and
 * return its path. It lives in FONT_DIR, which git ignores.
 */
function writeFontsConf() {
  const conf = path.join(FONT_DIR, ".fonts.conf");
  const esc = (v) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  writeFileSync(
    conf,
    [
      `<?xml version="1.0"?>`,
      `<!DOCTYPE fontconfig SYSTEM "fonts.dtd">`,
      `<fontconfig>`,
      `  <include ignore_missing="yes">${esc(systemFontsConf())}</include>`,
      `  <dir>${esc(FONT_DIR)}</dir>`,
      `</fontconfig>`,
      ``,
    ].join("\n"),
    "utf-8",
  );
  return conf;
}

/**
 * The environment a melt render needs for the fonts in FONT_DIR, or null when
 * the MLT document uses none of them.
 *
 * melt draws text with Qt by default, and Qt on macOS asks CoreText, which
 * only knows installed fonts. With the Qt module skipped, melt's text filters
 * fall back to pango, and pango on its fontconfig backend reads the generated
 * fontconfig file, so FONT_DIR is found without installing anything. Renders
 * that only use system fonts keep the Qt path and look exactly as before.
 */
export function meltFontEnv(mltXml) {
  const local = new Set(localFamilies());
  if (local.size === 0) return null;
  const used = [...mltXml.matchAll(/<property name="family">([^<]*)<\/property>/g)].map((m) =>
    m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"),
  );
  if (!used.some((f) => local.has(f))) return null;
  mkdirSync(FONT_DIR, { recursive: true });
  return {
    ...process.env,
    FONTCONFIG_FILE: writeFontsConf(),
    PANGOCAIRO_BACKEND: "fc",
    MLT_REPOSITORY_DENY: "libmltqt6",
  };
}
