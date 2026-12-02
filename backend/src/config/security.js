"use strict";

const MIN_JWT_SECRET_BYTES = 32;
const KNOWN_PLACEHOLDERS = new Set([
  "secret",
  "jwt-secret",
  "changeme",
  "change-me",
  "replace-me",
  "your-secret",
  "your-jwt-secret",
  "development-secret",
  "test-secret",
]);

const isPlaceholderSecret = (secret) =>
  KNOWN_PLACEHOLDERS.has(secret.trim().toLowerCase())
  || /^(replace|change|your|example|sample|default|development|test|password|secret|admin|qwerty|123456|abcdef|012345|flfinance|finance|letmein)/i.test(secret.trim())
  || /^(.)\1+$/.test(secret)
  || /(.{1,4})\1{7,}/i.test(secret);

const validateRuntimeConfig = (environment = process.env) => {
  const errors = [];
  const jwtSecret = environment.JWT_SECRET;

  if (typeof jwtSecret !== "string" || !jwtSecret) {
    errors.push("JWT_SECRET must be configured.");
  } else if (environment.NODE_ENV === "production") {
    if (Buffer.byteLength(jwtSecret, "utf8") < MIN_JWT_SECRET_BYTES) {
      errors.push("JWT_SECRET must contain at least 32 random bytes in production.");
    }
    if (isPlaceholderSecret(jwtSecret)) {
      errors.push("JWT_SECRET must not be an example or predictable value in production.");
    }

    const databasePassword = environment.MYSQL_PASSWORD;
    if (typeof databasePassword !== "string" || !databasePassword) {
      errors.push("MYSQL_PASSWORD must be configured for the application database user.");
    } else if (Buffer.byteLength(databasePassword, "utf8") < MIN_JWT_SECRET_BYTES
      || isPlaceholderSecret(databasePassword)) {
      errors.push("MYSQL_PASSWORD must be a unique random value of at least 32 bytes in production.");
    }
    if (typeof databasePassword === "string" && databasePassword === jwtSecret) {
      errors.push("JWT_SECRET and MYSQL_PASSWORD must be different values.");
    }
  }

  if (environment.NODE_ENV === "production") {
    if (environment.AUTH_COOKIE_SAME_SITE
      && !["lax", "strict", "none"].includes(environment.AUTH_COOKIE_SAME_SITE.toLowerCase())) {
      errors.push("AUTH_COOKIE_SAME_SITE must be Lax, Strict, or None.");
    }

    const origins = String(environment.FRONTEND_ORIGINS || "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);

    if (origins.length === 0) {
      errors.push("FRONTEND_ORIGINS must contain the exact production frontend origin.");
    }

    for (const origin of origins) {
      try {
        const parsedOrigin = new URL(origin);
        if (parsedOrigin.protocol !== "https:" || parsedOrigin.origin !== origin) {
          errors.push("FRONTEND_ORIGINS must contain exact HTTPS origins only.");
          break;
        }
      } catch {
        errors.push("FRONTEND_ORIGINS must contain exact HTTPS origins only.");
        break;
      }
    }
  }

  return errors;
};

module.exports = { MIN_JWT_SECRET_BYTES, isPlaceholderSecret, validateRuntimeConfig };
