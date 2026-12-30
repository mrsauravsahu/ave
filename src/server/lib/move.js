import { copyFileSync, cpSync, mkdirSync, renameSync, rmSync, unlinkSync } from "fs";
import path from "path";

// rename(2) cannot cross filesystems — it fails with EXDEV — and ave moves files
// across them routinely: the repo-local library and the multer upload dir sit on
// one mount, AVE_MEDIA and AVE_PROJECTS_DIR on another. On the phone that is the
// normal case, not an edge one: the checkout is in the app's home while the media
// root is on shared storage, so every upload crossed a boundary and failed.
//
// Only EXDEV falls back. Any other error is a real one (no permission, no such
// dir) and is left to the caller, which is what keeps a genuine failure loud.

/** Move a file, copying across a filesystem boundary if rename cannot. */
export function moveFile(src, dest) {
  mkdirSync(path.dirname(dest), { recursive: true });
  try {
    renameSync(src, dest);
  } catch (err) {
    if (err.code !== "EXDEV") throw err;
    copyFileSync(src, dest);
    unlinkSync(src);
  }
}

/** The same for a directory, which copyFileSync cannot do. */
export function moveDir(src, dest) {
  mkdirSync(path.dirname(dest), { recursive: true });
  try {
    renameSync(src, dest);
  } catch (err) {
    if (err.code !== "EXDEV") throw err;
    cpSync(src, dest, { recursive: true });
    rmSync(src, { recursive: true, force: true });
  }
}
