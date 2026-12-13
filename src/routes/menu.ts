import { Router, RequestHandler } from "express";
import { z } from "zod";
import { items } from "../services/database";
import { active, change } from "../services/quota";
import { upload, images } from "../services/upload";
import { requireVendor, requireAdmin, role } from "../middleware/access";
import { fail } from "../middleware/errorHandler";
import { id, fields, query } from "../validations/menu";
export const catalog = Router(),
  management = Router();
const literal = (text: string) =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
const list =
  (privateList = false, detail = false): RequestHandler =>
  async (req, res) => {
    const { q, category, location, sort, status } = query.parse(req.query);
    const owner = privateList && res.locals.user.role === "vendor";
    const match = {
      ...(privateList ? (status ? { status } : {}) : active),
      ...(owner ? { vendorId: res.locals.user._id } : {}),
      ...(category ? { category } : {}),
      ...(location ? { location: literal(location) } : {}),
      ...(detail ? { _id: id(req.params.id) } : {}),
    };
    const results = await items
      .aggregate([
        { $match: match },
        {
          $lookup: {
            from: "users",
            localField: "vendorId",
            foreignField: "_id",
            as: "u",
          },
        },
        { $unwind: "$u" },
        {
          $set: {
            vendor: { $ifNull: ["$u.businessName", "$u.name"] },
            premium: {
              $and: [
                { $eq: ["$u.subscriptionPlan", "premium"] },
                { $gt: ["$u.subscriptionExpiresAt", new Date()] },
              ],
            },
          },
        },
        { $unset: "u" },
        ...(q
          ? [
              {
                $match: {
                  $or: ["itemName", "vendor", "description", "location"].map(
                    (k) => ({ [k]: literal(q) }),
                  ),
                },
              },
            ]
          : []),
        {
          $sort: sort
            ? { price: sort === "price_asc" ? 1 : -1, _id: 1 }
            : { premium: -1, createdAt: -1 },
        },
      ])
      .toArray();
    if (detail && !results.length) fail(404, "Item unavailable");
    res.json(detail ? results[0] : results);
  };
catalog.get("/menu", list());
management.get("/menu/:id", list(false, true));
management.get("/items", role("vendor", "admin"), list(true));
management.post("/items", requireVendor, upload, async (req, res) => {
  const data = fields.parse(req.body),
    urls = await images(req.files as Express.Multer.File[]);
  if (!urls.length) fail(422, "Image required");
  const result = await items.insertOne({
    ...data,
    images: urls,
    vendorId: res.locals.user._id,
    status: "pending",
    available: false,
    createdAt: new Date(),
  });
  res.status(201).json(result);
});
management.put("/items/:id", requireVendor, upload, async (req, res) => {
  const filter = { _id: id(req.params.id), vendorId: res.locals.user._id };
  if (!(await items.findOne(filter))) fail(404, "Item missing");
  const data = fields.parse(req.body),
    urls = await images(req.files as Express.Multer.File[]);
  await change(filter.vendorId, filter._id, {
    ...data,
    ...(urls.length ? { images: urls } : {}),
    status: "pending",
    available: false,
  });
  res.json({ ok: true });
});
management.patch("/items/:id", requireVendor, async (req, res) => {
  const { available } = z
    .strictObject({ available: z.boolean() })
    .parse(req.body);
  await change(res.locals.user._id, id(req.params.id), {
    toggle: true,
    available,
  });
  res.json({ ok: true });
});
management.patch("/review/:id", requireAdmin, async (req, res) => {
  const { status } = z
    .strictObject({ status: z.enum(["approved", "rejected"]) })
    .parse(req.body);
  const item = await items.findOne({ _id: id(req.params.id) });
  if (!item) fail(404, "Item missing");
  await change(item.vendorId, item._id, {
    status,
    available: status === "approved",
  });
  res.json({ ok: true });
});
management.delete("/items/:id", role("vendor", "admin"), async (req, res) => {
  const u = res.locals.user;
  if (
    !(
      await items.deleteOne({
        _id: id(req.params.id),
        ...(u.role === "vendor" ? { vendorId: u._id } : {}),
      })
    ).deletedCount
  )
    fail(404, "Item missing");
  res.json({ ok: true });
});
