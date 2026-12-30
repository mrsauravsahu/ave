import { test, expect } from '@playwright/test';
import { generateSolidColorVideo } from './fixtures/videos.mjs';
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs';
import { uploadVideo } from './fixtures/render.mjs';

// Editing in the editor page: the actions a person takes, and what the edit
// holds after them.

test.describe.configure({ mode: 'default' });

test.describe('editing', () => {
  test.setTimeout(60000);
  let projectName;
  const src = {};

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'editing');
    for (const color of ['red', 'green', 'blue']) {
      const file = await generateSolidColorVideo(color, 4);
      src[color] = (await uploadVideo(request, projectName, file, `${color}.mp4`)).filename;
    }
  });

  test.afterAll(() => cleanupTestProject(projectName));

  async function open(page, request, clips) {
    const res = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: { clips, textOverlays: [], audioClips: [], showSubtitles: false },
    });
    expect(res.ok()).toBeTruthy();
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`);
    await expect(page.locator(`[data-clip-id="${clips[0].id}"]`)).toBeVisible();
    // The page baselines its undo history once it has loaded everything.
    await page.waitForLoadState('networkidle');
  }

  async function deleteClip(page, id) {
    await page.locator(`[data-clip-id="${id}"]`).click();
    await page.getByTitle('Delete this clip').click();
    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(page.locator(`[data-clip-id="${id}"]`)).toHaveCount(0);
  }

  const three = () => [
    { id: 'c-red', source: src.red, inTime: 0, outTime: 2 },
    { id: 'c-green', source: src.green, inTime: 0, outTime: 2 },
    { id: 'c-blue', source: src.blue, inTime: 0, outTime: 2 },
  ];

  test('undo straight after an edit undoes that edit, not the one before it', async ({ page, request }) => {
    await open(page, request, three());
    await deleteClip(page, 'c-red');
    await page.waitForTimeout(600); // the first delete is in the history
    await deleteClip(page, 'c-green');
    // No pause: undo before the history has caught up with the second delete.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.locator('[data-clip-id="c-green"]')).toHaveCount(1);
    await expect(page.locator('[data-clip-id="c-red"]')).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(page.locator('[data-clip-id="c-green"]')).toHaveCount(0);
    await expect(page.locator('[data-clip-id="c-blue"]')).toHaveCount(1);
  });
});
