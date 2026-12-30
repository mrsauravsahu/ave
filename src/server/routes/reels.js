import { Router } from "express";
import { reelQueue } from "../lib/reel-jobs.js";

const router = Router();

// GET /api/reel-queue — the background reel queue: whether it is paused, the
// job running now (step, and why it is waiting if it is) and the jobs behind it.
// Pausing is a setting (PUT /api/settings { reelsPaused }), so it survives a
// restart.
router.get("/", (_req, res) => res.json(reelQueue()));

export default router;
