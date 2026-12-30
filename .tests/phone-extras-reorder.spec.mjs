import { test, expect } from '@playwright/test';
import { generateSolidColorVideo } from './fixtures/videos.mjs';
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs';
import { uploadVideo } from './fixtures/render.mjs';

// Phone-first features: press-and-hold reordering of a project's sources, and the
// Memes & sounds sheet in the editor.

test.describe.configure({ mode: 'default' });

test.describe('phone: reorder and extras', () => {
  test.setTimeout(60000);
  test.use({ hasTouch: true, viewport: { width: 412, height: 915 } });
  let projectName;
  const src = {};

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'phone-extras');
    for (const color of ['red', 'blue']) {
      const file = await generateSolidColorVideo(color, 3);
      src[color] = (await uploadVideo(request, projectName, file, `${color}.mp4`)).filename;
    }
  });

  test.afterAll(() => cleanupTestProject(projectName));

  const sessions = new WeakMap();
  async function touch(page, type, x, y) {
    if (!sessions.has(page)) sessions.set(page, await page.context().newCDPSession(page));
    const cdp = sessions.get(page);
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
  }

  test('press and hold a source, drag it over another, and the order changes', async ({ page }) => {
    await page.goto(`/project/${encodeURIComponent(projectName)}`);
    const names = page.locator('[data-testid="source-name"]');
    await expect(names).toHaveCount(2);
    const before = await names.allTextContents();
    const rows = page.locator('[data-source-row]');
    const from = await rows.nth(0).locator('span.cursor-grab').boundingBox();
    const to = await rows.nth(1).boundingBox();
    const x = from.x + from.width / 2;
    const y = from.y + from.height / 2;

    await touch(page, 'touchStart', x, y);
    await page.waitForTimeout(600); // past the hold
    await expect(rows.nth(0)).toHaveClass(/shadow-lg/);
    await touch(page, 'touchMove', x, to.y + to.height / 2);
    await touch(page, 'touchMove', x, to.y + to.height / 2 + 2);
    await touch(page, 'touchEnd', x, y);

    await expect.poll(() => names.allTextContents()).toEqual([before[1], before[0]]);
  });

  test('moving before the hold is up scrolls instead of picking the row up', async ({ page }) => {
    await page.goto(`/project/${encodeURIComponent(projectName)}`);
    const rows = page.locator('[data-source-row]');
    await expect(rows).toHaveCount(2);
    const box = await rows.nth(0).locator('span.cursor-grab').boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await touch(page, 'touchStart', x, y);
    await touch(page, 'touchMove', x, y + 40);
    await page.waitForTimeout(600);
    await touch(page, 'touchEnd', x, y + 40);
    await expect(rows.nth(0)).not.toHaveClass(/shadow-lg/);
  });

  test('Memes & sounds adds an instant at the playhead and a clip on its own layer', async ({ page, request }) => {
    const list = await (await request.get('/api/library/extras')).json();
    const audio = list.files.find((f) => f.kind === 'audio');
    const video = list.files.find((f) => f.kind === 'video');
    test.skip(!audio || !video, 'the library has no extras to add');

    const res = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [{ id: 'c-red', source: src.red, inTime: 0, outTime: 3 }],
        textOverlays: [], audioClips: [], showSubtitles: false,
      },
    });
    expect(res.ok()).toBeTruthy();
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`);
    await expect(page.locator('[data-clip-id="c-red"]')).toBeVisible();

    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: /Memes & sounds/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Memes and sounds' });
    await expect(sheet).toBeVisible();

    // Preview first: the eye plays it in a pane over the sheet.
    await sheet.getByRole('button', { name: `Preview ${video.file}` }).click();
    const pane = page.getByRole('dialog', { name: `Preview ${video.file}` });
    await expect(pane.locator('video')).toBeVisible();
    await pane.getByRole('button', { name: 'Close preview' }).click();
    await expect(pane).toBeHidden();

    await sheet.getByRole('button', { name: `Add ${audio.file}` }).click();
    await expect(page.locator('[data-sel-key^="audio:"]').first()).toBeVisible();
    await sheet.getByRole('button', { name: `Add ${video.file}` }).click();
    await expect(page.locator('[data-track="1"]').first()).toBeVisible();

    // The picture is as big as its own shape allows inside the frame: it touches
    // both side edges, or both top and bottom, and is centred on the other axis.
    await expect
      .poll(async () => {
        const st = await (await request.get(`/api/projects/${encodeURIComponent(projectName)}/editor`)).json();
        return (st.clips ?? []).find((c) => c.source === video.file)?.layout ?? null;
      }, { timeout: 15000 })
      .toMatchObject({});
    const st = await (await request.get(`/api/projects/${encodeURIComponent(projectName)}/editor`)).json();
    const L = st.clips.find((c) => c.source === video.file).layout;
    const fills = L.width === 100 || L.height === 100;
    expect(fills).toBeTruthy();
    expect(Math.abs(L.x * 2 + L.width - 100)).toBeLessThan(0.1);
    expect(Math.abs(L.y * 2 + L.height - 100)).toBeLessThan(0.1);
  });
});
