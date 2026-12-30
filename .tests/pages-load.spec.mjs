import { test, expect } from '@playwright/test';
import { generateSolidColorVideo } from './fixtures/videos.mjs';
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs';
import { uploadVideo } from './fixtures/render.mjs';

// Every page opens without throwing. A page that throws while it mounts shows
// nothing, or half of itself, or SvelteKit's error in its place; nothing else
// catches it.

test.describe('pages load', () => {
  let projectName;
  let video;

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'pages');
    video = (await uploadVideo(request, projectName, await generateSolidColorVideo('red', 1), 'red.mp4')).filename;
  });

  test.afterAll(() => cleanupTestProject(projectName));

  const routes = () => [
    '/',
    '/projects',
    '/create',
    '/ingest',
    '/chats',
    '/chats/nothing-here',
    '/settings',
    '/library/nothing-here',
    '/clip/nothing-here',
    `/project/${encodeURIComponent(projectName)}`,
    `/project/${encodeURIComponent(projectName)}/editor`,
    `/project/${encodeURIComponent(projectName)}/preview`,
    `/project/${encodeURIComponent(projectName)}/subtitles/${encodeURIComponent(video)}`,
  ];

  test('no page throws while it opens', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
    for (const route of routes()) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const text = await page.locator('body').innerText();
      if (/svelte\.dev\/e\/|Internal Error/.test(text)) errors.push(`${route} shows an error: ${text.slice(0, 200)}`);
    }
    expect(errors).toEqual([]);
  });

  test('ingestion has its own page; home keeps generate and clips', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Clips' })).toBeVisible();
    await expect(page.getByLabel('Describe the video')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Waiting to ingest' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Ingest' }).first().click();
    await expect(page).toHaveURL(/\/ingest$/);
    await expect(page.getByRole('heading', { name: 'Waiting to ingest' })).toBeVisible();
    await expect(page.getByLabel('Describe the video')).toHaveCount(0);
  });
});
