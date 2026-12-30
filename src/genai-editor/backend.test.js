import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { chat } from "./backend.js";

// A model server that answers each request with the next scripted reply.
let replies = [];
let requests = [];
const server = http.createServer((req, res) => {
  let data = "";
  req.on("data", (c) => (data += c));
  req.on("end", () => {
    requests.push(JSON.parse(data));
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: replies.shift() } }] })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
});

test.before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.GENAI_BACKEND = "mlx";
  process.env.AVE_OPENAI_COMPATIBLE_API_BASE_URL = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());
test.beforeEach(() => {
  requests = [];
});

const schema = { type: "object", required: ["clips", "summary"] };
const answer = '{"clips":[],"summary":"s"}';
const ask = (extra = {}) => chat({ model: "m", messages: [{ role: "user", content: "plan", ...extra }], schema });

test("a plan on MLX does not use JSON mode", async () => {
  replies = [answer];
  assert.deepEqual(await ask(), { clips: [], summary: "s" });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].response_format, undefined);
});

test("labelling frames on MLX keeps JSON mode", async () => {
  replies = [answer];
  await ask({ images: ["AAAA"] });
  assert.deepEqual(requests[0].response_format, { type: "json_object" });
});

for (const [name, junk] of [
  ["an empty object", "{}"],
  ["reasoning written into a string", '{"": "I need to think about this carefully. "}'],
  ["a reply that is not JSON", "Let me think about this."],
]) {
  test(`${name} gets a second try without JSON mode`, async () => {
    replies = [junk, answer];
    assert.deepEqual(await ask({ images: ["AAAA"] }), { clips: [], summary: "s" });
    assert.equal(requests.length, 2);
    assert.equal(requests[1].response_format, undefined);
  });
}

test("a reply with its required fields is taken as it is", async () => {
  replies = [answer];
  await ask();
  assert.equal(requests.length, 1);
});

test("a schema without required fields still accepts any object", async () => {
  replies = ['{"anything":1}'];
  const out = await chat({ model: "m", messages: [{ role: "user", content: "x" }], schema: { type: "object" } });
  assert.deepEqual(out, { anything: 1 });
});
