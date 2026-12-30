import { Router } from "express";
import { getSettings, saveSettings } from "../lib/settings.js";
import { REEL_LENGTHS, reelCount, reelSeconds } from "../lib/reels.js";
import { logger } from "../lib/log.js";

const log = logger("settings");

const router = Router();

// GET /api/settings — library-wide switches
router.get("/", (_req, res) => res.json(getSettings()));

// PUT /api/settings — patch one or more switches
router.put("/", (req, res) => {
  const patch = {};
  if (typeof req.body?.autoSubtitleClips === "boolean") {
    patch.autoSubtitleClips = req.body.autoSubtitleClips;
  }
  if (req.body?.subtitleLanguage === null || typeof req.body?.subtitleLanguage === "string") {
    patch.subtitleLanguage = req.body.subtitleLanguage || null;
  }
  for (const key of ["autoReels", "reelsPaused"]) {
    if (typeof req.body?.[key] === "boolean") patch[key] = req.body[key];
  }
  // { account: true | false | null } -- null drops the override (back to "on
  // when it has a description").
  if (req.body?.autoReelsAccounts && typeof req.body.autoReelsAccounts === "object") {
    const next = { ...getSettings().autoReelsAccounts };
    for (const [account, v] of Object.entries(req.body.autoReelsAccounts)) {
      if (!/^[a-z0-9_]+$/.test(account)) continue;
      if (v === null) delete next[account];
      else if (typeof v === "boolean") next[account] = v;
    }
    patch.autoReelsAccounts = next;
  }
  if (req.body?.reelsAccount === null || (typeof req.body?.reelsAccount === "string" && /^[a-z0-9_]*$/.test(req.body.reelsAccount))) {
    patch.reelsAccount = req.body.reelsAccount || null;
  }
  if (Number.isFinite(req.body?.reelCount)) patch.reelCount = reelCount(req.body.reelCount);
  if (Number.isFinite(req.body?.reelSeconds)) patch.reelSeconds = reelSeconds(req.body.reelSeconds);
  if (req.body?.reelLength === "precise" || REEL_LENGTHS[req.body?.reelLength]) patch.reelLength = req.body.reelLength;
  if (Object.keys(patch).length === 0) return res.status(400).json({ error: "nothing to change" });
  log.info({ patch }, `settings changed: ${Object.keys(patch).join(", ")}`);
  res.json(saveSettings(patch));
});

export default router;
