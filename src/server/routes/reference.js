import { Router } from "express";
import { projectPath } from "../lib/pipeline.js";
import { fetchReference } from "../lib/reference.js";

const router = Router({ mergeParams: true });

// POST /api/projects/:name/reference — { url } -> download the reel with yt-dlp
// into .ave/references/, its music into public/ (ready for audioClips), and
// the music's bpm, beats and drop (the beat where it hits hardest).
router.post("/reference", async (req, res) => {
  const url = req.body?.url;
  if (typeof url !== "string" || !/^https?:\/\//.test(url)) return res.status(400).json({ error: "url is required" });
  try {
    res.json(await fetchReference(projectPath(req.params.name), url));
  } catch (err) {
    res.status(err.status ?? 500).json({ error: err.message });
  }
});

export default router;
