import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
// AVE_SETTINGS_FILE points it elsewhere, so a test server never flips the
// owner's switches.
const SETTINGS_FILE = process.env.AVE_SETTINGS_FILE ? path.resolve(process.env.AVE_SETTINGS_FILE) : path.join(REPO_ROOT, "library", "settings.json");

// Library-wide switches. Small enough to be one file read per request; the
// alternative is a cache that goes stale whenever the file is edited by hand,
// which is worse for something a human is expected to be able to open.
const DEFAULTS = {
  // Try to transcribe every clip that lands in the pool. On by default: a clip
  // with no subtitles is a clip you cannot search or cut by what was said, and
  // the cost is one whisper pass that runs behind the upload.
  autoSubtitleClips: true,
  // Passed to the whisper script. Null lets it detect.
  subtitleLanguage: null,
  // Ready reels after ingest (lib/reel-jobs.js). The global switch; each account
  // can override it, and an account with no override makes reels only when it
  // has a description, since the description is what the picks follow.
  autoReels: true,
  autoReelsAccounts: {},
  // The background reel queue waits while this is on, across restarts.
  reelsPaused: false,
  // The account freshly ingested footage belongs to, when the clip does not
  // say. Null: the only account with a description, if there is exactly one.
  reelsAccount: null,
  reelCount: 2,
  // "short" (15-30 s) | "medium" (30-60 s) | "precise" (exactly reelSeconds).
  reelLength: "short",
  reelSeconds: 30,
};

/**
 * An env override for one switch, for the phone: ave there is a file source, and
 * whisper belongs on the machine that can afford it. Without this, every clip
 * copied off the gallery queues a transcription that the phone either cannot run
 * or should not. Set AVE_AUTO_SUBTITLES=0 to refuse the job at the source.
 */
function autoSubtitlesOverride() {
  const v = process.env.AVE_AUTO_SUBTITLES;
  if (v == null || v === "") return null;
  return !/^(0|false|no|off)$/i.test(v);
}

export function getSettings() {
  try {
    const stored = existsSync(SETTINGS_FILE)
      ? JSON.parse(readFileSync(SETTINGS_FILE, "utf-8"))
      : {};
    const settings = { ...DEFAULTS, ...stored };
    const override = autoSubtitlesOverride();
    if (override !== null) settings.autoSubtitleClips = override;
    return settings;
  } catch {
    // A corrupt file must not take the server down with it — the defaults are
    // the same ones a fresh install runs on.
    return { ...DEFAULTS };
  }
}

export function saveSettings(patch) {
  const next = { ...getSettings(), ...patch };
  const dir = path.dirname(SETTINGS_FILE);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2));
  return next;
}

export { DEFAULTS as SETTINGS_DEFAULTS };
