import { MongoClient } from "mongodb";
import { env } from "../config/env";

let client: MongoClient | undefined;

export async function databaseStatus() {
  if (!env.uri) return "not_configured";
  try {
    client ??= new MongoClient(env.uri, { serverSelectionTimeoutMS: 4000 });
    await client.db().command({ ping: 1 });
    return "connected";
  } catch {
    return "unavailable";
  }
}
