import { test, expect } from '@playwright/test';
import { generateSolidColorVideo } from './fixtures/videos.mjs';
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs';

test.describe.configure({ mode: 'serial' });

test.describe('loading clips from saved edit JSON', () => {
  let projectName;

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'editjson');
  });

  test.afterAll(() => cleanupTestProject(projectName));

  test('renders overlay tracks when the edit is loaded from JSON', async ({ page, request }) => {
    const [redPath, bluePath] = await Promise.all([
      generateSolidColorVideo('red', 2),
      generateSolidColorVideo('blue', 2),
    ]);

    const redUpload = await uploadVideo(request, projectName, redPath, 'red.mp4');
    const blueUpload = await uploadVideo(request, projectName, bluePath, 'blue.mp4');

    const editorState = {
      clips: [
        {
          id: 'clip-main',
          source: redUpload.filename,
          inTime: 0,
          outTime: 2,
          track: 0,
        },
        {
          id: 'clip-overlay',
          source: blueUpload.filename,
          inTime: 0,
          outTime: 2,
          track: 1,
          assembledInTime: 0,
          assembledOutTime: 2,
          layout: { x: 50, y: 0, width: 50, height: 50 },
        },
      ],
      textOverlays: [],
      audioClips: [],
      showSubtitles: true,
      subtitlePos: { top: 67, margin: 0, size: 96, halign: 'centre' },
      videoVolume: 0.5,
      selectedLut: null,
      defaultFont: null,
    };

    // Persist the state as a saved edit snapshot.
    const saveResponse = await request.post(`/api/projects/${encodeURIComponent(projectName)}/ave-edits`, {
      data: editorState,
    });
    expect(saveResponse.ok()).toBeTruthy();
    const { filename } = await saveResponse.json();

    // Load the editor with the saved edit filename in the URL.
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor?edit_id=${encodeURIComponent(filename)}`);

    const mainVideo = page.getByRole('button', { name: 'Main video layer' }).locator('video');
    const overlayVideo = page.getByRole('button', { name: 'Overlay video layer track 1' }).locator('video');

    await expect(mainVideo).toBeVisible();
    await expect(overlayVideo).toBeVisible();

    // The overlay layout should match what was saved in the JSON.
    const overlayContainer = page.getByRole('button', { name: 'Overlay video layer track 1' });
    const overlayStyle = await overlayContainer.evaluate((el) => ({
      left: el.style.left,
      width: el.style.width,
    }));
    expect(overlayStyle.left).toBe('50%');
    expect(overlayStyle.width).toBe('50%');
  });

  test('renders a higher overlay track above the main track in the timeline and on top in the preview', async ({ page, request }) => {
    const [redPath, yellowPath] = await Promise.all([
      generateSolidColorVideo('red', 2),
      generateSolidColorVideo('yellow', 2),
    ]);

    const redUpload = await uploadVideo(request, projectName, redPath, 'red-main.mp4');
    const yellowUpload = await uploadVideo(request, projectName, yellowPath, 'yellow.mp4');

    // Main track fills the frame; overlay track covers the top half.
    // The timeline now shows the highest-numbered track at the top, matching the
    // preview/render stack, so the yellow overlay is the visible top layer.
    const editorState = {
      clips: [
        {
          id: 'clip-main',
          source: redUpload.filename,
          inTime: 0,
          outTime: 2,
          track: 0,
        },
        {
          id: 'clip-overlay-top',
          source: yellowUpload.filename,
          inTime: 0,
          outTime: 2,
          track: 1,
          assembledInTime: 0,
          assembledOutTime: 2,
          layout: { x: 0, y: 0, width: 100, height: 50 },
        },
      ],
      textOverlays: [],
      audioClips: [],
      showSubtitles: true,
      subtitlePos: { top: 67, margin: 0, size: 96, halign: 'centre' },
      videoVolume: 0.5,
      selectedLut: null,
      defaultFont: null,
    };

    const saveResponse = await request.post(`/api/projects/${encodeURIComponent(projectName)}/ave-edits`, {
      data: editorState,
    });
    expect(saveResponse.ok()).toBeTruthy();
    const { filename } = await saveResponse.json();

    await page.goto(`/project/${encodeURIComponent(projectName)}/editor?edit_id=${encodeURIComponent(filename)}`);

    const mainVideo = page.getByRole('button', { name: 'Main video layer' }).locator('video');
    const overlayVideo = page.getByRole('button', { name: 'Overlay video layer track 1' }).locator('video');

    await expect(mainVideo).toBeVisible();
    await expect(overlayVideo).toBeVisible();

    // The overlay container should cover the top half of the frame.
    const overlayContainer = page.getByRole('button', { name: 'Overlay video layer track 1' });
    const overlayStyle = await overlayContainer.evaluate((el) => ({
      top: el.style.top,
      left: el.style.left,
      width: el.style.width,
      height: el.style.height,
    }));
    expect(overlayStyle.top).toBe('0%');
    expect(overlayStyle.left).toBe('0%');
    expect(overlayStyle.width).toBe('100%');
    expect(overlayStyle.height).toBe('50%');

    // The higher-numbered track row must sit above the main track row in the timeline.
    const mainTrackRow = page.locator('[data-track="0"]');
    const overlayTrackRow = page.locator('[data-track="1"]');
    await expect(mainTrackRow).toBeVisible();
    await expect(overlayTrackRow).toBeVisible();
    const mainBox = await mainTrackRow.boundingBox();
    const overlayBox = await overlayTrackRow.boundingBox();
    expect(overlayBox.y).toBeLessThan(mainBox.y);
  });
});

async function uploadVideo(request, projectName, filePath, fileName) {
  const { readFile } = await import('fs/promises');
  const response = await request.post(`/api/projects/${encodeURIComponent(projectName)}/inputs`, {
    multipart: {
      video: {
        name: fileName,
        mimeType: 'video/mp4',
        buffer: await readFile(filePath),
      },
    },
  });
  expect(response.ok()).toBeTruthy();
  return response.json();
}
