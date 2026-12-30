import test from "node:test";
import assert from "node:assert/strict";
import { editsAskedFor, needsSpeech } from "./genai-editor.js";

test("a cut conditioned on speech is recognised", () => {
  assert.equal(needsSpeech("10 seconds clip with only ones where i'm talking. create two short reels"), true);
  assert.equal(needsSpeech("only the bits where I am talking"), true);
  assert.equal(needsSpeech("cut out the silences"), true);
  assert.equal(needsSpeech("a 15 second reel using the subtitles"), true);
});

test("a cut that only mentions subtitles as a style is not", () => {
  assert.equal(needsSpeech("a 15 second reel of the best riding moments"), false);
  assert.equal(needsSpeech("burn subtitles into the edit"), false);
  assert.equal(needsSpeech("add a title card and subtitles"), false);
});

test("the number of edits asked for is read, and defaults to one", () => {
  assert.equal(editsAskedFor("create two short reels"), 2);
  assert.equal(editsAskedFor("make 3 reels"), 3);
  assert.equal(editsAskedFor("two different versions"), 2);
  assert.equal(editsAskedFor("a reel of the best moments"), 1);
  // Three clips inside one reel is still one edit.
  assert.equal(editsAskedFor("a reel of three clips"), 1);
});
