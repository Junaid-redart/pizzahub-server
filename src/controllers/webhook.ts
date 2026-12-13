import type Stripe from "stripe";
import { RequestHandler } from "express";
import { stripe, price } from "../routes/billing";
import { fail } from "../middleware/errorHandler";
import { users, payments } from "../services/database";
import { ObjectId } from "mongodb";
import { reconcile } from "../services/quota";
export const webhook: RequestHandler = async (req, res) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) fail(503, "Webhook not configured");
  const service = stripe();
  let event: Stripe.Event;
  try {
    event = service.webhooks.constructEvent(
      req.body,
      req.get("stripe-signature") || "",
      secret,
    );
  } catch {
    fail(400, "Invalid signature");
  }
  if (process.env.NODE_ENV !== "production" && !event.livemode) {
    console.info("Verified Stripe sandbox event", event.type);
  }
  let subId = "",
    invoiceId = "";
  switch (event.type) {
    case "checkout.session.completed":
      subId = String(event.data.object.subscription || "");
      break;
    case "invoice.paid":
    case "invoice.payment_failed":
      invoiceId = event.data.object.id;
      // Stripe CLI may forward invoice snapshots from an older account API version.
      const invoice = event.data.object;
      const reference =
        invoice.parent?.subscription_details?.subscription ??
        ("subscription" in invoice ? invoice.subscription : undefined);
      if (typeof reference === "string") subId = reference;
      else if (reference && typeof reference === "object" && "id" in reference)
        subId = String(reference.id);
      break;
    case "customer.subscription.deleted":
    case "customer.subscription.updated":
      subId = event.data.object.id;
  }
  if (subId) {
    const sub = await service.subscriptions.retrieve(subId, {
      expand: ["latest_invoice"],
    });
    const key = sub.metadata.vendorId;
    if (key && ObjectId.isValid(key)) {
      const u = await users.findOne({ _id: new ObjectId(key), role: "vendor" });
      if (!u?.checkout) fail(503, "Retry after checkout registration");
      const session = await service.checkout.sessions.retrieve(u.checkout);
      const line = sub.items.data[0];
      if (
        session.subscription === sub.id &&
        session.client_reference_id === key &&
        line?.price.id === price
      ) {
        const latest = sub.latest_invoice;
        if (latest && typeof latest !== "string") {
          const invoice =
            invoiceId && invoiceId !== latest.id
              ? await service.invoices.retrieve(invoiceId)
              : latest;
          // Checkout sells exactly one recurring unit without discounts or add-ons.
          const matchesPlan = (bill: Stripe.Invoice) =>
            sub.items.data.length === 1 &&
            line.quantity === 1 &&
            bill.currency === line.price.currency &&
            bill.amount_due === line.price.unit_amount &&
            bill.amount_due > 0;
          const fullyPaid = (bill: Stripe.Invoice) =>
            matchesPlan(bill) && bill.status === "paid" &&
            bill.amount_paid === bill.amount_due;
          if (fullyPaid(invoice) ||
              (matchesPlan(invoice) && invoice.status !== "paid" &&
               event.type === "invoice.payment_failed")) {
            await payments.updateOne(
              { invoice: invoice.id },
              {
                $set: {
                  vendorId: u._id,
                  plan: "premium",
                  currency: invoice.currency,
                  amount:
                    invoice.status === "paid"
                      ? invoice.amount_paid
                      : invoice.amount_due,
                  status: invoice.status === "paid" ? "paid" : "failed",
                  stripeSessionId: session.id,
                  stripeSubscriptionId: sub.id,
                  createdAt: new Date(invoice.created * 1000),
                },
              },
              { upsert: true },
            );
          }
          const filter = { _id: u._id, checkout: u.checkout };
          if (
            session.status === "complete" &&
            sub.status === "active" &&
            fullyPaid(latest) &&
            line.current_period_end * 1000 > Date.now()
          ) {
            await users.updateOne(filter, {
              $set: {
                stripeId: sub.id,
                subscriptionPlan: "premium",
                subscriptionExpiresAt: new Date(line.current_period_end * 1000),
              },
            });
          } else if (
            ["canceled", "unpaid", "incomplete_expired"].includes(sub.status)
          ) {
            await users.updateOne(
              { ...filter, stripeId: sub.id },
              { $set: { subscriptionExpiresAt: new Date() } },
            );
            await reconcile();
          }
        }
      }
    }
  }
  res.json({ received: true });
};
