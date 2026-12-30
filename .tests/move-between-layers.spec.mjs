import { test, expect } from '@playwright/test';
import { generateSolidColorVideo } from './fixtures/videos.mjs';
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs';
import { uploadVideo } from './fixtures/render.mjs';

// A video moves between layers from the clip bar or by dragging it to another
// row, at the same moment on the timeline. Nothing else moves, and layers holding
// a reference are off limits.

test.describe.configure({ mode: 'default' });

test.describe('moving videos between layers', () => {
  test.setTimeout(60000);
  let projectName;
  const src = {};
  const api = () => `/api/projects/${encodeURIComponent(projectName)}`;
  const main = (id, source, extra = {}) => ({ id, source: src[source], inTime: 0, outTime: 2, ...extra });
  const layer = (id, source, track, from, extra = {}) => ({
    id, source: src[source], inTime: 0, outTime: 1, track, assembledInTime: from, assembledOutTime: from + 1,
    layout: { x: 50, y: 0, width: 50, height: 50 }, ...extra,
  });
  const reference = (track, from, to) => ({
    id: 'ref', source: '', inTime: 0, outTime: to - from, track, assembledInTime: from, assembledOutTime: to,
    reference: { track: 0 }, layout: { x: 70, y: 5, width: 25, height: 25 }, muted: true,
  });

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'layers-move');
    for (const color of ['red', 'blue', 'green']) {
      src[color] = (await uploadVideo(request, projectName, await generateSolidColorVideo(color, 4), `${color}.mp4`)).filename;
    }
  });
  test.afterAll(() => cleanupTestProject(projectName));

  async function open(page, request, clips) {
    expect((await request.put(`${api()}/editor`, { data: { clips, textOverlays: [], audioClips: [], showSubtitles: false } })).ok()).toBeTruthy();
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`);
    await expect(tile(page, clips[0].id)).toBeVisible();
    await page.waitForLoadState('networkidle');
  }
  const tile = (page, id) => page.locator(`[data-sel-key="clip:${id}"]`);
  const row = (page, track) => page.locator(`[data-track="${track}"]`);
  const layerSelect = (page) => page.locator('select[title="Video layer"]');
  const clipsNow = async (request) => (await (await request.get(`${api()}/editor`)).json()).clips;
  const clipNow = async (request, id) => (await clipsNow(request)).find((c) => c.id === id);

  async function dragToRow(page, id, track, { dx = 0 } = {}) {
    const from = await tile(page, id).boundingBox();
    const to = await row(page, track).boundingBox();
    const x = from.x + from.width / 2;
    await page.mouse.move(x, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(x + dx, to.y + to.height / 2, { steps: 8 });
    return () => page.mouse.up();
  }

  test('moving a clip off V1 leaves the rest of V1 where it was', async ({ page, request }) => {
    await open(page, request, [main('a', 'red'), main('b', 'blue'), main('c', 'green')]);
    await tile(page, 'a').click();
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: 'Video layer', exact: true }).click();
    await layerSelect(page).selectOption('1');

    await expect.poll(() => clipNow(request, 'a')).toMatchObject({ track: 1, assembledInTime: 0, assembledOutTime: 2 });
    // b still starts at 2s, and c at 4s.
    expect((await clipNow(request, 'b')).gapBefore).toBe(2);
    expect((await clipNow(request, 'c')).gapBefore ?? 0).toBe(0);
  });

  test('moving a clip off the middle of V1 keeps what follows in place', async ({ page, request }) => {
    await open(page, request, [main('a', 'red'), main('b', 'blue'), main('c', 'green'), layer('l', 'green', 1, 8)]);
    await tile(page, 'b').click();
    await layerSelect(page).selectOption('1');
    await expect.poll(() => clipNow(request, 'b')).toMatchObject({ track: 1, assembledInTime: 2, assembledOutTime: 4 });
    expect((await clipNow(request, 'c')).gapBefore).toBe(2);
    expect((await clipNow(request, 'a')).gapBefore ?? 0).toBe(0);
  });

  test('a layer clip joins V1 at its own moment, in the right order', async ({ page, request }) => {
    await open(page, request, [
      main('a', 'red'),
      main('c', 'green', { gapBefore: 3 }),
      layer('l', 'blue', 1, 3),
    ]);
    await tile(page, 'l').click();
    await layerSelect(page).selectOption('0');
    await expect.poll(async () => (await clipNow(request, 'l')).track).toBe(0);

    const clips = await clipsNow(request);
    expect(clips.map((c) => c.id)).toEqual(['a', 'l', 'c']);
    const l = clips[1];
    expect(l.gapBefore).toBe(1); // a ends at 2, l starts at 3
    expect(l.assembledInTime).toBeUndefined();
    expect(l.layout).toBeUndefined();
    expect(clips[2].gapBefore).toBe(1); // l ends at 4, c stays at 5
  });

  test('a move onto V1 that would overlap is refused, and says why', async ({ page, request }) => {
    await open(page, request, [main('a', 'red'), layer('l', 'blue', 1, 1)]);
    await tile(page, 'l').click();
    await layerSelect(page).selectOption('0');
    await expect(page.getByRole('status').filter({ hasText: 'V1 already has a clip there' })).toBeVisible();
    await expect(layerSelect(page)).toHaveValue('1');
    expect((await clipNow(request, 'l')).track).toBe(1);
  });

  test('dragging a video to another row moves it there', async ({ page, request }) => {
    // Kept near the start, so the clips are in the window at this zoom.
    await open(page, request, [main('a', 'red', { outTime: 4 }), layer('l', 'blue', 1, 0.1), layer('m', 'green', 2, 1.1)]);

    const drop = await dragToRow(page, 'l', 2);
    await expect(row(page, 2)).toHaveClass(/ring-primary/);
    await drop();
    await expect(row(page, 2)).not.toHaveClass(/ring-/);
    await expect.poll(async () => (await clipNow(request, 'l')).track).toBe(2);
    expect((await clipNow(request, 'l')).assembledInTime).toBe(0.1);

    // And down again, into the layer that just emptied.
    const down = await dragToRow(page, 'm', 1);
    await expect(row(page, 1)).toHaveClass(/ring-primary/);
    await down();
    await expect.poll(async () => (await clipNow(request, 'm')).track).toBe(1);
  });

  test('dropped onto a clip, a video moves up to the next free layer', async ({ page, request }) => {
    await open(page, request, [main('a', 'red', { outTime: 4 }), layer('l', 'blue', 1, 1), layer('m', 'green', 2, 1)]);
    const drop = await dragToRow(page, 'l', 2);
    await drop();
    await expect.poll(async () => (await clipNow(request, 'l')).track).toBe(3);
    expect((await clipNow(request, 'm')).track).toBe(2);
  });

  test('dragging a video off V1 and back keeps V1 in place', async ({ page, request }) => {
    await open(page, request, [main('a', 'red'), main('b', 'blue'), layer('l', 'green', 1, 8)]);
    const off = await dragToRow(page, 'b', 1);
    await off();
    await expect.poll(async () => (await clipNow(request, 'b')).track).toBe(1);
    expect(await clipNow(request, 'b')).toMatchObject({ assembledInTime: 2, assembledOutTime: 4 });

    const back = await dragToRow(page, 'b', 0);
    await back();
    await expect.poll(async () => (await clipNow(request, 'b')).track).toBe(0);
    expect((await clipNow(request, 'b')).gapBefore ?? 0).toBe(0);
  });

  test('a layer holding a reference is not a place to put a video', async ({ page, request }) => {
    await open(page, request, [
      main('a', 'red', { outTime: 4 }),
      layer('l', 'blue', 1, 0.5),
      reference(2, 0, 4),
      layer('t', 'green', 3, 3),
      layer('x', 'green', 4, 0.5),
    ]);

    // Not offered in the clip bar.
    await tile(page, 'l').click();
    await expect(layerSelect(page).locator('option')).toHaveText(['V1', 'V2', 'V4', 'V5']);

    // Dragged there, the row warns and the video stays put.
    const drop = await dragToRow(page, 'l', 2);
    await expect(row(page, 2)).toHaveClass(/ring-destructive/);
    await drop();
    await expect(page.getByRole('status').filter({ hasText: 'V3 holds a reference' })).toBeVisible();
    expect((await clipNow(request, 'l')).track).toBe(1);

    // Dropped on V2's clip, it goes up to the next free layer, past the reference's.
    const onto = await dragToRow(page, 'x', 1);
    await onto();
    await expect.poll(async () => (await clipNow(request, 'x')).track).toBe(3);
  });

  test.describe('split acts on the selected clip', () => {
    const split = (page) => page.getByRole('button', { name: /^Split/ }).first();
    async function seek(page, seconds, total = 4) {
      const ruler = page.locator('[data-testid="ruler"]');
      const width = (await ruler.boundingBox()).width;
      await ruler.click({ position: { x: (width * seconds) / total, y: 5 } });
    }

    test('a clip on a higher layer is cut, and V1 is not', async ({ page, request }) => {
      await open(page, request, [
        main('a', 'red', { outTime: 4 }),
        layer('l', 'blue', 4, 0.5, { inTime: 1, outTime: 2.5, assembledOutTime: 2 }),
      ]);
      await tile(page, 'l').click();
      await seek(page, 1);
      await expect(split(page)).toBeEnabled();
      await split(page).click();

      await expect.poll(async () => (await clipsNow(request)).filter((c) => c.track === 4).length).toBe(2);
      const clips = await clipsNow(request);
      // V1 is untouched.
      expect(clips.filter((c) => !c.track)).toHaveLength(1);
      expect(clips.find((c) => !c.track)).toMatchObject({ id: 'a', inTime: 0, outTime: 4 });
      // Together the halves are the same picture at the same moments.
      const [first, second] = clips.filter((c) => c.track === 4);
      expect(first).toMatchObject({ inTime: 1, assembledInTime: 0.5 });
      expect(first.assembledOutTime).toBeCloseTo(1, 1);
      expect(first.outTime).toBeCloseTo(1.5, 1);
      expect(second.inTime).toBe(first.outTime);
      expect(second.assembledInTime).toBe(first.assembledOutTime);
      expect(second).toMatchObject({ outTime: 2.5, assembledOutTime: 2, layout: first.layout });
    });

    test('with the needle off the selected clip there is nothing to cut', async ({ page, request }) => {
      await open(page, request, [main('a', 'red', { outTime: 4 }), layer('l', 'blue', 4, 0.5)]);
      await tile(page, 'l').click();
      await seek(page, 3);
      await expect(split(page)).toBeDisabled();
      await expect(split(page)).toHaveAttribute('title', /outside/);
    });

    test('a selected V1 clip is cut only under the needle, not its neighbour', async ({ page, request }) => {
      await open(page, request, [main('a', 'red'), main('b', 'blue')]);
      await tile(page, 'a').click();
      await seek(page, 3);
      await expect(split(page)).toBeDisabled();
      await seek(page, 1);
      await split(page).click();
      await expect.poll(async () => (await clipsNow(request)).length).toBe(3);
      expect((await clipsNow(request)).at(-1).id).toBe('b');
    });

    test('with nothing selected there is no Split, only Cut all layers', async ({ page, request }) => {
      await open(page, request, [main('a', 'red'), layer('l', 'blue', 1, 0.5)]);
      await seek(page, 0.7, 2);
      await expect(split(page)).toHaveCount(0);
      await page.getByRole('button', { name: 'Cut all layers at the needle' }).click();
      await expect.poll(async () => (await clipsNow(request)).filter((c) => !c.track).length).toBe(2);
      expect((await clipsNow(request)).filter((c) => c.track === 1)).toHaveLength(2);
    });
  });

  test('a reference block stays on its layer when dragged, and moves only to free layers', async ({ page, request }) => {
    await open(page, request, [main('a', 'red', { outTime: 4 }), layer('l', 'blue', 1, 1), reference(2, 0, 4)]);
    const drop = await dragToRow(page, 'ref', 1);
    await expect(row(page, 1)).not.toHaveClass(/ring-/);
    await drop();
    await page.waitForTimeout(300);
    expect((await clipNow(request, 'ref')).track).toBe(2);

    await tile(page, 'ref').click();
    // V1 and V2 hold videos, so V3 (its own) is what it can be on.
    await expect(layerSelect(page).locator('option')).toHaveText(['V3']);
  });
});
