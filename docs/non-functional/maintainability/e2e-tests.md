# End-to-end tests

These tests exercise the AVE UI and API together with real (short) video files.
They live in `.tests/` and are run with Playwright.

## Run the tests

```bash
npm test              # headless run
npm run test:ui       # interactive Playwright UI mode
npm run test:debug    # step-through debugging
```

`playwright.config.mjs` starts two processes for you:

- AVE server on `http://localhost:3000`
- Vite dev server on `http://localhost:5173`

If you already have them running locally, the tests reuse them instead of starting new ones.

## What is covered

`.tests/editor-preview.spec.mjs` covers the video preview path:

1. Upload a 2-second solid-red MP4 and play it on `/project/<name>/preview`.
2. Upload several solid-colour clips and verify the preview page loads the first one.
3. Open `/project/<name>/editor` and verify the source video preview is visible.

`.tests/multi-track.spec.mjs` covers multi-track editing:

1. Save an editor state with a main-track clip and an overlay-track clip, then verify both layers render in the editor preview and the overlay respects its saved layout.
2. Use the inspector to add a video layer and move a main-track clip to an overlay track, then verify the overlay layer appears.

`.tests/edit-json.spec.mjs` covers loading saved edit snapshots (the `edit-*.json` files in `ave.json`):

1. Save an edit with an overlay track, load it via `?edit_id=...`, and verify the overlay renders with the correct layout.
2. Save an edit where the overlay covers the top half of the frame, load it, and verify the overlay track is shown above the main track in the timeline and renders on top in the preview.

`.tests/source-rename.spec.mjs` covers renaming source files:

1. Upload a source video, click Rename on the project page, type a new stem, and verify the file list and project status reflect the new name.

## Test hooks in the UI

A couple of small `data-*` attributes were added to the editor page so tests can target stable elements:

- `data-clip-id` on each timeline clip tile (`.tests/multi-track.spec.mjs`)
- `data-testid="timeline-scroll"` on the timeline scroll container
- `data-track="<index>"` on each video track row in the timeline (`.tests/edit-json.spec.mjs`)
- `data-testid="source-name"` on each source filename in the project page list
- `data-testid="rename-input"` on the inline rename field for a source file (`.tests/source-rename.spec.mjs`)

## Test fixtures

### Solid-colour videos (`.tests/fixtures/videos.mjs`)

Tests generate short H.264/AAC MP4s with ffmpeg from a `color` lavfi source. Available colours:

- `red`
- `green`
- `yellow`
- `blue`

Example:

```js
import { generateSolidColorVideo } from './fixtures/videos.mjs';

const path = await generateSolidColorVideo('red', 2); // 2-second red MP4
```

Generated files are cached under `.tests/.cache/videos/` so repeated runs do not regenerate them.

### Test projects (`.tests/fixtures/projects.mjs`)

Every test project is created under the `test` account listed in `.ave.json`. Names look like:

```
2026-10-27-test-<label>-<random>
```

Use `createTestProject(request, label)` to create one and `cleanupTestProject(name)` to delete it.
Projects are removed automatically in `test.afterAll`, and `.tests/global-setup.mjs` removes any orphaned `test` projects left by interrupted runs.

To keep test projects after a run for manual inspection, set `RETAIN_TEST_PROJECTS=1`:

```bash
RETAIN_TEST_PROJECTS=1 npm test
```

Projects are named `yyyy-mm-dd-test-<label>-<random>` and live under `projects/`.

## Adding new tests

1. Add a new `*.spec.mjs` file under `.tests/`.
2. Use the fixtures to create a project and generate videos.
3. Use Playwright's `request` fixture for API calls and `page` for UI assertions.
4. Clean up the project in `test.afterAll`.

Keep tests in the `test` account so they are easy to identify and sweep.

## Keeping tests stable

- Keep tests serial around shared fixtures or use one project per test.
- Prefer API uploads (`request.post`) over UI file pickers; they are faster and less brittle.
- Use `expect.poll` for anything that depends on video metadata loading.
- Do not hard-code project names; always use the helpers so cleanup works.

## CI notes

- Set `CI=1` to disable `reuseExistingServer` and ensure Playwright starts fresh servers.
- The config uses one worker and serial mode for the preview suite to avoid file-system races on the test project.
- Tests depend on `ffmpeg`, `node` and `npm`.

## Troubleshooting

- **Port already in use**: kill any existing `node index.js` or `npm run dev` processes, or let Playwright reuse them.
- **Project cleanup failures**: `.tests/global-setup.mjs` removes orphaned `test` projects on the next run.
- **Video does not play in headless Chromium**: the tests use real Chromium with video decoding; if running in a container, ensure ffmpeg/libav libraries are available.

Related: [[dev-notes]], [[api]]
