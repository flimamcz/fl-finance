"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { SecurityEvent } = require("../../models");
const service = require("./SecurityEvent.service");

test("security events persist allowlisted metadata and keyed client-IP hashes", async () => {
  const originals = { create: SecurityEvent.create, destroy: SecurityEvent.destroy };
  const inserted = [];
  SecurityEvent.create = async (event) => { inserted.push(event); };
  SecurityEvent.destroy = async () => 0;
  const oldSecret = process.env.SECURITY_EVENT_HASH_SECRET;
  process.env.SECURITY_EVENT_HASH_SECRET = "test-only-hash-secret";
  try {
    await service.recordEvent({
      req: {
        ip: "203.0.113.17",
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.55" },
        body: { password: "must-not-be-persisted", credential: "must-not-be-persisted" },
        socket: { localPort: 5000, remotePort: 43122 },
      },
      eventType: "password_login_failure",
      severity: "warning",
      source: "password",
    });

    assert.equal(inserted.length, 1);
    assert.deepEqual(Object.keys(inserted[0]).sort(), [
      "clientIp",
      "clientIpHash",
      "createdAt",
      "eventType",
      "localPort",
      "pathSignature",
      "remotePort",
      "requestMethod",
      "requestPath",
      "requestPathHash",
      "responseStatus",
      "severity",
      "source",
      "userAgent",
    ]);
    assert.equal(inserted[0].eventType, "password_login_failure");
    assert.equal(inserted[0].requestMethod, "POST");
    assert.equal(inserted[0].localPort, 5000);
    assert.equal(inserted[0].remotePort, 43122);
    assert.equal(inserted[0].pathSignature, null);
    assert.equal(inserted[0].clientIp, "203.0.113.17");
    assert.equal(
      inserted[0].clientIpHash,
      crypto.createHmac("sha256", "test-only-hash-secret").update("203.0.113.17").digest("hex"),
    );
    assert.equal(JSON.stringify(inserted[0]).includes("203.0.113.17"), true);
    assert.equal(JSON.stringify(inserted[0]).includes("must-not-be-persisted"), false);
  } finally {
    SecurityEvent.create = originals.create;
    SecurityEvent.destroy = originals.destroy;
    if (oldSecret === undefined) delete process.env.SECURITY_EVENT_HASH_SECRET;
    else process.env.SECURITY_EVENT_HASH_SECRET = oldSecret;
  }
});

test("server error signals store request route and status without query parameters", async () => {
  const originals = { create: SecurityEvent.create, destroy: SecurityEvent.destroy };
  const inserted = [];
  SecurityEvent.create = async (event) => { inserted.push(event); };
  SecurityEvent.destroy = async () => 0;
  try {
    await service.recordEvent({
      req: {
        ip: "203.0.113.20",
        method: "POST",
        path: "/private/customer-data",
        originalUrl: "/private/customer-data?token=must-not-be-recorded",
      },
      eventType: "http_server_error",
      severity: "high",
      source: "http",
      responseStatus: 500,
    });

    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].eventType, "http_server_error");
    assert.equal(inserted[0].severity, "high");
    assert.equal(inserted[0].clientIp, "203.0.113.20");
    assert.equal(inserted[0].requestPath, "/private/customer-data");
    assert.equal(inserted[0].responseStatus, 500);
    assert.equal(JSON.stringify(inserted[0]).includes("token=must-not-be-recorded"), false);
  } finally {
    SecurityEvent.create = originals.create;
    SecurityEvent.destroy = originals.destroy;
  }
});

test("HTTP request events retain IP, route, method, ports and user agent but omit query data", async () => {
  const originals = { create: SecurityEvent.create, destroy: SecurityEvent.destroy };
  const inserted = [];
  SecurityEvent.create = async (event) => { inserted.push(event); };
  SecurityEvent.destroy = async () => 0;
  try {
    await service.recordEvent({
      req: {
        ip: "2001:db8::1",
        method: "GET",
        path: "/transactions",
        originalUrl: "/transactions?session=do-not-log",
        headers: { "user-agent": "FinanceDashboard/1.0" },
        socket: { localPort: 10000, remotePort: 54321 },
      },
      eventType: "http_request",
      severity: "info",
      source: "http",
      responseStatus: 200,
    });

    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].clientIp, "2001:db8::1");
    assert.equal(inserted[0].requestPath, "/transactions");
    assert.equal(inserted[0].requestMethod, "GET");
    assert.equal(inserted[0].responseStatus, 200);
    assert.equal(inserted[0].localPort, 10000);
    assert.equal(inserted[0].remotePort, 54321);
    assert.equal(inserted[0].userAgent, "FinanceDashboard/1.0");
    assert.equal(JSON.stringify(inserted[0]).includes("session=do-not-log"), false);
  } finally {
    SecurityEvent.create = originals.create;
    SecurityEvent.destroy = originals.destroy;
  }
});

