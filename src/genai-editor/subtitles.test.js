// What the agent can see about a project's subtitles. The bug this covers: the
// question path reads projectContext with transcripts off, and said nothing
// about subtitles at all, so the agent answered "I don't see any subtitles"
// for a project that had them.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = mkdtempSync(path.join(tmpdir(), "ave-subs-"));
process.env.AVE_PROJECTS_DIR = root;

const PROJECT = "2026-01-01-subs";
const pub = path.join(root, PROJECT, "public");
mkdirSync(pub, { recursive: true });

const SRT = `1
00:00:01,000 --> 00:00:03,500
first thing said

2
00:00:04,000 --> 00:00:06,250
second thing said
`;
writeFileSync(path.join(pub, "spoken.mp4"), "");
writeFileSync(path.join(pub, "spoken.subtitle.srt"), SRT);
writeFileSync(path.join(pub, "silent.mp4"), "");
writeFileSync(path.join(pub, "silent.srt"), "   ");
writeFileSync(path.join(pub, "fresh.mp4"), "");

const { subtitleState, transcriptPath } = await import("./projects.js");

test("a source with cues reports them, their count and their span", () => {
  const s = subtitleState(PROJECT, "spoken.mp4");
  assert.equal(s.state, "ready");
  assert.equal(s.file, "spoken.subtitle.srt");
  assert.equal(s.cues, 2);
  assert.equal(s.start, 1);
  assert.equal(s.end, 6.25);
  assert.equal(s.first, "first thing said");
});

test("transcribed but empty is not the same as never transcribed", () => {
  assert.equal(subtitleState(PROJECT, "silent.mp4").state, "empty");
  assert.equal(subtitleState(PROJECT, "fresh.mp4").state, "none");
  assert.equal(subtitleState(PROJECT, "fresh.mp4").file, null);
});

test("the sidecar is preferred over a plain .srt, as the server does", () => {
  writeFileSync(path.join(pub, "spoken.srt"), SRT);
  assert.equal(path.basename(transcriptPath(PROJECT, "spoken.mp4")), "spoken.subtitle.srt");
});

test("a source with no subtitles at all has no path", () => {
  assert.equal(transcriptPath(PROJECT, "fresh.mp4"), null);
});

after(() => rmSync(root, { recursive: true, force: true }));
