// Offline event fixtures. Only Stripe's local signature verifier is real.
module.exports = async function testBilling(vendor) {
  const assert = require("node:assert/strict");
  const { payments } = require("./dist/services/database");
  const billing = require("./dist/routes/billing");
  const original = billing.stripe;
  const client = original();
  const session = {
    id: "fixture",
    subscription: "subscription",
    client_reference_id: vendor.me._id,
    status: "open",
    url: "https://example.invalid/",
  };
  const invoice = {
    id: "invoice",
    created: Math.floor(Date.now() / 1000),
    status: "open",
    currency: "usd",
    amount_due: 1000,
    amount_paid: 0,
  };
  const line = {
    price: { id: billing.price, currency: "usd", unit_amount: 1000 },
    quantity: 1,
    current_period_end: invoice.created + 3600,
  };
  const subscription = {
    id: session.subscription,
    metadata: { vendorId: vendor.me._id },
    items: { data: [line] },
    latest_invoice: invoice,
    status: "incomplete",
  };
  let calls = 0;
  client.checkout.sessions.create = async (params) => {
    assert.equal(params.client_reference_id, vendor.me._id);
    assert.equal(params.line_items[0].price, billing.price);
    calls++;
    return session;
  };
  client.checkout.sessions.retrieve = async () => session;
  client.subscriptions.retrieve = async () => subscription;
  billing.stripe = () => client;
  async function send(type, object) {
    const event = { type, data: { object } };
    const signature = client.webhooks.generateTestHeaderString({
      payload: JSON.stringify(event),
      secret: process.env.STRIPE_WEBHOOK_SECRET,
    });
    await vendor.call("stripe/webhook", event, 200, "POST", {
      "stripe-signature": signature,
    });
  }
  try {
    await vendor.call("checkout", { vendorId: "ignored", amount: 1 });
    await vendor.call("checkout", {});
    assert.equal(calls, 1);
    const eventInvoice = {
      id: invoice.id,
      parent: { subscription_details: { subscription: subscription.id } },
    };
    await send("invoice.payment_failed", eventInvoice);
    assert.equal((await vendor.call("me")).subscriptionPlan, "free");
    session.status = "open";
    subscription.status = "active";
    invoice.status = "paid";
    invoice.amount_paid = 1000;
    await send("invoice.paid", eventInvoice);
    assert.equal((await vendor.call("me")).subscriptionPlan, "free");
    session.status = "complete";
    for (const change of [{ currency: "eur" }, { amount_paid: 1 }, { amount_due: 1, amount_paid: 1 }]) {
      const saved = { ...invoice };
      Object.assign(invoice, change);
      await send("invoice.paid", eventInvoice);
      assert.equal((await vendor.call("me")).subscriptionPlan, "free");
      Object.assign(invoice, saved);
    }
    await send("invoice.paid", eventInvoice);
    await send("invoice.paid", eventInvoice);
    assert.equal(await payments.countDocuments(), 1);
    assert.equal((await vendor.call("me")).subscriptionPlan, "premium");
    invoice.id = "renewal";
    line.current_period_end += 3600;
    await send("invoice.paid", {
      id: invoice.id,
      subscription: subscription.id,
    });
    assert.equal(await payments.countDocuments(), 2);
    subscription.status = "canceled";
    await send("customer.subscription.deleted", { id: subscription.id });
    assert.equal((await vendor.call("me")).subscriptionPlan, "free");
    console.log("Offline Stripe fixtures passed");
  } finally {
    billing.stripe = original;
  }
};
