import { MongoClient, ObjectId } from "mongodb";
import { env } from "../config/env";
if (!env.uri) throw Error("Set MONGODB_URI");
export const client = new MongoClient(env.uri, {
  serverSelectionTimeoutMS: 8000,
});
export const db = client.db(
  process.env.NODE_ENV === "test" ? "pizzahub_test_" + process.pid : "pizzahub",
);
export interface User {
  _id: ObjectId;
  role: "vendor" | "customer" | "admin";
  name: string;
  email: string;
  image?: string;
  businessName?: string;
  isBlocked: boolean;
  subscriptionPlan: string;
  subscriptionExpiresAt?: Date;
  stripeId?: string;
  checkout?: string;
  lock?: number;
  onboarding?: boolean;
}
export const users = db.collection<User>("users");
export const items = db.collection("menuItems"),
  orders = db.collection("orders"),
  payments = db.collection("transactions");
export async function databaseStatus() {
  try {
    await db.command({ ping: 1 });
    return "connected";
  } catch {
    return "unavailable";
  }
}
export async function indexes() {
  await users.createIndex(
    { email: 1 },
    { unique: true, name: "users_email_uidx" },
  );
  await items.createIndex({ vendorId: 1, status: 1 });
  await items.createIndex({ status: 1, category: 1, price: 1 });
  await orders.createIndex({ vendorId: 1, status: 1 });
  await orders.createIndex(
    { customerId: 1, itemId: 1, deliveryDate: 1 },
    {
      unique: true,
      partialFilterExpression: { status: { $in: ["pending", "accepted"] } },
    },
  );
  await payments.createIndex({ invoice: 1 }, { unique: true, sparse: true });
  await payments.createIndex({ vendorId: 1, createdAt: -1 });
}
