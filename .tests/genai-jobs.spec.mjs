import { test, expect } from '@playwright/test';
import http from 'http';
import { generateSolidColorVideo } from './fixtures/videos.mjs';
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs';
import { uploadVideo } from './fixtures/render.mjs';

// A whole edit runs as a job the page polls: it survives a reload, can be
// stopped, and when it fails, continuing skips the footage already read.
//
// The API has to be pointed at the model this file stands up, so run it with:
//   AVE_OPENAI_COMPATIBLE_API_BASE_URL=http://localhost:3199 npx playwright test -c .tests genai-jobs

const MODEL_PORT = 3199;
const configured = process.env.AVE_OPENAI_COMPATIBLE_API_BASE_URL === `http://localhost:${MODEL_PORT}`;

test.describe('genai jobs', () => {
  test.skip(!configured, 'needs AVE_OPENAI_COMPATIBLE_API_BASE_URL pointing at the fake model');
  test.setTimeout(120000);

  let server;
  let projectName;
  let calls;
  // Held replies wait here until the test decides how they end.
  let holdBatch;
  let held;

  const respond = (res, reply) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(reply) } }] })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  };

  test.beforeAll(async ({ request }) => {
    server = http.createServer((req, res) => {
      // The page asks whether the model is up before it shows the send button.
      if (req.method === 'GET') return res.writeHead(200).end('{"data":[]}');
      let data = '';
      req.on('data', (c) => (data += c));
      req.on('end', () => {
        const user = JSON.parse(data).messages.find((m) => m.role === 'user');
        if (!Array.isArray(user.content)) {
          calls.push('plan');
          const source = user.content.match(/^- (\S+\.mp4)/m)[1];
          return respond(res, { name: 'Job edit', summary: 'From a job', clips: [{ source, inTime: 0, outTime: 2 }] });
        }
        const times = user.content[0].text.match(/in order: (.*)/)[1].split(', ').map(parseFloat);
        const batch = times[0] === 0 ? 1 : 2;
        calls.push(`batch ${batch}`);
        const answer = () => respond(res, { scenes: times.map((t) => ({ t, tag: 'other', desc: 'x' })), summary: `b${batch}` });
        if (batch === holdBatch) {
          held = {
            answer,
            fail: () => {
              res.writeHead(500, { 'content-type': 'application/json' });
              res.end(JSON.stringify({ error: { message: 'the model fell over' } }));
            },
          };
          return;
        }
        answer();
      });
    });
    await new Promise((resolve) => server.listen(MODEL_PORT, resolve));

    projectName = await createTestProject(request, 'genai-jobs');
    // 60 seconds is 15 frames, which is two batches.
    await uploadVideo(request, projectName, await generateSolidColorVideo('blue', 60), 'blue.mp4');
  });

  test.afterAll(async () => {
    held?.answer();
    await new Promise((resolve) => server.close(resolve));
    await cleanupTestProject(projectName);
  });

  test.beforeEach(() => {
    calls = [];
    held = null;
    holdBatch = 2;
  });

  const heldReply = async () => {
    await expect.poll(() => held !== null, { timeout: 30000 }).toBe(true);
    return held;
  };
  const stopHolding = () => {
    holdBatch = null;
  };

  async function ask(page, text) {
    await page.goto(`/project/${encodeURIComponent(projectName)}`);
    await page.getByPlaceholder(/tight 30 second/).fill(text);
    await page.getByLabel(/Look at the footage first/).check();
    await page.getByRole('button', { name: 'Create edit' }).click();
  }

  test('a run survives a reload, and continuing after a failure skips what it read', async ({ page, request }) => {
    await ask(page, 'cut it down');
    const reply = await heldReply();
    await expect(page.getByText(/Reading blue\.mp4, batch 2 of 2/)).toBeVisible();

    // A new page load knows nothing except what the server says.
    await page.reload();
    await expect(page.getByText(/Reading blue\.mp4, batch 2 of 2/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Working…' })).toBeDisabled();
    await expect(page.getByPlaceholder(/tight 30 second/)).toHaveValue('cut it down');

    // One run at a time.
    const second = await request.post(`/api/projects/${encodeURIComponent(projectName)}/genai-jobs`, {
      data: { instruction: 'another' },
    });
    expect(second.status()).toBe(409);

    reply.fail();
    await expect(page.getByText(/Failed: .*the model fell over/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByPlaceholder(/tight 30 second/)).toHaveValue('cut it down');
    expect(calls).toEqual(['batch 1', 'batch 2']);

    stopHolding();
    calls = [];
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText(/Saved “Job edit” — From a job/)).toBeVisible({ timeout: 30000 });
    expect(calls).toEqual(['batch 2', 'plan']);

    const edits = await (await request.get(`/api/projects/${encodeURIComponent(projectName)}/ave-edits`)).json();
    expect(JSON.stringify(edits)).toContain('Job edit');
  });

  test('a run can be stopped from the page', async ({ page, request }) => {
    const refresh = await request.delete(`/api/projects/${encodeURIComponent(projectName)}/genai-jobs/job-1`);
    expect(refresh.status()).toBe(404);

    await ask(page, 'a different cut');
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByText('Failed: Stopped.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();

    const { jobs } = await (await request.get(`/api/projects/${encodeURIComponent(projectName)}/genai-jobs`)).json();
    expect(jobs[0]).toMatchObject({ status: 'failed', error: 'Stopped.', instruction: 'a different cut' });
  });
});
