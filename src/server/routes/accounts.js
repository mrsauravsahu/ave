import { Router } from "express";
import {
  ACCOUNT_RE,
  DESCRIPTION_MAX,
  knownAccounts,
  listAccounts,
  rememberAccount,
  setAccountDescription,
  setAccountStyle,
} from "../lib/accounts.js";
import { logger } from "../lib/log.js";
import { normaliseReelStyle } from "../lib/reels.js";

const log = logger("accounts");

// The store lives in lib/accounts.js so the genai service can read descriptions
// too; these two stay exported here for the routes that already import them.
export { knownAccounts, rememberAccount };

const router = Router();

// GET /api/accounts — accounts available for new projects, with what each posts.
// Served from .ave.json; falls back to scanning project dirs and caches that.
// ?refresh=1 forces the rescan, for when projects were added outside the app.
router.get("/", (req, res) => {
  const refresh = req.query.refresh === "1" || req.query.refresh === "true";
  res.json({ accounts: listAccounts({ refresh }) });
});

// POST /api/accounts — remember a new account so it appears in the dropdown
// before any project uses it. { account, description? }
router.post("/", (req, res) => {
  const account = String(req.body?.account ?? "").trim().toLowerCase();
  if (!ACCOUNT_RE.test(account)) {
    return res.status(400).json({ error: "account may only contain letters, numbers, underscores" });
  }
  rememberAccount(account);
  if (typeof req.body?.description === "string") setAccountDescription(account, req.body.description);
  res.status(201).json({ accounts: listAccounts() });
});

// PATCH /api/accounts/:account — { description?, style? }. The description is
// what this account posts (the planners read it); the style is how its ready
// reels' title and subtitles look by default (fonts, sizes, shadows).
router.patch("/:account", (req, res) => {
  const account = String(req.params.account ?? "").toLowerCase();
  if (!ACCOUNT_RE.test(account)) return res.status(400).json({ error: "Invalid account" });
  const hasDescription = typeof req.body?.description === "string";
  const hasStyle = req.body?.style && typeof req.body.style === "object";
  if (!hasDescription && !hasStyle) return res.status(400).json({ error: "description or style is required" });
  if (hasDescription && req.body.description.length > DESCRIPTION_MAX) {
    return res.status(400).json({ error: `description is at most ${DESCRIPTION_MAX} characters` });
  }
  let entry;
  if (hasDescription) {
    entry = setAccountDescription(account, req.body.description);
    log.info({ account, chars: entry.description.length }, `@${account}: description ${entry.description ? "set" : "cleared"}`);
  }
  if (hasStyle) {
    entry = setAccountStyle(account, normaliseReelStyle(req.body.style));
    log.info({ account, style: entry.style }, `@${account}: reel style set`);
  }
  res.json(entry);
});

export default router;
