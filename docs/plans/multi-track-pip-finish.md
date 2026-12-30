# Finish multi-track / PiP implementation

## Context

The AVE editor already supports `track`, `assembledInTime`, and `assembledOutTime` in the data model and UI. The renderer in `server/routes/editor.js` already builds a multi-track MLT with a black background, main track, overlay tracks, and composite transitions. The remaining gaps were in the multi-track section of the old `todo.md` (retired into `docs/backlog.md` on 2026-11-14).

## Work items

### 1. Renderer fixes (`server/routes/editor.js`)

- Overlay producers should render at 16:9 so the fixed 16:9 PiP box matches the UI preview. A clip's explicit `crop` filter still overrides this.
- `tractorOut` must be the maximum of the main-track end and every overlay's `assembledOutTime`, so overlays that run past the last main clip are not truncated.
- Subtitle remapping must only consider main-track clips; overlay clips currently receive `undefined` offsets and corrupt subtitle timestamps.
- Mute filters must silence clips on *any* track, computing overlay frame ranges from `assembledInTime`/`assembledOutTime`.

### 2. Testable overlay helpers

- Extract `overlayGeometry(trackIndex)` and a new `buildOverlayPlaylist(...)` so they can be unit-tested.
- Add tests for geometry corner cycling and playlist blank/entry generation.

### 3. Harden the agent/model path (`services/genai-editor/planner.js`)

- Extend `PLANNER_SYSTEM` rules so the planner emits an explicit multi-source-alignment subtask when the request describes simultaneous sources (picture-in-picture, talking-head + screencast, camera + screen, layer, etc.).
- The subtask description will instruct the agent to place the primary source on track 0 and the secondary source on track 1 with `assembledInTime`/`assembledOutTime`.

### 4. Update `docs/backlog.md`

- Mark the renderer gaps as completed.
- Note the new tests and planner rule.
- Keep the end-to-end melt verification as a remaining manual step if it cannot be exercised automatically in this environment.

## Files to touch

- `server/routes/editor.js`
- `server/routes/editor.test.js`
- `services/genai-editor/planner.js`
- `automated-video-editing/docs/backlog.md`

Related: [[README]], [[backlog]]
