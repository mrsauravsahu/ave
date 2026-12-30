import { mkdirSync, readFileSync, renameSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

// Soft delete for the phone's gallery. "Remove from phone" does not touch the
// file: it writes the clip's path and size here, and the listing skips it. A
// real unlink bypasses Android's trash, so it cannot be undone; this can, by
// restoring the entry (or editing the JSON by hand). The file stays in DCIM, so
// the gallery app still shows it until the user trashes it there.
//
// Shape: { "<absolute path>": { size, deletedAt } }. Keyed by path and size, so
// a different file written under a reused name is not hidden by an old entry.

function ledgerPath() {
  return process.env.AVE_DEVICE_DELETED_FILE || path.join(os.homedir(), ".ave", "device-deleted.json");
}

function load() {
  try {
    const data = JSON.parse(readFileSync(ledgerPath(), "utf-8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

function save(data) {
  const file = ledgerPath();
  mkdirSync(path.dirname(file), { recursive: true });
  // Write then rename, so a crash mid-write cannot leave half a JSON file that
  // would read as "nothing is deleted" and bring every hidden clip back.
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, file);
}

/** True when this file (same path, same size) was soft-deleted. */
export function isSoftDeleted(abs, size, data = load()) {
  return data[abs]?.size === size;
}

export function markDeleted(abs, size) {
  const data = load();
  data[abs] = { size, deletedAt: new Date().toISOString() };
  save(data);
}

export function restoreDeleted(abs) {
  const data = load();
  if (!(abs in data)) return false;
  delete data[abs];
  save(data);
  return true;
}

/** Load once, then ask about many files. */
export function deletedLookup() {
  const data = load();
  return (abs, size) => isSoftDeleted(abs, size, data);
}
