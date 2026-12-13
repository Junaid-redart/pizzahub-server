import Stripe from "stripe";
import { Router } from "express";
import { requireVendor } from "../middleware/access";
import { env } from "../config/env";
import { users } from "../services/database";
import { fail } from "../middleware/errorHandler";
import { premium } from "./account";
export const billing = Router();
export const price = process.env.STRIPE_PRICE_ID;
let sdk: Stripe | undefined;
export function stripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (
    !key ||
    (!key.startsWith("sk_test_") && process.env.NODE_ENV !== "production") ||
    !price
  )
    fail(503, "Configure Stripe test keys and recurring price");
  return (sdk ??= new Stripe(key));
}
billing.post("/checkout", requireVendor, async (_, res) => {
  const u = res.locals.user,
    service = stripe();
  if (premium(u)) fail(409, "Premium already active");
  if (u.checkout) {
    const prior = await service.checkout.sessions.retrieve(u.checkout);
    if (prior.status === "open") {
      res.json({ url: prior.url });
      return;
    }
    if (prior.status === "complete" && prior.subscription) {
      const subscription = await service.subscriptions.retrieve(
        String(prior.subscription),
      );
      if (!["canceled", "incomplete_expired"].includes(subscription.status))
        fail(409, "Existing subscription is processing or active");
    }
  }
  const vendorId = u._id.toHexString();
  const session = await service.checkout.sessions.create(
    {
      mode: "subscription",
      customer_email: u.email,
      client_reference_id: vendorId,
      subscription_data: { metadata: { vendorId } },
      line_items: [{ price, quantity: 1 }],
      success_url: env.origin + "/payment/success",
      cancel_url: env.origin + "/payment/cancel",
    },
    { idempotencyKey: "upgrade-" + vendorId + "-" + (u.checkout || "first") },
  );
  await users.updateOne({ _id: u._id }, { $set: { checkout: session.id } });
  res.json({ url: session.url });
});
