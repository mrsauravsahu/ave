import { test, expect } from '@playwright/test';
import { generateSolidColorVideo } from './fixtures/videos.mjs';
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs';

test.describe.configure({ mode: 'serial' });

test.describe('renaming source files', () => {
  let projectName;

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'rename');
  });

  test.afterAll(() => cleanupTestProject(projectName));

  test('renames a source video from the project page and updates the project state', async ({ page, request }) => {
    const videoPath = await generateSolidColorVideo('red', 1);
    const { readFile } = await import('fs/promises');

    const uploadResponse = await request.post(`/api/projects/${encodeURIComponent(projectName)}/inputs`, {
      multipart: {
        video: {
          name: 'red.mp4',
          mimeType: 'video/mp4',
          buffer: await readFile(videoPath),
        },
      },
    });
    expect(uploadResponse.ok()).toBeTruthy();

    await page.goto(`/project/${encodeURIComponent(projectName)}`);

    const sourceName = page.getByTestId('source-name');
    await expect(sourceName).toHaveText('red.mp4');

    await page.getByRole('button', { name: 'Rename', exact: true }).click();
    const renameInput = page.getByTestId('rename-input');
    await expect(renameInput).toBeVisible();
    await renameInput.fill('main-scene');
    await renameInput.press('Enter');

    await expect(sourceName).toHaveText('main-scene.mp4');
    await expect(sourceName).not.toHaveText('red.mp4');

    // The server should also report the new name in the project status.
    const statusResponse = await request.get(`/api/projects/${encodeURIComponent(projectName)}/status`);
    expect(statusResponse.ok()).toBeTruthy();
    const status = await statusResponse.json();
    const names = status.videos.map((v) => v.name);
    expect(names).toContain('main-scene.mp4');
    expect(names).not.toContain('red.mp4');
  });
});
