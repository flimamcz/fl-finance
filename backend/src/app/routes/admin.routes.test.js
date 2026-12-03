"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const router = require("./admin.routes");

test("security monitoring endpoint is behind authentication and admin authorization", () => {
  const routeIndex = router.stack.findIndex(
    (layer) => layer.route?.path === "/security/events" && layer.route.methods.get,
  );
  assert.notEqual(routeIndex, -1);
  const guards = router.stack.slice(0, routeIndex).map((layer) => layer.name);
  assert.ok(guards.includes("authenticate"));
  assert.ok(guards.includes("requireAdmin"));
});
