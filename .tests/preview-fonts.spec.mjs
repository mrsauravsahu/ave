import { test, expect } from '@playwright/test';
import { generateSolidColorVideo } from './fixtures/videos.mjs';
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs';
import { uploadVideo } from './fixtures/render.mjs';
import { localFamilies } from '../src/server/lib/fonts.js';

// The editor preview draws text in the chosen font, from the server's file, even
// when the font is not installed: fonts in fonts/ never are.

test.describe('preview fonts', () => {
  test.setTimeout(90000);
  let projectName;
  let video;

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'fonts');
    video = (await uploadVideo(request, projectName, await generateSolidColorVideo('red', 2), 'red.mp4')).filename;
  });

  test.afterAll(() => cleanupTestProject(projectName));

  const facesLoaded = (page, family) => page.evaluate(async (fam) => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter((f) => f.family.replace(/"/g, '') === fam && f.status === 'loaded')
      .map((f) => f.weight);
  }, family);

  test('text and subtitles use their chosen font, at the weight the render draws', async ({ page, request }) => {
    const [family] = localFamilies();
    test.skip(!family, 'no font in fonts/');
    const res = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [{ id: 'm', source: video, inTime: 0, outTime: 2 }],
        textOverlays: [{ id: 't', text: 'HELLO', font: family, inTime: 0, outTime: 2 }],
        shapes: [], audioClips: [], showSubtitles: true,
      },
    });
    expect(res.ok()).toBeTruthy();
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`);
    const text = page.locator('[data-overlay-text="t"]');
    await expect(text).toHaveText('HELLO');
    await expect.poll(() => facesLoaded(page, family), { timeout: 20000 }).toEqual(['400']);
    const style = await text.evaluate((el) => {
      const s = getComputedStyle(el);
      return { family: s.fontFamily, weight: s.fontWeight };
    });
    expect(style.family).toContain(family);
    expect(style.weight).toBe('400');
  });

  test('the font list starts with the fonts in fonts/', async ({ request }) => {
    const local = localFamilies();
    test.skip(!local.length, 'no font in fonts/');
    const fonts = await (await request.get('/api/fonts')).json();
    expect(new Set(fonts).size).toBe(fonts.length);
    expect(new Set(fonts.slice(0, new Set(local).size))).toEqual(new Set(local));
  });

  test('a font file is only reachable by family and position', async ({ request }) => {
    expect((await request.get(`/api/fonts/${encodeURIComponent('No Such Font')}/faces`)).ok()).toBeTruthy();
    expect((await request.get(`/api/fonts/${encodeURIComponent('No Such Font')}/faces/0`)).status()).toBe(404);
    expect((await request.get(`/api/fonts/${encodeURIComponent('../../package.json')}/faces/0`)).status()).toBe(404);
    const [family] = localFamilies();
    if (!family) return;
    expect((await request.get(`/api/fonts/${encodeURIComponent(family)}/faces/999`)).status()).toBe(404);
    const file = await request.get(`/api/fonts/${encodeURIComponent(family)}/faces/0`);
    expect(file.ok()).toBeTruthy();
    expect((await file.body()).length).toBeGreaterThan(1000);
  });
});
