"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { validateRuntimeConfig } = require("./security");
const randomSecret = () => crypto.randomBytes(32).toString("hex");

test("production rejects missing, short, and sample JWT secrets without echoing them", () => {
  const databasePassword = randomSecret();
  const configurations = [
    { JWT_SECRET: "", MYSQL_PASSWORD: databasePassword, FRONTEND_ORIGINS: "https://finance.example" },
    { JWT_SECRET: "short", MYSQL_PASSWORD: databasePassword, FRONTEND_ORIGINS: "https://finance.example" },
    { JWT_SECRET: "password".repeat(4), MYSQL_PASSWORD: databasePassword, FRONTEND_ORIGINS: "https://finance.example" },
    {
      JWT_SECRET: "replace-with-a-unique-random-jwt-secret",
      MYSQL_PASSWORD: databasePassword,
      FRONTEND_ORIGINS: "https://finance.example",
    },
  ];

  for (const configuration of configurations) {
    const errors = validateRuntimeConfig({ NODE_ENV: "production", ...configuration });
    assert.ok(errors.length > 0);
    if (configuration.JWT_SECRET) {
      assert.ok(errors.every((error) => !error.includes(configuration.JWT_SECRET)));
    }
  }
});

test("production accepts a long random-looking secret and exact HTTPS origins", () => {
  const errors = validateRuntimeConfig({
    NODE_ENV: "production",
    JWT_SECRET: randomSecret(),
    MYSQL_PASSWORD: randomSecret(),
    FRONTEND_ORIGINS: "https://finance.example",
  });

  assert.deepEqual(errors, []);
});

test("production rejects reusing the JWT secret for the application database", () => {
  const sharedSecret = randomSecret();
  const errors = validateRuntimeConfig({
    NODE_ENV: "production",
    JWT_SECRET: sharedSecret,
    MYSQL_PASSWORD: sharedSecret,
    FRONTEND_ORIGINS: "https://finance.example",
  });

  assert.ok(errors.some((error) => error.includes("must be different")));
});

test("production rejects wildcard, non-HTTPS, and path-based origins", () => {
  for (const origin of ["*", "http://finance.example", "https://finance.example/app"]) {
    const errors = validateRuntimeConfig({
      NODE_ENV: "production",
      JWT_SECRET: randomSecret(),
      MYSQL_PASSWORD: randomSecret(),
      FRONTEND_ORIGINS: origin,
    });
    assert.ok(errors.some((error) => error.includes("FRONTEND_ORIGINS")));
  }
});
