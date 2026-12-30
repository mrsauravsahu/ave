import { existsSync, readdirSync, statSync } from "fs";
import path from "path";
import os from "os";

import { VIDEO_RE } from "./clip-edits.js";
import { deletedLookup } from "./device-deleted.js";

// The phone's own gallery, read directly, for the case where ave runs in
// userland *on* the phone (Termux) and the PWA talks to it over loopback.
//
// This server is a file source and nothing else. It lists the camera folder and
// streams a file; it does not import, transcribe, ingest or render. The phone is
// the worst machine in the system — whisper and melt stay on the Mac — so the
// PWA reads the bytes from here and uploads them to the real ave server, which
// is the same path an upload has always taken. That is also why nothing here
// writes: no media root on the phone, no pool, no deletion from the camera roll.

const HOME = os.homedir();

// Only the camera's own folder. The gallery at large holds screen recordings,
// WhatsApp videos and every other app's output, and none of that is footage ave
// is for — so the allow-list is a folder, not a name filter.
const DEFAULT_ROOTS = [
  path.join(HOME, "storage", "dcim", "DJI"),
  path.join(HOME, "storage", "shared", "DCIM", "DJI"),
  "/storage/emulated/0/DCIM/DJI",
  "/sdcard/DCIM/DJI",
];

// How deep to walk under a root. DJI_0001.MP4 sits directly in it; two levels
// leaves room for the camera app's own subfolder without walking the card.
const MAX_DEPTH = 2;

/**
 * Every dir that was *asked* for, existing or not. Separate from galleryRoots so
 * startup can say what it tried: a gallery that silently resolves to nothing
 * looks exactly like a server that does not support galleries at all, and the
 * usual cause is a typo or an escaped space in one path.
 */
export function galleryCandidates() {
  const configured = process.env.AVE_DEVICE_GALLERY;
  const candidates = configured
    ? configured.split(",").map((p) => p.trim()).filter(Boolean)
    : DEFAULT_ROOTS;
  return candidates.map((p) => path.resolve(p));
}

/**
 * The gallery dirs to read: `AVE_DEVICE_GALLERY` as a comma-separated list, or
 * the Android DJI folders. Only dirs that exist are returned, so the list can
 * name every plausible location without the caller checking.
 */
export function galleryRoots() {
  return galleryCandidates()
    .filter((p) => {
      try {
        return statSync(p).isDirectory();
      } catch {
        return false;
      }
    });
}

/**
 * True when this server can read a device gallery at all — which is what makes
 * it the on-device server rather than the Mac or the Pi. It is a fact about the
 * host, not about the request; `isLoopback` decides who may use it.
 */
export function galleryAvailable() {
  return galleryRoots().length > 0;
}

/**
 * True when the request came from the same device. `req.ip`/`remoteAddress` is
 * the loopback address for a browser on the phone talking to `localhost:3000`,
 * and anything else for a client on the LAN.
 */
export function isLoopback(req) {
  const addr = (req.ip ?? req.socket?.remoteAddress ?? "").replace(/^::ffff:/, "");
  return addr === "127.0.0.1" || addr === "::1" || addr === "";
}

/** A gallery file's id: its absolute path, base64url, so no index has to be kept. */
export function encodeId(absPath) {
  return Buffer.from(absPath, "utf-8").toString("base64url");
}

/**
 * The absolute path an id names, or null. Decoding is not trust: the path must
 * sit inside a configured root, which is what stops `../../..` from turning an
 * id into a read of anything on the phone.
 */
export function resolveDeviceClip(id) {
  let decoded;
  try {
    decoded = Buffer.from(String(id), "base64url").toString("utf-8");
  } catch {
    return null;
  }
  if (!decoded) return null;
  const abs = path.resolve(decoded);
  const inRoot = galleryRoots().some((root) => abs === root || abs.startsWith(root + path.sep));
  if (!inRoot) return null;
  if (!VIDEO_RE.test(abs) || !existsSync(abs)) return null;
  return abs;
}

function walk(dir, depth, out) {
  if (depth > MAX_DEPTH) return;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(abs, depth + 1, out);
      continue;
    }
    // `.LRF`/`.LRV` proxies sit beside the masters and are not clips.
    if (!VIDEO_RE.test(entry.name)) continue;
    let st;
    try {
      st = statSync(abs);
    } catch {
      continue;
    }
    out.push({
      id: encodeId(abs),
      name: entry.name,
      // Which gallery folder it came from, so a tile can say where it is without
      // leaking the absolute path of everything on the device.
      folder: path.basename(dir),
      size: st.size,
      modifiedAt: st.mtime.toISOString(),
    });
  }
}

/**
 * Every video in the gallery folders, newest first. Soft-deleted clips are left
 * out, or with `{ deleted: true }` they are the only ones returned.
 */
export function listDeviceClips({ deleted = false } = {}) {
  const out = [];
  for (const root of galleryRoots()) walk(root, 1, out);
  // The same file can be reachable through two roots (a symlink and its target).
  const byId = new Map();
  for (const clip of out) if (!byId.has(clip.id)) byId.set(clip.id, clip);
  const isDeleted = deletedLookup();
  return [...byId.values()]
    .filter((c) => isDeleted(Buffer.from(c.id, "base64url").toString("utf-8"), c.size) === deleted)
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}
