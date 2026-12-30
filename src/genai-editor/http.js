// The one HTTP helper both model backends use.
//
// Plain node:http rather than fetch: a vision call can carry a dozen frames and
// take minutes, and Node's fetch imposes its own 300s header ceiling that cannot
// be raised without the undici package. This service has no dependencies.

import http from "node:http";
import https from "node:https";

/** A last-resort ceiling so a wedged socket cannot hang a run forever. */
const defaultTimeout = () => Number(process.env.GENAI_TIMEOUT_MS) || 30 * 60 * 1000;

export function request(url, { method = "GET", body, headers = {}, signal, timeout } = {}) {
  const target = new URL(url);
  const lib = target.protocol === "https:" ? https : http;
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const sent = payload
    ? { "content-type": "application/json", "content-length": payload.length, ...headers }
    : { ...headers };

  return new Promise((resolve, reject) => {
    const req = lib.request(target, { method, headers: sent, signal }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf-8");
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`${method} ${target.pathname} ${res.statusCode}: ${text.slice(0, 300)}`));
        } else {
          resolve(text);
        }
      });
    });
    // Inactivity timeout only guards a truly wedged socket: a model call sends
    // no bytes until it has finished, which can be minutes.
    req.setTimeout(timeout ?? defaultTimeout(), () => req.destroy(new Error("model request timed out")));
    req.on("error", reject);
    req.end(payload);
  });
}