test("directory scan detection triggers after distinct missing paths and stores the route for admin review", async () => {
  const originals = {
    create: SecurityEvent.create,
    count: SecurityEvent.count,
    destroy: SecurityEvent.destroy,
  };
  const inserted = [];
  let distinctPaths = 0;
  SecurityEvent.create = async (event) => { inserted.push(event); };
  SecurityEvent.count = async (options) => {
    assert.deepEqual(options.where.eventType, "route_not_found");
    assert.equal(options.where.clientIpHash, service.hashClientIp("203.0.113.31"));
    assert.equal(options.distinct, true);
    distinctPaths += 1;
    return distinctPaths;
  };
  SecurityEvent.destroy = async () => 0;
  const oldSecret = process.env.SECURITY_EVENT_HASH_SECRET;
  process.env.SECURITY_EVENT_HASH_SECRET = "test-directory-scan-secret";
  try {
    for (let index = 0; index < 12; index += 1) {
      await service.recordEvent({
        req: {
          ip: "203.0.113.31",
          method: "GET",
          path: `/wp-content/plugins/probe-${index}`,
        },
        eventType: "route_not_found",
        severity: "info",
        source: "http",
        pathSignature: "unmatched_route",
      });
    }

    const notFoundEvents = inserted.filter(({ eventType }) => eventType === "route_not_found");
    const alerts = inserted.filter(({ eventType }) => eventType === "directory_scan_detected");
    assert.equal(notFoundEvents.length, 12);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].severity, "high");
    assert.equal(alerts[0].pathSignature, "directory_enumeration");
    assert.equal(notFoundEvents.every(({ requestPathHash }) => /^[a-f0-9]{64}$/.test(requestPathHash)), true);
    assert.equal(notFoundEvents[0].requestPath, "/wp-content/plugins/probe-0");
    assert.equal(alerts[0].requestPath, "/wp-content/plugins/probe-11");
  } finally {
    SecurityEvent.create = originals.create;
    SecurityEvent.count = originals.count;
    SecurityEvent.destroy = originals.destroy;
    if (oldSecret === undefined) delete process.env.SECURITY_EVENT_HASH_SECRET;
    else process.env.SECURITY_EVENT_HASH_SECRET = oldSecret;
  }
});

test("event reads aggregate counts and exclude the correlation hash", async () => {
  const originals = { findAll: SecurityEvent.findAll, destroy: SecurityEvent.destroy };
  let call = 0;
  SecurityEvent.destroy = async () => 0;
  SecurityEvent.findAll = async (options) => {
    call += 1;
    if (call === 1) {
      assert.deepEqual(options.attributes, [
        "id",
        "eventType",
        "severity",
        "source",
        "clientIp",
        "requestMethod",
        "requestPath",
        "responseStatus",
        "userAgent",
        "pathSignature",
        "localPort",
        "remotePort",
        "createdAt",
      ]);
      assert.equal(options.limit, 100);
      return [{ id: 7, eventType: "rate_limit_block", severity: "high", source: "rate_limit" }];
    }
    if (call === 2) return [{ eventType: "rate_limit_block", count: "3" }];
    return [{ severity: "high", count: "3" }];
  };
  try {
    const result = await service.getEvents({ windowHours: 24, eventType: "rate_limit_block" });
    assert.equal(result.summary.total, 3);
    assert.equal(result.summary.rateLimited, 3);
    assert.equal(result.summary.highSeverity, 3);
    assert.equal("clientIpHash" in result.events[0], false);
  } finally {
    SecurityEvent.findAll = originals.findAll;
    SecurityEvent.destroy = originals.destroy;
  }
});

test("event summaries include server errors observed by the Express API", async () => {
  const originals = { findAll: SecurityEvent.findAll, destroy: SecurityEvent.destroy };
  let call = 0;
  SecurityEvent.destroy = async () => 0;
  SecurityEvent.findAll = async () => {
    call += 1;
    if (call === 1) return [];
    if (call === 2) return [
      { eventType: "http_server_error", count: "2" },
      { eventType: "directory_scan_detected", count: "1" },
    ];
    return [{ severity: "high", count: "2" }];
  };
  try {
    const result = await service.getEvents({ windowHours: 24, eventType: "" });
    assert.equal(result.summary.serverErrors, 2);
    assert.equal(result.summary.directoryScans, 1);
    assert.equal(result.summary.highSeverity, 2);
  } finally {
    SecurityEvent.findAll = originals.findAll;
    SecurityEvent.destroy = originals.destroy;
  }
});

test("HTTP request inspection classifies common probing signatures without retaining raw paths", () => {
  assert.deepEqual(service.inspectRequest({ path: "/.env", method: "GET" }), {
    eventType: "http_probe",
    severity: "warning",
    pathSignature: "environment_file",
  });
  assert.deepEqual(service.inspectRequest({ path: "/../../etc/passwd", method: "GET" }), {
    eventType: "http_probe",
    severity: "high",
    pathSignature: "path_traversal",
  });
  assert.deepEqual(service.inspectRequest({ path: "/private", method: "TRACE" }), {
    eventType: "unexpected_http_method",
    severity: "warning",
    pathSignature: null,
  });
  assert.equal(service.inspectRequest({ path: "/health", method: "GET" }), null);
});
