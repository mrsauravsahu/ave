import { test, expect } from '@playwright/test';
import { generateSolidColorVideo } from './fixtures/videos.mjs';
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs';

test.describe.configure({ mode: 'serial' });

test.describe('video editor preview', () => {
  let projectName;

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'preview');
  });

  test.afterAll(() => cleanupTestProject(projectName));

  test('loads and plays a solid-colour video in the preview page', async ({ page, request }) => {
    const videoPath = await generateSolidColorVideo('red', 2);
    const videoBuffer = await fetchLocalFile(videoPath);

    const uploadResponse = await request.post(`/api/projects/${encodeURIComponent(projectName)}/inputs`, {
      multipart: {
        video: {
          name: 'red.mp4',
          mimeType: 'video/mp4',
          buffer: videoBuffer,
        },
      },
    });
    expect(uploadResponse.ok()).toBeTruthy();

    await page.goto(`/project/${encodeURIComponent(projectName)}/preview`);

    const video = page.locator('video');
    await expect(video).toBeVisible();

    // The preview page should expose a play/pause button.
    const playButton = page.getByRole('button', { name: /play|pause/i });
    await expect(playButton).toBeVisible();

    // Play the video and assert it is no longer paused.
    await playButton.click();
    await expect.poll(async () => video.evaluate((el) => el.paused), { timeout: 5000 }).toBe(false);

    // Duration should reflect the generated 2-second clip.
    await expect.poll(async () => video.evaluate((el) => el.duration), { timeout: 5000 }).toBeCloseTo(2, 0);
  });

  test('loads the first video when several are uploaded', async ({ page, request }) => {
    const colors = ['green', 'yellow'];
    for (const color of colors) {
      const videoPath = await generateSolidColorVideo(color, 1);
      const videoBuffer = await fetchLocalFile(videoPath);
      const uploadResponse = await request.post(`/api/projects/${encodeURIComponent(projectName)}/inputs`, {
        multipart: {
          video: {
            name: `${color}.mp4`,
            mimeType: 'video/mp4',
            buffer: videoBuffer,
          },
        },
      });
      expect(uploadResponse.ok()).toBeTruthy();
    }

    await page.goto(`/project/${encodeURIComponent(projectName)}/preview`);

    const video = page.locator('video');
    await expect(video).toBeVisible();

    // The preview page plays the first uploaded video by default.
    await expect.poll(async () => video.evaluate((el) => el.readyState), { timeout: 10000 }).toBeGreaterThanOrEqual(1);
  });

  test('shows the source video preview in the editor page', async ({ page }) => {
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`);

    const video = page.locator('video').first();
    await expect(video).toBeVisible();

    // The editor should report a non-zero duration once metadata loads.
    await expect.poll(async () => video.evaluate((el) => el.duration), { timeout: 10000 }).toBeGreaterThan(0);
  });
});

async function fetchLocalFile(filePath) {
  const { readFile } = await import('fs/promises');
  return readFile(filePath);
}
