import multer from "multer";
import { fail } from "../middleware/errorHandler";
export const upload = multer({
  limits: { fileSize: 4194304, files: 4, fields: 6, fieldSize: 5000 },
}).array("images", 4);
export async function images(files: Express.Multer.File[]) {
  if (!files.length) return [];
  const key = process.env.IMGBB_API_KEY;
  return Promise.all(
    files.map(async (file) => {
      const hex = file.buffer.toString("hex", 0, 12);
      if (!(
        (file.mimetype === "image/png" && hex.startsWith("89504e470d0a1a0a")) ||
        (file.mimetype === "image/jpeg" && hex.startsWith("ffd8ff")) ||
        (file.mimetype === "image/webp" &&
          hex.startsWith("52494646") &&
          hex.endsWith("57454250"))
      ))
        fail(422, "Use JPEG, PNG or WebP");
      if (!key) fail(503, "ImgBB is not configured");
      const body = new FormData();
      body.set("key", key);
      body.set("image", file.buffer.toString("base64"));
      const response = await fetch("https://api.imgbb.com/1/upload", {
        method: "POST",
        body,
        signal: AbortSignal.timeout(25000),
      }).catch(() => fail(502, "Image upload failed"));
      const result = await response.json();
      if (!response.ok || !result.data?.url) fail(502, "Image upload failed");
      return String(result.data.url);
    }),
  );
}
