import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

// A fake gallery, set before the router is imported. Nothing here needs a media
// root: the on-device server only reads.
const dcim = mkdtempSync(path.join(os.tmpdir(), "ave-device-route-"));
const dji = path.join(dcim, "DJI");
mkdirSync(dji, { recursive: true });
writeFileSync(path.join(dji, "DJI_0042.MP4"), "not really a video");
process.env.AVE_DEVICE_GALLERY = dji;
process.env.AVE_DEVICE_DELETED_FILE = path.join(dcim, "deleted.json");

const express = (await import("express")).default;
const deviceRouter = (await import("./device.js")).default;

const app = express();
app.use("/api/device", deviceRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api/device`;
test.after(() => server.close());

test("the probe says this is the on-device server", async () => {
  const body = await (await fetch(base)).json();
  assert.equal(body.onDevice, true);
  assert.deepEqual(body.roots, ["DJI"]);
});

test("the gallery lists its clips", async () => {
  const body = await (await fetch(`${base}/clips`)).json();
  assert.equal(body.total, 1);
  assert.equal(body.files[0].name, "DJI_0042.MP4");
});

test("the content route serves the file the PWA then uploads", async () => {
  const { files } = await (await fetch(`${base}/clips`)).json();
  const r = await fetch(`${base}/clips/${files[0].id}/content`);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), "not really a video");
});

test("a file outside the gallery 404s", async () => {
  const id = Buffer.from("/etc/passwd", "utf-8").toString("base64url");
  assert.equal((await fetch(`${base}/clips/${id}/content`)).status, 404);
});

test("there is no import route: the phone stores nothing", async () => {
  const { files } = await (await fetch(`${base}/clips`)).json();
  const r = await fetch(`${base}/clips/${files[0].id}/imports`, { method: "POST" });
  assert.equal(r.status, 404);
});

test("removing a clip from the phone hides it but keeps the file, and can be undone", async () => {
  const { files } = await (await fetch(`${base}/clips`)).json();
  const id = files[0].id;
  const del = await fetch(`${base}/clips/${id}`, { method: "DELETE" });
  assert.equal(del.status, 200);
  assert.ok(existsSync(path.join(dji, "DJI_0042.MP4")), "the file is not unlinked");
  assert.equal((await (await fetch(`${base}/clips`)).json()).total, 0);
  assert.equal((await (await fetch(`${base}/clips?deleted=1`)).json()).total, 1);

  const back = await fetch(`${base}/clips/${id}/restore`, { method: "POST" });
  assert.equal((await back.json()).ok, true);
  assert.equal((await (await fetch(`${base}/clips`)).json()).total, 1);
});
