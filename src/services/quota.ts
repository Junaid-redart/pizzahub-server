import { ObjectId } from "mongodb";
import { users, items, client } from "./database";
import { fail } from "../middleware/errorHandler";
import { premium } from "../routes/account";
export const active = { status: "approved", available: true };
export async function change(
  vendorId: ObjectId,
  itemId: ObjectId,
  patch: Record<string, unknown>,
  expire = false,
) {
  // Writing the vendor first serializes competing approvals and reactivations.
  await client.withSession((session) =>
    session.withTransaction(async () => {
      const vendor = await users.findOneAndUpdate(
        { _id: vendorId },
        { $inc: { lock: 1 } },
        { session },
      );
      if (!vendor) fail(404, "Restaurant missing");
      if (expire) {
        if (premium(vendor) || vendor.subscriptionPlan !== "premium") return;
        await users.updateOne(
          { _id: vendorId },
          { $set: { subscriptionPlan: "free" } },
          { session },
        );
        const extra = await items
          .find({ vendorId, ...active }, { session })
          .sort({ createdAt: 1, _id: 1 })
          .skip(3)
          .toArray();
        await items.updateMany(
          { _id: { $in: extra.map((x) => x._id) } },
          { $set: { available: false, status: "inactive" } },
          { session },
        );
        return;
      }
      const current = await items.findOne(
        { _id: itemId, vendorId },
        { session },
      );
      if (!current) fail(404, "Item missing");
      let update = patch;
      if (patch.toggle) {
        if (!["approved", "inactive"].includes(current.status))
          fail(409, "Approval required");
        update = {
          status: patch.available ? "approved" : "inactive",
          available: patch.available,
        };
      }
      if (
        update.status === "approved" &&
        !premium(vendor) &&
        (await items.countDocuments(
          { vendorId, ...active, _id: { $ne: itemId } },
          { session },
        )) >= 3
      )
        fail(409, "Free limit reached. Upgrade to Premium.");
      await items.updateOne(
        { _id: itemId },
        { $set: { ...update, updatedAt: new Date() } },
        { session },
      );
    }),
  );
}
export async function reconcile() {
  const expired = users.find({
    subscriptionPlan: "premium",
    subscriptionExpiresAt: { $lte: new Date() },
  });
  for await (const u of expired) await change(u._id, u._id, {}, true);
}
