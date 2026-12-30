import { Router } from "express";
import path from "path";
import { clipDirFor, listClipDirs } from "../lib/clip-edits.js";
import { CATEGORIES, readCategories } from "../lib/clip-categories.js";
import { categoryJobFor, categoryQueueStatus, enqueueCategorise, startBackfill } from "../lib/category-jobs.js";

// Content categories of library clips (lib/clip-categories.js). Two routers:
// one under a clip, mounted at /api/library/clips/:clip/category ahead of the
// clips router; one for the library as a whole, mounted at /api/library ahead
// of its /:sticky routes.

export const clipCategoryRouter = Router({ mergeParams: true });

// GET /api/library/clips/:clip/category — the clip's categories and its place in the queue
clipCategoryRouter.get("/", (req, res) => {
  const dir = clipDirFor(path.basename(req.params.clip));
  if (!dir) return res.status(404).json({ error: "Clip not found" });
  const id = path.basename(dir);
  res.json({ id, category: readCategories(dir), job: categoryJobFor(id) });
});

// POST /api/library/clips/:clip/category — categorise again ("Recategorise"); 202, runs in the background
clipCategoryRouter.post("/", (req, res) => {
  const queued = enqueueCategorise(path.basename(req.params.clip), { trigger: "manual" });
  if (!queued) return res.status(404).json({ error: "Clip not found" });
  res.status(202).json({ id: queued.id, category: readCategories(clipDirFor(queued.id)), job: categoryJobFor(queued.id) });
});

export const libraryCategoryRouter = Router();

// GET /api/library/categories — the category set, with how many clips have each
libraryCategoryRouter.get("/categories", (_req, res) => {
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  let none = 0;
  for (const dir of listClipDirs()) {
    const c = readCategories(dir);
    if (!c?.primary) {
      none++;
      continue;
    }
    counts[c.primary] = (counts[c.primary] ?? 0) + 1;
  }
  res.json({ categories: CATEGORIES, counts, uncategorised: none });
});

// GET /api/library/category-backfill — progress of the background categoriser
libraryCategoryRouter.get("/category-backfill", (_req, res) => {
  res.json(categoryQueueStatus());
});

// POST /api/library/category-backfill — queue every clip without categories; 202
libraryCategoryRouter.post("/category-backfill", (_req, res) => {
  const added = startBackfill();
  res.status(202).json({ added, ...categoryQueueStatus() });
});
