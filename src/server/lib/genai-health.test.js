import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { genaiOnline } from "./genai-health.js";

const KEYS = ["GENAI_BACKEND", "AVE_OPENAI_COMPATIBLE_API_BASE_URL", "OLLAMA_BASE_URL", "MLX_BASE_URL"];

async function withEnv(env, run) {
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, env);
  try {
    await run();
  } finally {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

async function modelServer(status) {
  const server = http.createServer((req, res) => res.writeHead(status).end("{}"));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}

test("a model server that answers is online, one that is gone is not", async () => {
  const model = await modelServer(200);
  await withEnv({ OLLAMA_BASE_URL: model.url }, async () => {
    assert.equal(await genaiOnline(), true);
    await model.close();
    assert.equal(await genaiOnline(), false);
  });
});

test("a server that asks for a key is up, a failing one is not", async () => {
  for (const [status, online] of [[401, true], [500, false]]) {
    const model = await modelServer(status);
    await withEnv({ AVE_OPENAI_COMPATIBLE_API_BASE_URL: model.url }, async () => {
      assert.equal(await genaiOnline(), online);
    });
    await model.close();
  }
});

test("OpenAI itself is not probed", async () => {
  await withEnv({ GENAI_BACKEND: "openai" }, async () => assert.equal(await genaiOnline(), true));
});
