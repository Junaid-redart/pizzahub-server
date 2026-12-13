import { users, client } from "./services/database";
import { id } from "./validations/menu";
import { z } from "zod";
async function promote() {
  const email = z.email().parse(process.env.ADMIN_EMAIL).toLowerCase();
  const result = await users.updateOne(
    {
      _id: id(process.env.ADMIN_USER_ID),
      email,
      role: "customer",
      onboarding: false,
      isBlocked: false,
    },
    { $set: { role: "admin" } },
  );
  console.log(
    result.modifiedCount ? "Promoted trusted account" : "No eligible account",
  );
}
promote()
  .catch(() => console.error("Check ADMIN_EMAIL and database"))
  .finally(() => client.close());
