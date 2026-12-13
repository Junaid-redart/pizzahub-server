import "dotenv/config";

const port = Number(process.env.PORT ?? 5000);
const origin = process.env.CLIENT_ORIGIN ?? "http://localhost:3000";
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("Invalid PORT");
}
if (!/^https?:\/\/[^/?#@\s]+$/.test(origin) || !URL.canParse(origin)) {
  throw new Error("Invalid CLIENT_ORIGIN");
}

if (process.env.NODE_ENV === "production" && !origin.startsWith("https://"))
  throw Error("HTTPS client origin required");
if (!/^mongodb(\+srv)?:\/\//.test(process.env.MONGODB_URI?.trim() || ""))
  throw Error("Set a valid MONGODB_URI");
export const env = { port, origin, uri: process.env.MONGODB_URI?.trim() };
