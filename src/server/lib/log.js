import pino from "pino";
import pinoHttp from "pino-http";
import pretty from "pino-pretty";

/**
 * The server's one logger. Before it the server printed almost nothing, so a
 * render that froze the event loop (backlog 8.8) looked exactly like one that
 * was working.
 *
 *   LOG_LEVEL   trace | debug | info (default) | warn | error | silent
 *   LOG_FORMAT  pretty (default) | json  -- json writes one object per line
 *
 * Pretty is the default because the owner reads this in a terminal; it is
 * written synchronously (no worker thread), so nothing is lost on a crash.
 */
const level = process.env.LOG_LEVEL || "info";
const json = (process.env.LOG_FORMAT || "").toLowerCase() === "json";

const stream = json
  ? undefined
  : pretty({
      sync: true,
      singleLine: true,
      translateTime: "SYS:HH:MM:ss.l",
      // Messages already say the project, ids and durations; the terminal shows
      // only the fields a message does not carry. LOG_FORMAT=json keeps them all.
      include: "level,time,cmd,stderr,err,params",
      messageFormat: "{if mod}[{mod}] {end}{msg}",
    });

export const log = pino({ level }, stream);

/** A logger whose lines are tagged with the part of the server they come from. */
export const logger = (mod) => log.child({ mod });

/** Milliseconds since `t0` (a `performance.now()`), rounded. */
export const since = (t0) => Math.round(performance.now() - t0);

// A request slower than this is logged at warn, whatever it was: the 8.8 freeze
// showed up as every call taking as long as the bake that blocked it.
const SLOW_MS = 2000;
const MEDIA_RE = /^(video|audio|image)\//;

/**
 * One line per request: method, url, status, duration. Mutations, failures and
 * slow requests are info and above; a fast, successful read is debug, because
 * the UI polls status, logs, chats, clip jobs, ingest runs and health every few
 * seconds and would bury everything else. Media is streamed in long range
 * requests, so its duration is not a sign of trouble.
 */
const pinoHttpLogger = pinoHttp({
  logger: logger("http"),
  // pino-http invents an Error (with a stack) for every 5xx; the status is in
  // the message already, so keep it out of the terminal's `err` field.
  customAttributeKeys: { err: "httpErr" },
  serializers: {
    req: (req) => ({ method: req.method, url: req.url }),
    res: (res) => ({ statusCode: res.statusCode }),
  },
  customLogLevel(req, res, err) {
    if (err || res.statusCode >= 500) return "error";
    if (res.statusCode >= 400) return "warn";
    const media = MEDIA_RE.test(String(res.getHeader("content-type") ?? ""));
    if (!media && since(req.t0) >= SLOW_MS) return "warn";
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return "debug";
    return "info";
  },
  customSuccessMessage: (req, res, ms) => `${req.method} ${req.originalUrl ?? req.url} ${res.statusCode} ${Math.round(ms)}ms${ms >= SLOW_MS ? " (slow)" : ""}`,
  customErrorMessage: (req, res) => `${req.method} ${req.originalUrl ?? req.url} ${res.statusCode} ${since(req.t0)}ms`,
});

// pino-http works out the duration after it has picked the level, so the start
// is taken here for customLogLevel to read.
export function httpLogger(req, res, next) {
  req.t0 = performance.now();
  pinoHttpLogger(req, res, next);
}
