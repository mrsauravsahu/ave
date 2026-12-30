import { Router } from "express";
import { existsSync } from "fs";
import { projectPath } from "../lib/pipeline.js";
import { readAve, updateAve } from "../lib/ave-project.js";
import { normalisePreset, nextPresetId, readPresets, listPresets, isBuiltinPreset } from "../lib/text-presets.js";

// Saved text looks for one project: family, size, weight, slant, underline and
// a shadow. A collection of named things, so it is a collection resource —
// create with POST, address one by id, and PUT replaces that one whole.
const router = Router({ mergeParams: true });

function project(req, res) {
  const { name } = req.params;
  if (!existsSync(projectPath(name))) {
    res.status(404).json({ error: "Project not found" });
    return null;
  }
  return name;
}

// GET /api/projects/:name/text-presets
router.get("/", (req, res) => {
  const name = project(req, res);
  if (!name) return;
  res.json({ textPresets: listPresets(readAve(name)) });
});

// POST /api/projects/:name/text-presets — save a new look.
router.post("/", (req, res) => {
  const name = project(req, res);
  if (!name) return;
  let created;
  updateAve(name, (ave) => {
    const presets = readPresets(ave);
    created = normalisePreset(req.body ?? {}, { id: nextPresetId(presets) });
    ave.settings.textPresets = [...presets, created];
    return ave;
  });
  res.status(201).json({ textPreset: created });
});

// PUT /api/projects/:name/text-presets/:id — replace one look.
router.put("/:id", (req, res) => {
  const name = project(req, res);
  if (!name) return;
  const { id } = req.params;
  if (isBuiltinPreset(id)) return res.status(403).json({ error: "Built-in text styles cannot be changed" });
  let updated = null;
  updateAve(name, (ave) => {
    const presets = readPresets(ave);
    if (!presets.some((p) => p.id === id)) return ave;
    updated = normalisePreset(req.body ?? {}, { id });
    ave.settings.textPresets = presets.map((p) => (p.id === id ? updated : p));
    return ave;
  });
  if (!updated) return res.status(404).json({ error: "Text preset not found" });
  res.json({ textPreset: updated });
});

// DELETE /api/projects/:name/text-presets/:id
router.delete("/:id", (req, res) => {
  const name = project(req, res);
  if (!name) return;
  const { id } = req.params;
  if (isBuiltinPreset(id)) return res.status(403).json({ error: "Built-in text styles cannot be changed" });
  let removed = false;
  updateAve(name, (ave) => {
    const presets = readPresets(ave);
    removed = presets.some((p) => p.id === id);
    ave.settings.textPresets = presets.filter((p) => p.id !== id);
    return ave;
  });
  if (!removed) return res.status(404).json({ error: "Text preset not found" });
  res.status(204).end();
});

export default router;
