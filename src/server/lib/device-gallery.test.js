import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import {
  encodeId,
  galleryAvailable,
  galleryRoots,
  isLoopback,
  listDeviceClips,
  resolveDeviceClip,
} from "./device-gallery.js";

// A fake DCIM tree, pointed at through AVE_DEVICE_GALLERY so none of this touches
// a real gallery.
const dcim = mkdtempSync(path.join(os.tmpdir(), "ave-gallery-"));
mkdirSync(path.join(dcim, "DJI"), { recursive: true });
mkdirSync(path.join(dcim, "Camera"), { recursive: true });
writeFileSync(path.join(dcim, "DJI", "DJI_0001.MP4"), "x");
writeFileSync(path.join(dcim, "DJI", "DJI_0002.MP4"), "x");
writeFileSync(path.join(dcim, "DJI", "DJI_0001.LRF"), "x");
writeFileSync(path.join(dcim, "Camera", "20251121_101500.mp4"), "x");
const outside = path.join(dcim, "not-the-gallery.mp4");
writeFileSync(outside, "x");

// Comma-separated, and a dir that does not exist is dropped rather than failing.
process.env.AVE_DEVICE_GALLERY = `${path.join(dcim, "DJI")}, ${path.join(dcim, "Screenshots")}`;

test("the configured gallery dirs are what make this the on-device server", () => {
  assert.deepEqual(galleryRoots(), [path.join(dcim, "DJI")]);
  assert.equal(galleryAvailable(), true);
});

test("nothing outside the configured folders is listed, and .LRF is not a video", () => {
  const names = listDeviceClips().map((c) => c.name).sort();
  assert.deepEqual(names, ["DJI_0001.MP4", "DJI_0002.MP4"]);
  assert.equal(listDeviceClips()[0].folder, "DJI");
});

test("an id resolves back to its file", () => {
  const clip = listDeviceClips().find((c) => c.name === "DJI_0001.MP4");
  assert.equal(resolveDeviceClip(clip.id), path.join(dcim, "DJI", "DJI_0001.MP4"));
});

test("an id outside the gallery resolves to nothing, however it is dressed up", () => {
  assert.equal(resolveDeviceClip(encodeId(outside)), null);
  assert.equal(resolveDeviceClip(encodeId(`${dcim}/DJI/../not-the-gallery.mp4`)), null);
  assert.equal(resolveDeviceClip(encodeId(path.join(dcim, "Camera", "20251121_101500.mp4"))), null);
  assert.equal(resolveDeviceClip(encodeId("/etc/passwd")), null);
  assert.equal(resolveDeviceClip("not base64 at all !!"), null);
  assert.equal(resolveDeviceClip(""), null);
});

test("a missing file in the gallery is not a clip", () => {
  assert.equal(resolveDeviceClip(encodeId(path.join(dcim, "DJI", "DJI_9999.MP4"))), null);
});

test("only a loopback client counts as the same device", () => {
  assert.equal(isLoopback({ ip: "127.0.0.1" }), true);
  assert.equal(isLoopback({ ip: "::1" }), true);
  assert.equal(isLoopback({ ip: "::ffff:127.0.0.1" }), true);
  assert.equal(isLoopback({ ip: "192.168.200.229" }), false);
  assert.equal(isLoopback({ socket: { remoteAddress: "10.0.0.5" } }), false);
});
