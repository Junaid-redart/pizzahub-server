const { MongoMemoryReplSet } = require("mongodb-memory-server-core");
MongoMemoryReplSet.create({
  replSet: { count: 1 },
  instanceOpts: [{ ip: "127.0.0.1", launchTimeout: 60000 }],
})
  .then((local) => {
    process.env.MONGODB_URI = local.getUri();
    process.env.BETTER_AUTH_SECRET = require("node:crypto")
      .randomBytes(48)
      .toString("hex");
    const assert = require("node:assert/strict");
    process.env.NODE_ENV = "test";
    process.env.CLIENT_ORIGIN = "http://localhost:3000";
    const sandbox = process.env.STRIPE_SANDBOX_TEST === "1";
    if (!sandbox) process.env.STRIPE_PRICE_ID = randomBytesForTest();
    function randomBytesForTest() {
      return require("node:crypto").randomBytes(8).toString("hex");
    }
    const { app } = require("./dist/index");
    const {
      db,
      client,
      indexes,
      users,
      items,
    } = require("./dist/services/database");
    const { randomBytes } = require("node:crypto");
    const server = app.listen(0, "127.0.0.1");
    async function run() {
      assert.equal(client.options.hosts[0].host, "127.0.0.1");
      await indexes();
      const password = randomBytes(20).toString("hex") + "Aa";
      async function actor(role) {
        let cookie = "";
        const email = randomBytes(10).toString("hex") + "@example.invalid";
        async function call(
          url,
          body,
          status = 200,
          method = body ? "POST" : "GET",
          headers = {},
        ) {
          const r = await fetch(
            "http://127.0.0.1:" + server.address().port + "/api/" + url,
            {
              method,
              headers: {
                origin: process.env.CLIENT_ORIGIN,
                ...(body instanceof FormData
                  ? {}
                  : { "content-type": "application/json" }),
                cookie,
                ...headers,
              },
              body:
                body instanceof FormData ? body : body && JSON.stringify(body),
            },
          );
          const data = await r.json().catch(() => ({}));
          if (r.status !== status)
            throw Error(
              url +
                " expected " +
                status +
                " received " +
                r.status +
                " " +
                (data.code || ""),
            );
          if (r.headers.getSetCookie().length)
            cookie = r.headers
              .getSetCookie()
              .map((x) => x.split(";")[0])
              .join("; ");
          return data;
        }
        await call("me", null, 401);
        const info = { name: "Test " + role, email, password };
        await call("auth/sign-up/email", { ...info, password: "weak" }, 422);
        await call("auth/sign-up/email", { ...info, role: "admin" }, 422);
        await call("auth/sign-up/email", info);
        await call("onboard", { role: "admin" }, 422);
        await call("onboard", { role: role === "admin" ? "customer" : role });
        await call("onboard", { role: "vendor" }, 409);
        if (role === "admin")
          await users.updateOne({ email }, { $set: { role } });
        await call(
          "profile",
          { subscriptionPlan: "premium", name: "Test" },
          422,
          "PATCH",
        );
        await call("me", null, 401, "GET", { authorization: "Bearer bogus" });
        await call("auth/sign-out", {});
        await call("me", null, 401);
        await call("auth/sign-in/email", { email, password });
        const me = await call("me");
        assert.equal(me.role, role);
        console.log(role, "session verified");
        return { call, me };
      }
      const v = await actor("vendor"),
        c = await actor("customer"),
        a = await actor("admin");
      const { ObjectId } = require("mongodb");
      const created = [];
      const form = new FormData();
      for (const [key, value] of Object.entries({
        itemName: "Sample pizza",
        category: "Classic Pizzas",
        price: "120",
        description: "Tomato and basil",
        location: "Dhaka",
      }))
        form.set(key, value);
      await v.call("items", form, 422);
      form.set(
        "images",
        new Blob(["invalid"], { type: "image/png" }),
        "bad.png",
      );
      await v.call("items", form, 422);
      if (process.env.UPLOAD_TEST_FILE) {
        const bytes = require("node:fs").readFileSync(
          process.env.UPLOAD_TEST_FILE,
        );
        form.set(
          "images",
          new Blob([bytes], { type: "image/png" }),
          "sample.png",
        );
        const { insertedId } = await v.call("items", form, 201);
        assert.equal((await v.call("items"))[0].status, "pending");
        assert.equal((await c.call("menu")).length, 0);
        await v.call("items/" + insertedId, { available: true }, 409, "PATCH");
        form.delete("images");
        await v.call("items/" + insertedId, form, 200, "PUT");
        await v.call("items/" + insertedId, {}, 200, "DELETE");
        console.log("Authenticated ImgBB submission passed");
      }
      for (let i = 0; i < 4; i++) {
        const item = await items.insertOne({
          vendorId: new ObjectId(v.me._id),
          itemName: "Roma " + i,
          price: 10 - i,
          category: "Classic Pizzas",
          location: "Dhaka",
          images: ["demo"],
          status: "pending",
          available: false,
          createdAt: new Date(),
        });
        created.push(item.insertedId.toString());
      }
      for (const [i, key] of created.entries())
        await a.call(
          "review/" + key,
          { status: "approved" },
          i === 3 ? 409 : 200,
          "PATCH",
        );
      assert.equal(
        (await c.call("menu?q=roma&location=dhaka&sort=price_asc"))[0].price,
        8,
      );
      await c.call("items", null, 403);
      await c.call("menu/invalid", null, 422);
      const body = {
        itemId: created[0],
        deliveryDate: "2099-01-01",
        deliveryAddress: "Test address",
        message: "",
      };
      await v.call("orders", body, 403);
      for (const status of ["cancelled", "rejected", "accepted"]) {
        const { insertedId } = await c.call("orders", body, 201);
        await c.call("orders", body, 409);
        const path = "orders/" + insertedId;
        await (status === "cancelled" ? c : v).call(
          path,
          { status },
          200,
          "PATCH",
        );
        await c.call(path, { status: "cancelled" }, 409, "PATCH");
        assert.equal((await c.call(path)).history.length, 2);
      }
      await c.call("checkout", {}, 403);
      await a.call("transactions");
      await v.call("transactions", null, 403);
      await a.call("transactions", {}, 404, "PATCH");
      await c.call("users", null, 403);
      assert.equal((await a.call("stats")).Users, 3);
      assert.equal((await v.call("stats")).Active, 3);
      assert.equal((await c.call("stats")).Orders, 3);
      await v.call("items/" + created[0], { available: false }, 200, "PATCH");
      await a.call(
        "review/" + created[3],
        { status: "approved" },
        200,
        "PATCH",
      );
      await v.call("items/" + created[0], { available: true }, 409, "PATCH");
      await a.call(
        "review/" + created[3],
        { status: "rejected" },
        200,
        "PATCH",
      );
      assert.equal(
        (await c.call("menu?category=Classic%20Pizzas&sort=price_desc")).length,
        2,
      );
      const other = await actor("vendor");
      await other.call("items/" + created[0], {}, 404, "DELETE");
      const first = (await c.call("orders"))[0];
      await other.call(
        "orders/" + first._id,
        { status: "accepted" },
        404,
        "PATCH",
      );
      await users.updateOne(
        { _id: new ObjectId(other.me._id) },
        { $set: { isBlocked: true } },
      );
      await other.call("me", null, 403);
      if (sandbox) {
        await c.call("stripe/webhook", {}, 400);
        await require("./sandbox.test.cjs")(v);
      } else {
        process.env.STRIPE_SECRET_KEY =
          "sk_test_" + randomBytes(20).toString("hex");

        process.env.STRIPE_WEBHOOK_SECRET = randomBytes(32).toString("hex");
        await c.call("stripe/webhook", {}, 400);
        await require("./billing.test.cjs")(v);
      }
      const { SignJWT, generateKeyPair, exportJWK } = require("jose");
      const { verify } = require("./dist/utils/verify");
      const pair = await generateKeyPair("EdDSA");
      const keys = { keys: [await exportJWK(pair.publicKey)] };
      const expired = await new SignJWT({ sid: "test" })
        .setProtectedHeader({ alg: "EdDSA" })
        .setAudience(process.env.CLIENT_ORIGIN)
        .setIssuer(process.env.CLIENT_ORIGIN)
        .setSubject("test")
        .setExpirationTime(1)
        .sign(pair.privateKey);
      await assert.rejects(verify(expired, keys), { code: "ERR_JWT_EXPIRED" });
      const active = await items.findOne({ status: "approved" });
      const payload = {
        ...body,
        itemId: active._id.toString(),
        deliveryDate: "2099-02-01",
      };
      const sends = await Promise.allSettled([
        c.call("orders", payload, 201),
        c.call("orders", payload, 201),
      ]);
      assert.equal(sends.filter((r) => r.status === "fulfilled").length, 1);
      assert.ok(sends.some((r) => r.reason?.message.includes("409")));
      await users.updateOne(
        { _id: new ObjectId(v.me._id) },
        {
          $set: {
            subscriptionPlan: "premium",
            subscriptionExpiresAt: new Date(Date.now() + 60000),
          },
        },
      );
      for (const key of created)
        await a.call("review/" + key, { status: "approved" }, 200, "PATCH");
      assert.equal((await v.call("stats")).Active, 4);
      await users.updateOne(
        { _id: new ObjectId(v.me._id) },
        { $set: { subscriptionExpiresAt: new Date(1) } },
      );
      assert.equal((await v.call("stats")).Active, 3);
      console.log("Expiry, concurrency and downgrade verified");
    }
    run()
      .then(() => console.log("PASS"))
      .catch((e) => {
        console.error(
          e.message.startsWith("auth/") || e.message.includes(" expected ")
            ? e.message
            : e.name + " " + e.code + " " + e.codeName,
        );
        process.exitCode = 1;
      })
      .finally(async () => {
        server.close();
        await client.close();
        await local.stop();
      });
  })
  .catch((e) => {
    console.log(e.name);
    process.exitCode = 1;
  });
