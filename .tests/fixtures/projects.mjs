import { rmSync, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const PROJECTS_DIR = path.join(REPO_ROOT, 'projects');

const TEST_ACCOUNT = 'test';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function randomSuffix() {
  return Math.random().toString(36).slice(2, 8);
}

/**
 * Create a throw-away AVE project under the test account. Returns the full,
 * date-prefixed project name (e.g. 2026-10-27-test-preview-a1b2c3).
 */
export async function createTestProject(request, label = 'e2e') {
  const slug = `${TEST_ACCOUNT}-${label}-${randomSuffix()}`;
  const response = await request.post('/api/projects', {
    data: { name: slug, template: 'default' },
  });

  if (!response.ok()) {
    const body = await response.text();
    throw new Error(`Failed to create project ${slug}: ${response.status()} ${body}`);
  }

  const { name: fullName } = await response.json();

  // The project task runs asynchronously; wait until status answers 200.
  await waitForProjectReady(request, fullName);

  return fullName;
}

async function waitForProjectReady(request, fullName, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let lastStatus = 0;
  while (Date.now() < deadline) {
    const res = await request.get(`/api/projects/${encodeURIComponent(fullName)}/status`);
    lastStatus = res.status();
    if (lastStatus === 200) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Project ${fullName} did not become ready (last status ${lastStatus})`);
}

/**
 * Delete a project directory created by the tests, once the server has
 * finished with it: a pipeline task still running (the project template, an
 * upload's subtitles) writes into the folder and would bring it back.
 *
 * Set `RETAIN_TEST_PROJECTS=1` to keep test projects around for inspection.
 */
export async function cleanupTestProject(fullName, timeoutMs = 30000) {
  if (process.env.RETAIN_TEST_PROJECTS === '1' || process.env.RETAIN_TEST_PROJECTS === 'true') {
    return;
  }
  const status = `http://localhost:${process.env.AVE_TEST_API_PORT ?? '3100'}/api/projects/${encodeURIComponent(fullName)}/status`;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(status);
      if (!res.ok || !(await res.json()).busy) break;
    } catch {
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  const projectDir = path.join(PROJECTS_DIR, fullName);
  if (existsSync(projectDir)) {
    rmSync(projectDir, { recursive: true, force: true });
  }
}

export { TEST_ACCOUNT };
