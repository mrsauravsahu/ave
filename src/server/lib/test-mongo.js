// For tests that need MongoDB (the chats store): a reason to skip when it is
// not reachable, so the rest of the suite still runs on a machine without it.
import { MongoClient } from "mongodb";

export async function mongoMissing() {
  const url = process.env.MONGODB_URL || "mongodb://localhost:27017/ave";
  try {
    const c = await MongoClient.connect(url, { serverSelectionTimeoutMS: 1000 });
    await c.close();
    return false;
  } catch {
    return `MongoDB not reachable at ${url} (docker compose up -d mongo)`;
  }
}
