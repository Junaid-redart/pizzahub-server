import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { jwt } from "better-auth/plugins";
import { db, client } from "../services/database";
import { env } from "./env";
import { randomBytes } from "node:crypto";
const {
  GOOGLE_CLIENT_ID: clientId,
  GOOGLE_CLIENT_SECRET: clientSecret,
  BETTER_AUTH_SECRET: secret,
} = process.env;
if ((!secret || secret.length < 32) && process.env.NODE_ENV === "production")
  throw Error("Set BETTER_AUTH_SECRET");
if (secret && secret.length < 32)
  throw Error("Use at least 32 random characters for BETTER_AUTH_SECRET");
if (!secret)
  console.warn(
    "Development only: ephemeral auth secret. Configure BETTER_AUTH_SECRET for persistence.",
  );
export const auth = betterAuth({
  database: mongodbAdapter(db, { client }),
  baseURL: env.origin,
  trustedOrigins: [env.origin],
  secret: secret || randomBytes(48).toString("hex"),
  logger: { disabled: true },
  user: {
    modelName: "users",
    additionalFields: {
      role: { type: "string", input: false, defaultValue: "customer" },
      onboarding: { type: "boolean", input: false, defaultValue: true },
      isBlocked: { type: "boolean", input: false, defaultValue: false },
      subscriptionPlan: { type: "string", input: false, defaultValue: "free" },
    },
  },
  emailAndPassword: { enabled: true, minPasswordLength: 6 },
  socialProviders:
    clientId && clientSecret
      ? {
          google: {
            clientId,
            clientSecret,
            // Both localhost ports share the session cookie. Production uses the proxy.
            redirectURI: env.origin === "http://localhost:3000"
              ? `http://localhost:${env.port}/api/auth/callback/google`
              : undefined,
          },
        }
      : {},
  plugins: [
    jwt({
      jwt: {
        issuer: env.origin,
        audience: env.origin,
        expirationTime: "5m",
        definePayload: ({ session }) => ({ sid: session.id }),
      },
    }),
  ],
});
