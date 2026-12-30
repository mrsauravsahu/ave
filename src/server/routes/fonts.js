import { Router } from "express";
import { fontFaces, fontFamilies, localFaceNames, localSignature } from "../lib/fonts.js";

const router = Router();

// The renderer draws text through fontconfig, so the fonts melt can use are
// exactly the ones fc-list reports. Asking fontconfig keeps the picker honest
// rather than offering families that would silently fall back at render time.
//
// The system list is read once, since it only changes when the machine's
// fonts change. The fonts in automated-video-editing/.assets/fonts/ are watched by
// their signature instead, so dropping a file in there shows up in the picker
// without a restart.
let cached = null;
let cachedSig = null;

router.get("/", (_req, res) => {
  const sig = localSignature();
  if (!cached || sig !== cachedSig) {
    cached = fontFamilies();
    cachedSig = sig;
  }
  res.json(cached);
});

// GET /api/fonts/local — the faces in fonts/, by the name the picker shows.
// They are installed nowhere, so the picker loads them to show each name in its
// own face — which is the point of listing a family's faces separately.
router.get("/local", (_req, res) => {
  res.json([...new Set(localFaceNames())]);
});

// GET /api/fonts/:family/faces — the family's font files, so the editor preview
// can draw text in the font the render will use on a device that does not have
// it installed. Files are only ever looked up here, by family and position, so
// a request cannot name a path.
router.get("/:family/faces", (req, res) => {
  const faces = fontFaces(req.params.family).map(({ weight, style }) => ({ weight, style }));
  res.json({ faces });
});

// GET /api/fonts/:family/faces/:index — one font file
router.get("/:family/faces/:index", (req, res) => {
  const face = fontFaces(req.params.family)[Number(req.params.index)];
  if (!face) return res.status(404).json({ error: "Font not found" });
  res.sendFile(face.file, { dotfiles: "allow", maxAge: "1d" });
});

export default router;
