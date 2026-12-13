const fs = require("node:fs");
const { randomBytes } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const { categories } = require("./dist/validations/menu");
const origin = "http://localhost:3000";
const shops = [
  ["Ember & Basil", "Dhanmondi"],
  ["Crust Club", "Gulshan"],
  ["The Flour Room", "Uttara"],
  ["Stone Oven", "Banani"],
];
const dishes = require("./demo-menu.json");
const localFile = ".env.demo.private.json";
function credentials() {
  if (!fs.existsSync(localFile)) {
    // A missing local file can also mean a restart on another machine.
    assert.ok(process.argv.includes("--fresh"), "Restore the original private file first");
    const records = {};
    for (const key of [
      "examiner",
      "customer",
      "vendor1",
      "vendor2",
      "vendor3",
      "vendor4",
    ]) {
      records[key] = {
        email:
          "pizzahub-" +
          key +
          "-" +
          randomBytes(8).toString("hex") +
          "@example.invalid",
        password: randomBytes(27).toString("base64url") + "aA4!",
      };
    }
    fs.writeFileSync(localFile, JSON.stringify(records, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
  }
  return JSON.parse(fs.readFileSync(localFile, "utf8"));
}
let stage = "startup";
async function actor(key, login, name, businessName) {
  let cookie = "";
  async function call(path, body, method = body ? "POST" : "GET") {
    stage = key + " " + method + " " + path.split("/")[0];
    const form = body instanceof FormData;
    const r = await fetch("http://localhost:5000/api/" + path, {
      method,
      headers: {
        origin,
        cookie,
        ...(form ? {} : { "content-type": "application/json" }),
      },
      body: form ? body : JSON.stringify(body),
      redirect: "manual",
    });
    const set = r.headers.getSetCookie();
    if (set.length) cookie = set.map((v) => v.split(";")[0]).join("; ");
    if (!r.ok) throw Object.assign(Error(), { status: r.status });
    return r.json();
  }
  try {
    await call("auth/sign-in/email", login);
  } catch (e) {
    if (e.status !== 401) throw e;
    await call("auth/sign-up/email", { ...login, name });
  }
  let me = await call("me");
  if (me.onboarding)
    me = await call("onboard", { role: businessName ? "vendor" : "customer" });
  if (key === "examiner" && me.role === "customer") {
    stage = "local promotion";
    execFileSync(process.execPath, ["dist/admin.js"], {
      stdio: "pipe",
      env: { ...process.env, ADMIN_EMAIL: login.email, ADMIN_USER_ID: me._id },
    });
    await call("auth/sign-out", {});
    await call("auth/sign-in/email", login);
    me = await call("me");
  }
  assert.equal(
    me.role,
    key === "examiner" ? "admin" : businessName ? "vendor" : "customer",
  );
  if (businessName && !me.businessName)
    await call("profile", { name, businessName }, "PATCH");
  async function page(path) {
    stage = "page " + path;
    const r = await fetch(origin + path, {
      headers: { cookie },
      redirect: "manual",
    });
    assert.equal(r.status, 200);
    await r.text();
  }
  await page("/dashboard/" + me.role);
  console.log(key, "verified");
  return { call, page, me };
}
async function seed() {
  stage = "explicit local demo setup required";
  assert.ok(process.argv.includes("--apply") && process.env.NODE_ENV !== "production");
  stage = "local health";
  const health = await fetch(origin + "/api/health");
  assert.equal((await health.json()).database, "connected");
  stage = "private account file";
  const accounts = credentials();
  const admin = await actor("examiner", accounts.examiner, "PizzaHub Examiner");
  await admin.call("users");
  await admin.call("transactions");
  const customer = await actor("customer", accounts.customer, "Demo Customer");
  const vendors = [],
    ids = [];
  for (const [index, [shop, location]] of shops.entries()) {
    const key = "vendor" + (index + 1);
    const vendor = await actor(
      key,
      accounts[key],
      "Demo Chef " + (index + 1),
      shop + " · Demo",
    );
    vendors.push(vendor);
    const existing = await vendor.call("items");
    for (const entry of dishes.slice(index * 3, index * 3 + 3)) {
      const { category, itemName, price, description, photos } = entry;
      const prior = existing.find((i) => i.itemName === itemName);
      let itemId = prior?._id;
      if (!prior) {
        const form = new FormData();
        for (const [field, value] of Object.entries({
          category: categories[category],
          itemName,
          price,
          description,
          location,
        }))
          form.set(field, String(value));
        for (const [n, photo] of photos.entries()) {
          stage = "photo " + itemName;
          const url =
            "https://images.unsplash.com/photo-" +
            photo +
            "?w=1000&h=750&fit=crop&fm=jpg&q=82";
          const r = await fetch(url, { signal: AbortSignal.timeout(25000) });
          assert.ok(r.ok);
          form.append(
            "images",
            new Blob([await r.arrayBuffer()], { type: "image/jpeg" }),
            "dish-" + n + ".jpg",
          );
        }
        itemId = (await vendor.call("items", form)).insertedId;
      }
      if (!prior || prior.status === "pending")
        await admin.call("review/" + itemId, { status: "approved" }, "PATCH");
      ids.push(itemId);
      console.log(itemName, prior ? "retained" : "created");
    }
  }
  const catalog = await customer.call("menu");
  const own = catalog.filter((i) => ids.includes(i._id));
  assert.equal(own.length, 12);
  assert.equal(new Set(own.map((i) => i.category)).size, 6);
  const history = await customer.call("orders");
  for (const [n, status] of [
    "pending",
    "accepted",
    "rejected",
    "cancelled",
  ].entries()) {
    const marker = "PizzaHub demo #" + (n + 1);
    let row = history.find((o) => o.message === marker);
    if (!row) {
      const result = await customer.call("orders", {
        itemId: ids[n * 3],
        deliveryAddress: "Demo delivery, Road " + (n + 1) + ", " + shops[n][1],
        deliveryDate: new Date(Date.now() + 86400000 * (n + 2))
          .toISOString()
          .slice(0, 10),
        message: marker,
      });
      row = await customer.call("orders/" + result.insertedId);
    }
    if (row.status === "pending" && status !== "pending")
      await (status === "cancelled" ? customer : vendors[n]).call(
        "orders/" + row._id,
        { status },
        "PATCH",
      );
    const final = await customer.call("orders/" + row._id);
    console.log("order", final.status, final.history.length);
  }
  for (const user of [admin, customer, ...vendors]) {
    await user.call("stats");
    await user.call("auth/sign-out", {});
  }
  console.log("Seed verified");
}
seed().catch((e) => {
  console.error("Stopped at", stage, e.name, e.status || "");
  process.exitCode = 1;
});
