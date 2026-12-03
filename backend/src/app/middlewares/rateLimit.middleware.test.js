"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createRateLimiter } = require("./rateLimit.middleware");
const { SecurityEvent } = require("../../models");

test("rate limiter blocks requests after configured threshold and persists a security signal", async () => {
  const originals = { create: SecurityEvent.create, destroy: SecurityEvent.destroy };
  const events = [];
  SecurityEvent.create = async (event) => { events.push(event); };
  SecurityEvent.destroy = async () => 0;
  try {
    const middleware = createRateLimiter({
      limit: 2,
      windowMs: 60_000,
      keyGenerator: (req) => req.ip,
    });
    const makeResponse = () => ({
      statusCode: 200,
      headers: {},
      set(name, value) { this.headers[name] = value; return this; },
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    });

    for (let attempt = 0; attempt < 2; attempt += 1) {
      let continued = false;
      middleware({ ip: "192.0.2.1" }, makeResponse(), () => { continued = true; });
      assert.equal(continued, true);
    }

    const response = makeResponse();
    middleware({ ip: "192.0.2.1" }, response, () => assert.fail("Request should be rate limited."));
    assert.equal(response.statusCode, 429);
    assert.ok(Number(response.headers["Retry-After"]) > 0);
    const repeatedBlockedResponse = makeResponse();
    middleware({ ip: "192.0.2.1" }, repeatedBlockedResponse, () => {
      assert.fail("Repeated request should remain rate limited.");
    });
    assert.equal(repeatedBlockedResponse.statusCode, 429);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(events.length, 1);
    assert.equal(events[0].eventType, "rate_limit_block");
    assert.equal(events[0].source, "rate_limit");
  } finally {
    SecurityEvent.create = originals.create;
    SecurityEvent.destroy = originals.destroy;
  }
});
