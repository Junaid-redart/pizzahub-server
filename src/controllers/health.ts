import type { RequestHandler } from "express";
import { databaseStatus } from "../services/database";

export const health: RequestHandler = async (_req, res) => {
  const database = await databaseStatus();
  const failed = database === "unavailable";
  res
    .status(failed ? 503 : 200)
    .json({ status: failed ? "degraded" : "ok", database });
};
