import { Router } from "express";
import { users, orders, items, payments } from "../services/database";
import { requireAdmin } from "../middleware/access";
import { profile } from "./account";
import { active } from "../services/quota";
export const reports = Router();
reports.get("/users", requireAdmin, async (_, res) => {
  res.json((await users.find().toArray()).map(profile));
});
reports.get("/transactions", requireAdmin, async (_, res) => {
  res.json(
    await payments
      .aggregate([
        { $sort: { createdAt: -1 } },
        {
          $lookup: {
            from: "users",
            localField: "vendorId",
            foreignField: "_id",
            as: "owner",
          },
        },
        {
          $project: {
            vendor: { $first: "$owner.email" },
            plan: 1,
            status: 1,
            createdAt: 1,
            currency: 1,
            amount: 1,
          },
        },
      ])
      .toArray(),
  );
});
reports.get("/stats", async (_, res) => {
  const { _id, role } = res.locals.user;
  if (role === "admin") {
    const [Users, Vendors, Customers, Items, Pending, Transactions] =
      await Promise.all([
        users.countDocuments(),
        users.countDocuments({ role: "vendor" }),
        users.countDocuments({ role: "customer" }),
        items.countDocuments(),
        items.countDocuments({ status: "pending" }),
        payments.countDocuments(),
      ]);
    res.json({ Users, Vendors, Customers, Items, Pending, Transactions });
    return;
  }
  const owner = { [role + "Id"]: _id };
  const [Orders, Pending, Accepted, Rejected, Cancelled] = await Promise.all(
    ["", "pending", "accepted", "rejected", "cancelled"].map((status) =>
      orders.countDocuments({ ...owner, ...(status ? { status } : {}) }),
    ),
  );
  res.json({
    Orders,
    Pending,
    Accepted,
    Rejected,
    Cancelled,
    ...(role === "vendor"
      ? {
          Items: await items.countDocuments(owner),
          Active: await items.countDocuments({ ...owner, ...active }),
        }
      : {}),
  });
});
