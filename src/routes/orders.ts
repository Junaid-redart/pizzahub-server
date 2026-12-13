import { Router } from "express";
import { z } from "zod";
import { items, orders, users, client } from "../services/database";
import { id } from "../validations/menu";
import { active } from "../services/quota";
import { fail } from "../middleware/errorHandler";
import { requireCustomer, role } from "../middleware/access";
export const orderRoutes = Router();
orderRoutes.post("/orders", requireCustomer, async (req, res) => {
  const { itemId, ...input } = z
    .strictObject({
      itemId: z.string(),
      deliveryDate: z.iso.date(),
      deliveryAddress: z.string().trim().min(5).max(400),
      message: z.string().max(800),
    })
    .parse(req.body);
  if (input.deliveryDate < new Date().toISOString().slice(0, 10))
    fail(422, "Choose today or later (UTC)");
  const customer = res.locals.user,
    createdAt = new Date();
  const result = await client.withSession((session) =>
    session.withTransaction(async () => {
      const item = await items.findOneAndUpdate(
        { _id: id(itemId), ...active },
        { $inc: { orderCount: 1 } },
        { session },
      );
      if (!item) fail(404, "Item unavailable");
      if (customer._id.equals(item.vendorId))
        fail(403, "Cannot order your own item");
      const vendor = await users.findOne({ _id: item.vendorId }, { session });
      if (!vendor) fail(404, "Restaurant unavailable");
      return orders.insertOne(
        {
          ...input,
          itemId: item._id,
          itemName: item.itemName,
          image: item.images[0],
          vendorId: item.vendorId,
          vendor: vendor.businessName || vendor.name,
          customerId: customer._id,
          customer: customer.name,
          status: "pending",
          createdAt,
          history: [{ status: "pending", at: createdAt }],
        },
        { session },
      );
    }),
  );
  res.status(201).json(result);
});
orderRoutes.get(
  ["/orders", "/orders/:id"],
  role("vendor", "customer"),
  async (req, res) => {
    const u = res.locals.user;
    const rows = await orders
      .find({
        [u.role + "Id"]: u._id,
        ...(req.params.id ? { _id: id(req.params.id) } : {}),
      })
      .sort({ createdAt: -1 })
      .toArray();
    if (req.params.id && !rows.length) fail(404, "Order missing");
    res.json(req.params.id ? rows[0] : rows);
  },
);
orderRoutes.patch(
  "/orders/:id",
  role("vendor", "customer"),
  async (req, res) => {
    const u = res.locals.user;
    const { status } = z
      .strictObject({
        status:
          u.role === "customer"
            ? z.literal("cancelled")
            : z.enum(["accepted", "rejected"]),
      })
      .parse(req.body);
    const filter = { _id: id(req.params.id), [u.role + "Id"]: u._id };
    const result = await orders.updateOne({ ...filter, status: "pending" }, [
      {
        $set: {
          status,
          history: {
            $concatArrays: ["$history", [{ status, at: new Date() }]],
          },
        },
      },
    ]);
    if (!result.matchedCount) {
      if (!(await orders.findOne(filter))) fail(404, "Order missing");
      fail(409, "Order already decided");
    }
    res.json({ ok: true });
  },
);
