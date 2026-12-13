// Opt-in Stripe sandbox smoke test. Never submit payment or grant entitlements.
const assert = require("node:assert/strict");
module.exports = async function sandbox(vendor) {
  const { stripe, price } = require("./dist/routes/billing");
  const { users } = require("./dist/services/database");
  const { ObjectId } = require("mongodb");
  assert.ok(process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_"));
  const sdk = stripe();
  const plan = await sdk.prices.retrieve(price);
  assert.ok(
    plan.active &&
      !plan.livemode &&
      plan.currency === "usd" &&
      plan.unit_amount === 1000 &&
      plan.recurring?.interval === "month" &&
      plan.recurring.interval_count === 1,
  );
  const check = await vendor.call("checkout", {});
  const user = await users.findOne({ _id: new ObjectId(vendor.me._id) });
  const session = await sdk.checkout.sessions.retrieve(user.checkout);
  try {
    assert.ok(!session.livemode && session.mode === "subscription");
    assert.ok(session.url && session.url === check.url);
    assert.ok((await vendor.call("checkout", {})).url === check.url);
    assert.ok((await vendor.call("me")).subscriptionPlan === "free");
  } finally {
    if (!session.livemode && session.status === "open")
      await sdk.checkout.sessions.expire(session.id);
  }
  console.log(
    "Sandbox checkout, reuse, unpaid Free plan and expiration passed",
  );
};
