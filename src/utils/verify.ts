import { jwtVerify, createLocalJWKSet, JSONWebKeySet } from "jose";
import { env } from "../config/env";
export function verify(token: string, keys: JSONWebKeySet) {
  return jwtVerify(token, createLocalJWKSet(keys), {
    issuer: env.origin,
    audience: env.origin,
    algorithms: ["EdDSA"],
    requiredClaims: ["exp", "sub"],
  });
}
