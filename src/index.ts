import { billing } from "./routes/billing";
import { webhook } from "./controllers/webhook";
import { reports } from "./routes/reports";
import { orderRoutes } from "./routes/orders";
import { catalog, management } from "./routes/menu";
import { reconcile } from "./services/quota";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { toNodeHandler } from "better-auth/node";
import { z } from "zod";
import { env } from "./config/env";
import { auth } from "./config/auth";
import { routes } from "./routes";
import { account, name, image } from "./routes/account";
import { authenticateUser } from "./middleware/access";
import { errorHandler, fail } from "./middleware/errorHandler";
import { indexes } from "./services/database";

export const app = express();
app.disable("x-powered-by");
app.use(helmet(), cors({ origin: [env.origin], credentials: true }));
app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  webhook,
);
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (
    !["GET", "HEAD"].includes(req.method) &&
    req.headers.origin !== env.origin
  )
    fail(403, "Untrusted origin");
  next();
});
app.use("/api", routes);
app.use(
  ["/api/auth/sign-up", "/api/auth/sign-in"],
  rateLimit({
    limit: 25,
    windowMs: 60000,
    handler: (_, res) => {
      res.status(429).json({ error: "Too many attempts. Try again shortly." });
    },
  }),
);
app.use(express.json({ limit: "32kb" }));
app.all("/api/auth/*path", async (req, res) => {
  const path = req.path.slice(10);
  if (path === "sign-up/email") {
    req.body = z
      .strictObject({
        name,
        email: z.email(),
        image: image.optional(),
        password: z.string().min(6).max(128).regex(/[a-z]/).regex(/[A-Z]/),
      })
      .parse(req.body);
  } else if (
    ![
      "sign-in/email",
      "sign-in/social",
      "callback/google",
      "sign-out",
      "get-session",
      "token",
      "jwks",
    ].includes(path)
  )
    fail(403, "Unsupported operation");
  await toNodeHandler(auth)(req, res);
});
app.use(
  "/api",
  async (_, __, next) => {
    await reconcile();
    next();
  },
  catalog,
);
app.use("/api", authenticateUser, account);
app.use("/api", management);
app.use("/api", orderRoutes);
app.use("/api", reports);
app.use("/api", billing);
app.use((_req, res) => {
  res.status(404).json({ error: "Route not found" });
});
app.use(errorHandler);
if (require.main === module)
  indexes()
    .then(() => app.listen(env.port, () => console.log("API ready", env.port)))
    .catch(() => {
      console.error("Database startup failed. Check connectivity and indexes.");
      process.exit(1);
    });
