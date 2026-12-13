import { Router } from "express";
import { z } from "zod";
import { users, User } from "../services/database";
import { fail } from "../middleware/errorHandler";
export const account = Router();
export const name = z.string().trim().min(2).max(80);
export const image = z.url({ protocol: /^https$/ }).max(1000);
export function profile(u: User) {
  const {
    _id,
    name,
    email,
    image,
    role,
    businessName,
    subscriptionExpiresAt,
    onboarding,
  } = u;
  return {
    _id,
    name,
    email,
    image,
    role,
    businessName,
    subscriptionExpiresAt,
    onboarding,
    subscriptionPlan: premium(u) ? "premium" : "free",
  };
}
export function premium(u: User) {
  return (
    u.subscriptionPlan === "premium" &&
    !!u.subscriptionExpiresAt &&
    u.subscriptionExpiresAt > new Date()
  );
}
account.get("/me", (_, res) => {
  res.json(profile(res.locals.user));
});
account.post("/onboard", async (req, res) => {
  const { role } = z
    .strictObject({ role: z.enum(["customer", "vendor"]) })
    .parse(req.body);
  const u = await users.findOneAndUpdate(
    { _id: res.locals.user._id, role: "customer", onboarding: true },
    { $set: { role, onboarding: false } },
    { returnDocument: "after" },
  );
  if (!u) fail(409, "Role already assigned");
  res.json(profile(u));
});
account.patch("/profile", async (req, res) => {
  const input = z
    .strictObject({
      name,
      image: image.optional(),
      businessName: name.optional(),
    })
    .parse(req.body);
  if (input.businessName && res.locals.user.role !== "vendor")
    fail(403, "Vendors only");
  await users.updateOne({ _id: res.locals.user._id }, { $set: input });
  res.json({ ok: true });
});
