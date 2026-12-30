import { test, expect } from '@playwright/test';
import { readFile } from 'fs/promises';
import { generateSolidColorVideo } from './fixtures/videos.mjs';
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs';

// Trimming a clip on the timeline: an edge only reveals footage the clip has, so
// the box stops growing when the source runs out (while dragging, not after
// letting go), and the grabbers are straight bars.

test.describe.configure({ mode: 'serial' });

test.describe('trim handles', () => {
  test.setTimeout(60000);
  let projectName;
  let source;
  const url = () => `/api/projects/${encodeURIComponent(projectName)}/editor`;

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'trimhandles');
    const file = await generateSolidColorVideo('green', 4);
    const up = await request.post(`/api/projects/${encodeURIComponent(projectName)}/inputs`, {
      multipart: { video: { name: 'g.mp4', mimeType: 'video/mp4', buffer: await readFile(file) } },
    });
    source = (await up.json()).filename;
  });
  test.afterAll(() => cleanupTestProject(projectName));

  async function open(page, request, clip) {
    // A clip before it gives the dragged one room on its left, and the timeline length to grow into.
    const put = await request.put(url(), {
      data: {
        clips: [{ id: 'c2', source, inTime: 0, outTime: 4, track: 0 }, clip],
        textOverlays: [], audioClips: [], showSubtitles: false,
      },
    });
    expect(put.ok()).toBeTruthy();
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`);
    const box = page.locator('[data-clip-id="c1"]');
    await expect(box).toBeVisible();
    await box.click();
    await expect(box.locator('[data-trim="out"]')).toBeVisible();
    return box;
  }

  const saved = async (request) => (await (await request.get(url())).json()).clips.find((c) => c.id === 'c1');

  async function dragEdge(page, box, edge, dx) {
    const h = await box.locator(`[data-trim="${edge}"]`).boundingBox();
    const x = h.x + h.width / 2, y = h.y + h.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / 2, y, { steps: 5 });
    await page.mouse.move(x + dx, y, { steps: 5 });
  }

  test('the right edge stops where the footage ends, live, and the clip then plays all of it', async ({ page, request }) => {
    const box = await open(page, request, { id: 'c1', source, inTime: 0, outTime: 2, track: 0 });
    const before = (await box.boundingBox()).width;
    await dragEdge(page, box, 'out', 2000); // far beyond the end of a 4 s source
    const during = (await box.boundingBox()).width;
    expect(during / before).toBeGreaterThan(1.8); // grew
    expect(during / before).toBeLessThan(2.1); // 2 s -> 4 s, no more
    await page.mouse.up();
    await expect.poll(async () => (await saved(request))?.outTime, { timeout: 15000 }).toBeCloseTo(4, 1);
  });

  test('the left edge goes back no further than the start of the footage', async ({ page, request }) => {
    const box = await open(page, request, { id: 'c1', source, inTime: 1, outTime: 3, track: 0 });
    const before = (await box.boundingBox()).width;
    await dragEdge(page, box, 'in', -2000);
    const during = (await box.boundingBox()).width;
    expect(during / before).toBeGreaterThan(1.3);
    expect(during / before).toBeLessThan(1.6); // 2 s -> 3 s (1 s of footage was before it)
    await page.mouse.up();
    await expect.poll(async () => (await saved(request))?.inTime, { timeout: 15000 }).toBeCloseTo(0, 1);
  });

  test('the grabbers are straight bars, not rounded tabs', async ({ page, request }) => {
    const box = await open(page, request, { id: 'c1', source, inTime: 0, outTime: 2, track: 0 });
    for (const edge of ['in', 'out']) {
      const r = await box.locator(`[data-trim="${edge}"]`).evaluate((el) => getComputedStyle(el).borderRadius);
      expect(r).toBe('0px');
    }
  });
});
