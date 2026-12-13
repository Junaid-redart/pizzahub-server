import { RequestHandler } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { verify } from "../utils/verify";
import { ObjectId } from "mongodb";
import { auth } from "../config/auth";

import { users, User } from "../services/database";
declare global {
  namespace Express {
    interface Locals {
      user: User;
    }
  }
}
export const authenticateUser: RequestHandler = async (req, res, next) => {
  try {
    const headers = fromNodeHeaders(req.headers);
    const session = await auth.api.getSession({ headers });
    if (!session) throw Error();
    const token =
      req.headers.authorization?.replace(/^Bearer /, "") ??
      (await auth.api.getToken({ headers })).token;
    const { payload } = await verify(token, await auth.api.getJwks());
    if (payload.sub !== session.user.id || payload.sid !== session.session.id)
      throw Error();
    const user = await users.findOne({ _id: new ObjectId(payload.sub) });
    if (!user) throw Error();
    if (
      user.isBlocked ||
      (user.onboarding && !["/me", "/onboard"].includes(req.path))
    ) {
      res
        .status(403)
        .json({ error: "Account unavailable or onboarding incomplete" });
      return;
    }
    res.locals.user = user;
    next();
  } catch {
    res.status(401).json({ error: "Sign in again" });
  }
};
export const role =
  (...allowed: User["role"][]): RequestHandler =>
  (_req, res, next) => {
    if (allowed.includes(res.locals.user.role)) next();
    else res.status(403).json({ error: "Access denied" });
  };
export const requireAdmin = role("admin"),
  requireCustomer = role("customer"),
  requireVendor = role("vendor");
