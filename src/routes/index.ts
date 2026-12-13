import { Router } from "express";
import { health } from "../controllers/health";

export const routes = Router();
routes.get("/health", health);
