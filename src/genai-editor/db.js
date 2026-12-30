// MongoDB persistence for per-project chats.
//
// Run the database with `docker compose up -d mongo` from the repo root.
// Set MONGODB_URL to override the default local connection.
// If MongoDB is not reachable, the agent falls back to in-memory sessions for
// that process and logs a warning.

import { MongoClient } from "mongodb";

const url = () => process.env.MONGODB_URL || "mongodb://localhost:27017/ave";
const dbName = () => {
  const u = new URL(url());
  return u.pathname.replace(/^\//, "") || "ave";
};

let client = null;
let connecting = null;
let unavailable = false;
const memory = new Map();

async function connect() {
  if (unavailable) return null;
  if (client) return client;
  if (connecting) return connecting;
  connecting = MongoClient.connect(url(), { maxPoolSize: 5 });
  try {
    client = await connecting;
    client.on("close", () => {
      client = null;
    });
    return client;
  } catch (err) {
    client = null;
    unavailable = true;
    console.error(`[db] MongoDB unavailable at ${url()}: ${err.message}`);
    return null;
  } finally {
    connecting = null;
  }
}

export async function closeDb() {
  if (client) {
    await client.close();
    client = null;
  }
}

async function chats() {
  const c = await connect();
  if (!c) return null;
  return c.db(dbName()).collection("chats");
}

function now() {
  return new Date();
}

function memoryKey(project, sessionId) {
  return `${project}:${sessionId}`;
}

function fromDoc(doc) {
  return {
    project: doc.project,
    sessionId: doc.sessionId,
    messages: doc.messages || [],
    plan: doc.plan ?? null,
  };
}

/**
 * Load the most recent chat session for a project. Each project can have many
 * sessions; the latest one is resumed so context is not lost across restarts.
 */
export async function loadChat(project, sessionId) {
  if (sessionId) {
    const col = await chats();
    if (col) {
      const doc = await col.findOne({ project, sessionId });
      if (doc) return fromDoc(doc);
    }
    const mem = memory.get(memoryKey(project, sessionId));
    if (mem) return { project, sessionId, messages: mem.messages, plan: mem.plan ?? null };
    return { project, sessionId, messages: [], plan: null };
  }

  const col = await chats();
  if (col) {
    const doc = await col.findOne({ project }, { sort: { updatedAt: -1 } });
    if (doc) return fromDoc(doc);
  }

  // No MongoDB: start a fresh in-memory session.
  return { project, sessionId: `${project}-${Date.now()}`, messages: [], plan: null };
}

/**
 * Append messages to a project's chat and bump updatedAt. Messages are stored
 * in OpenAI SDK shape so they can be replayed directly.
 */
export async function appendMessages(project, sessionId, messages) {
  const stamped = messages.map((m) => ({ ...m, ts: now() }));
  const col = await chats();
  if (col) {
    await col.updateOne(
      { project, sessionId },
      {
        $setOnInsert: { project, sessionId, createdAt: now() },
        $push: { messages: { $each: stamped } },
        $set: { updatedAt: now() },
      },
      { upsert: true },
    );
    return;
  }
  const key = memoryKey(project, sessionId);
  const existing = memory.get(key) || { project, sessionId, messages: [] };
  existing.messages.push(...stamped);
  memory.set(key, existing);
}

/** Replace the whole message list (used after a turn that drops assistant meta). */
export async function saveChat(project, sessionId, messages) {
  const stamped = messages.map((m) => ({ ...m, ts: now() }));
  const col = await chats();
  if (col) {
    await col.updateOne(
      { project, sessionId },
      {
        $setOnInsert: { project, sessionId, createdAt: now() },
        $set: { messages: stamped, updatedAt: now() },
      },
      { upsert: true },
    );
    return;
  }
  memory.set(memoryKey(project, sessionId), { project, sessionId, messages: stamped });
}

/** Store or clear a pending plan for the session. */
export async function setPlan(project, sessionId, plan) {
  const col = await chats();
  if (col) {
    await col.updateOne(
      { project, sessionId },
      {
        $setOnInsert: { project, sessionId, createdAt: now() },
        $set: { plan, updatedAt: now() },
      },
      { upsert: true },
    );
    return;
  }
  const key = memoryKey(project, sessionId);
  const existing = memory.get(key) || { project, sessionId, messages: [] };
  existing.plan = plan;
  memory.set(key, existing);
}

/** List sessions for a project, newest first. */
export async function listSessions(project) {
  const col = await chats();
  if (col) {
    return col
      .find({ project }, { projection: { sessionId: 1, updatedAt: 1, createdAt: 1 } })
      .sort({ updatedAt: -1 })
      .toArray();
  }
  return [...memory.values()]
    .filter((m) => m.project === project)
    .map((m) => ({
      project: m.project,
      sessionId: m.sessionId,
      createdAt: m.messages[0]?.ts ?? null,
      updatedAt: m.messages[m.messages.length - 1]?.ts ?? null,
    }))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}
