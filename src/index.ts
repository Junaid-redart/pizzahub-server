import express from "express";
import cors from "cors";
import { env } from "./config/env";
import { routes } from "./routes";
import { errorHandler } from "./middleware/errorHandler";

const app = express();
app.disable("x-powered-by");
app.use(cors({ origin: [env.origin] }));
app.use("/api", routes);
app.use((_req, res) => res.status(404).json({ error: "Route not found" }));
app.use(errorHandler);

app.listen(env.port, () => console.log("PizzaHub API listening on", env.port));
