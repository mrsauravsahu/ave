import { test, expect } from '@playwright/test';
import { generateSolidColorVideo } from './fixtures/videos.mjs';
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs';
import { uploadVideo } from './fixtures/render.mjs';

// The timeline at frame level: the clock reads frames, the needle steps and
// lands on whole frames, and zoom goes in far enough to see single frames.

test.describe.configure({ mode: 'default' });

test.describe('timeline', () => {
  test.setTimeout(60000);
  let projectName;
  const src = {};

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'timeline');
    for (const color of ['red', 'blue']) {
      const file = await generateSolidColorVideo(color, 4);
      src[color] = (await uploadVideo(request, projectName, file, `${color}.mp4`)).filename;
    }
  });

  test.afterAll(() => cleanupTestProject(projectName));

  async function open(page, request) {
    const res = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [
          { id: 'c-red', source: src.red, inTime: 0, outTime: 2 },
          { id: 'c-blue', source: src.blue, inTime: 0, outTime: 2 },
        ],
        textOverlays: [], audioClips: [], showSubtitles: false,
      },
    });
    expect(res.ok()).toBeTruthy();
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`);
    await expect(page.locator('[data-clip-id="c-red"]')).toBeVisible();
    await page.waitForLoadState('networkidle');
  }

  const clock = (page) => page.getByRole('button', { name: /^\d\d:\d\d:\d\d$/ });

  test('arrow keys step the needle one frame at a time, and the clock reads frames', async ({ page, request }) => {
    await open(page, request);
    await expect(clock(page)).toHaveText('00:00:00');
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(clock(page)).toHaveText('00:00:03');
    await expect(page.getByTestId('timecode')).toContainText('f3');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(clock(page)).toHaveText('00:00:13');
    await page.keyboard.press('ArrowLeft');
    await expect(clock(page)).toHaveText('00:00:12');
    // The frame buttons under the preview do the same.
    await page.getByRole('button', { name: 'Next frame' }).click();
    await expect(clock(page)).toHaveText('00:00:13');
  });

  test('clicking a clip near its start parks the needle there, but a click on one already selected leaves it', async ({ page, request }) => {
    await open(page, request);
    const blue = page.locator('[data-clip-id="c-blue"]');
    const start = { position: { x: 6, y: 12 } };
    await blue.click(start);                              // selects it: the needle goes to its start
    await expect(clock(page)).toHaveText('00:02:00');
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    await page.keyboard.press('Shift+ArrowRight');        // move into the clip
    await expect(clock(page)).toHaveText('00:02:10');
    await page.getByRole('button', { name: 'Back to all tools' }).click(); // deselects it
    await blue.click(start);                              // selects it again, not yet focused: back to the edge
    await expect(clock(page)).toHaveText('00:02:00');
    await page.keyboard.press('ArrowRight');
    await expect(clock(page)).toHaveText('00:02:01');
    await blue.click(start);                              // already selected: the needle stays
    await expect(clock(page)).toHaveText('00:02:01');
    await expect(blue).toHaveCSS('outline-style', 'solid');
  });

  test('a selected clip shows a caret on each side that has more footage', async ({ page, request }) => {
    const res = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [
          { id: 'c-first', source: src.red, inTime: 1, outTime: 3 },
          { id: 'c-mid', source: src.blue, inTime: 1, outTime: 3 },
          { id: 'c-whole', source: src.red, inTime: 0, outTime: 4 },
          { id: 'c-still', source: src.blue, inTime: 0, outTime: 2, still: true },
        ],
        textOverlays: [], audioClips: [], showSubtitles: false,
      },
    });
    expect(res.ok()).toBeTruthy();
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`);
    await page.waitForLoadState('networkidle');
    const carets = async (id, left, right) => {
      const clip = page.locator(`[data-clip-id="${id}"]`);
      await clip.click();
      await expect(clip.locator('[data-trim]')).toHaveCount(2);
      await expect(clip.locator('[data-more="in"]')).toHaveCount(left);
      await expect(clip.locator('[data-more="out"]')).toHaveCount(right);
    };
    await carets('c-mid', 1, 1);
    await expect(page.locator('[data-more]')).toHaveCount(2);   // only the selected clip's
    await carets('c-first', 0, 1);                              // the main track starts at 0:00
    await carets('c-whole', 0, 0);
    await carets('c-still', 1, 1);                              // a photo has no length to run out of

    // Dragged out to the end of the source, the right caret goes while still dragging.
    await carets('c-mid', 1, 1);
    const mid = page.locator('[data-clip-id="c-mid"]');
    const box = await mid.locator('[data-trim="out"]').boundingBox();
    const width = (await mid.boundingBox()).width;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + width, box.y + box.height / 2, { steps: 5 });
    await expect(mid.locator('[data-more="out"]')).toHaveCount(0);
    await expect(mid.locator('[data-more="in"]')).toHaveCount(1);
    await page.mouse.up();
  });

  test('pinch (ctrl + scroll) zooms the timeline in to single frames', async ({ page, request }) => {
    await open(page, request);
    const strip = page.getByTestId('timeline-scroll');
    const box = await strip.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.down('Control');
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -400);
    await page.keyboard.up('Control');
    // Frame ticks: labels counting frames within the second, 1 or 2 apart.
    await expect.poll(async () => {
      const labels = await strip.locator('span.font-mono').allTextContents();
      const frames = labels.filter((l) => /^\d+f$/.test(l)).map((l) => parseInt(l, 10));
      return frames.length >= 2 ? frames[1] - frames[0] : 99;
    }).toBeLessThanOrEqual(2);
    // Zoomed all the way in, the button that zooms further is off.
    await expect(page.getByRole('button', { name: 'Zoom in timeline' })).toBeDisabled();
  });

  test('pressing the ruler puts the needle on the frame under the pointer', async ({ page, request }) => {
    await open(page, request);
    const ruler = page.getByTestId('ruler');
    const box = await ruler.boundingBox();
    // The ruler spans the whole 4s edit: 1.5s is 37.5% of the way along.
    await page.mouse.click(box.x + box.width * 0.375, box.y + box.height / 2);
    await expect(clock(page)).toHaveText('00:01:15');
    await expect(page.getByTestId('timecode')).toContainText('f45');
  });

  test('typing a frame or a timecode into the clock moves the needle there', async ({ page, request }) => {
    await open(page, request);
    await clock(page).click();
    const input = page.getByLabel('Go to time or frame');
    await input.fill('f45');
    await input.press('Enter');
    await expect(clock(page)).toHaveText('00:01:15');
    await clock(page).click();
    await page.getByLabel('Go to time or frame').fill('00:02:05');
    await page.getByLabel('Go to time or frame').press('Enter');
    await expect(page.getByTestId('timecode')).toContainText('f65');
    // Something that is not a time leaves the needle alone.
    await clock(page).click();
    await page.getByLabel('Go to time or frame').fill('soon');
    await page.getByLabel('Go to time or frame').press('Enter');
    await expect(clock(page)).toHaveText('00:02:05');
  });

  test('while playing, the clock shows the frame on screen, a whole frame at a time', async ({ page, request }) => {
    await open(page, request);
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    await page.keyboard.press(' ');
    const seen = await page.evaluate(() => new Promise((resolve) => {
      const out = [];
      const t0 = performance.now();
      const tick = () => {
        const v = document.querySelector('[aria-label="Main video layer"] video');
        const f = document.querySelector('[data-testid="timecode"]').textContent.match(/f(\d+)/);
        out.push([Number(f[1]), v.currentTime]);
        if (performance.now() - t0 < 1200) requestAnimationFrame(tick); else resolve(out);
      };
      requestAnimationFrame(tick);
    }));
    await page.keyboard.press(' ');
    const frames = seen.map(([f]) => f);
    expect(Math.max(...frames)).toBeGreaterThan(15);
    // Never ahead of the picture: the clock reads the frame the video is showing.
    for (const [f, t] of seen) expect(f).toBeLessThanOrEqual(Math.floor(t * 30 + 1e-6) + 1);
    // And it never steps backwards.
    expect(frames.every((f, i) => !i || f >= frames[i - 1])).toBe(true);
  });
  test('a layer clip pulled far left of 0:00 can be scrolled to, with negative ruler labels', async ({ page, request }) => {
    const res = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [
          { id: 'c-red', source: src.red, inTime: 0, outTime: 2 },
          { id: 'c-ov', source: src.blue, inTime: 0, outTime: 2, track: 1, assembledInTime: -30, assembledOutTime: -28.9 },
        ],
        textOverlays: [], audioClips: [], showSubtitles: false,
      },
    });
    expect(res.ok()).toBeTruthy();
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`);
    await expect(page.locator('[data-clip-id="c-ov"]')).toBeAttached();
    await page.waitForLoadState('networkidle');
    const scroll = page.getByTestId('timeline-scroll');
    // Scroll the strip fully left: the overhang is reachable and stays put.
    await scroll.evaluate((el) => { el.scrollLeft = 0; });
    await expect(page.locator('[data-clip-id="c-ov"]')).toBeInViewport();
    await page.waitForTimeout(500);
    expect(await scroll.evaluate((el) => el.scrollLeft)).toBeLessThan(2);
    // The needle follows the strip into the overhang.
    await expect(page.getByRole('button', { name: /^-\d\d:\d\d:\d\d$/ })).toBeVisible();
    const labels = await page.getByTestId('ruler').locator('span').allTextContents();
    expect(labels.some((l) => /^-\d+:\d\d$/.test(l))).toBeTruthy();
  });
  test('Space at 0:00 plays from the start of a layer clip hanging before it', async ({ page, request }) => {
    const res = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [
          { id: 'c-red', source: src.red, inTime: 0, outTime: 2 },
          { id: 'c-ov', source: src.blue, inTime: 0, outTime: 2, track: 1, assembledInTime: -2, assembledOutTime: 0 },
        ],
        textOverlays: [], audioClips: [], showSubtitles: false,
      },
    });
    expect(res.ok()).toBeTruthy();
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`);
    await expect(page.locator('[data-clip-id="c-ov"]')).toBeAttached();
    await page.waitForLoadState('networkidle');
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: /^-\d\d:\d\d:\d\d$/ })).toBeVisible();
    await page.keyboard.press('Space');
  });

});
