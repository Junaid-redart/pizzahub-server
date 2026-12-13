import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { MulterError } from "multer";
export function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { publicStatus: status });
}
export const errorHandler: ErrorRequestHandler = (e, _req, res, _next) => {
  if (e instanceof ZodError)
    res
      .status(422)
      .json({ error: e.issues[0].path.join(".") + " " + e.issues[0].message });
  else if (e instanceof MulterError)
    res
      .status(400)
      .json({ error: "Choose up to four images, each under 4 MB" });
  else if (e.code === 11000)
    res
      .status(409)
      .json({ error: "Duplicate email or active order for this date" });
  else if (e.type === "entity.parse.failed")
    res.status(400).json({ error: "Invalid JSON" });
  else
    res
      .status(e.publicStatus || 500)
      .json({
        error: e.publicStatus ? e.message : "Request failed. Please retry.",
      });
};
