import { Router } from "express";
import { EXTRAS_DIR, listExtras, probeMedia, resolveExtra } from "../lib/extras.js";
import { sendPoster } from "../lib/posters.js";

const router = Router();

// GET /api/library/extras — the funny clips and instant sounds, by name, with the
// length and picture size of each. Adding one to a project is
// POST /api/projects/:name/extras.
router.get("/", (_req, res) => {
  const files = listExtras(EXTRAS_DIR).map((e) => ({ ...e, ...probeMedia(resolveExtra(EXTRAS_DIR, e.file)) }));
  res.json({ files, total: files.length });
});

// GET /api/library/extras/:file/content — the media itself, for previewing
router.get("/:file/content", (req, res) => {
  const full = resolveExtra(EXTRAS_DIR, req.params.file);
  if (!full) return res.status(404).json({ error: "No such extra" });
  res.sendFile(full);
});

// GET /api/library/extras/:file/poster — first frame of a video
router.get("/:file/poster", (req, res) => {
  const full = resolveExtra(EXTRAS_DIR, req.params.file);
  if (!full) return res.status(404).json({ error: "No such extra" });
  sendPoster(res, full);
});

export default router;
