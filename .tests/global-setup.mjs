import { readdirSync, rmSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECTS_DIR = path.resolve(__dirname, '..', 'projects');

export default async function globalSetup() {
  // Clean up any orphaned test projects from interrupted runs.
  try {
    const entries = readdirSync(PROJECTS_DIR);
    const testProjects = entries.filter((name) => /^\d{4}-\d{2}-\d{2}-test-/.test(name));
    for (const name of testProjects) {
      rmSync(path.join(PROJECTS_DIR, name), { recursive: true, force: true });
    }
  } catch {
    // projects/ may not exist yet.
  }
}
