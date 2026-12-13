import { ObjectId } from "mongodb";
import { z } from "zod";
export const id = (value: unknown) =>
  new ObjectId(
    z
      .string()
      .regex(/^[a-f0-9]{24}$/i, "Invalid ID")
      .parse(value),
  );
export const categories = [
  "Classic Pizzas",
  "Vegetarian Pizzas",
  "Meat Lovers",
  "Specialty / Gourmet Pizzas",
  "Sides & Appetizers",
  "Beverages & Desserts",
] as const;
const text = z.string().trim().min(2).max(100);
export const fields = z.strictObject({
  itemName: text,
  location: text,
  price: z.coerce.number().positive().max(100000),
  description: z.string().trim().min(3).max(3000),
  category: z.enum(categories),
});
export const query = z.strictObject({
  q: z.string().trim().max(80).optional(),
  category: z.enum(categories).optional(),
  location: z.string().trim().max(80).optional(),
  sort: z.enum(["price_asc", "price_desc"]).optional(),
  status: z.enum(["pending", "approved", "rejected", "inactive"]).optional(),
});
