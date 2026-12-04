"use strict";

const crypto = require("crypto");
const { isIP } = require("net");
const { Op } = require("sequelize");
const { SecurityEvent } = require("../../models");

const RETENTION_DAYS = 30;
const RETENTION_MS = RETENTION_DAYS * 24 * 60 * 60 * 1000;
const EVENT_TYPES = new Set([
  "password_login_success",
  "password_login_failure",
  "google_login_success",
  "google_login_failure",
  "session_verification_failure",
  "authorization_denied",
  "rate_limit_block",
  "http_request",
  "directory_scan_detected",
  "http_server_error",
  "http_probe",
  "route_not_found",
  "unexpected_http_method",
  "origin_rejected",
]);
const SEVERITIES = new Set(["info", "warning", "high"]);
const SOURCES = new Set(["password", "google", "session", "authorization", "rate_limit", "http"]);
const PATH_SIGNATURES = new Set([
  "environment_file",
  "git_metadata",
  "cms_endpoint",
  "database_admin_tool",
  "server_diagnostic",
  "path_traversal",
  "directory_enumeration",
  "unmatched_route",
]);
const ALLOWED_HTTP_METHODS = new Set([
  "GET",
  "HEAD",
  "OPTIONS",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);
const unusualRequestKeys = new Map();
const UNUSUAL_REQUEST_WINDOW_MS = 5 * 60 * 1000;
const DIRECTORY_SCAN_WINDOW_MS = 60 * 1000;
const DIRECTORY_SCAN_THRESHOLD = 12;
let lastPrunedAt = 0;

const hashClientIp = (ip) => {
  if (typeof ip !== "string" || !ip || ip === "unknown") return null;
  const secret = process.env.SECURITY_EVENT_HASH_SECRET || process.env.JWT_SECRET;
  if (!secret) return null;
  return crypto.createHmac("sha256", secret).update(ip).digest("hex");
};

const hashRequestPath = (requestPath) => {
  if (typeof requestPath !== "string" || !requestPath) return null;
  const secret = process.env.SECURITY_EVENT_HASH_SECRET || process.env.JWT_SECRET;
  if (!secret) return null;
  return crypto.createHmac("sha256", secret)
    .update(`request-path:${requestPath.toLowerCase()}`)
    .digest("hex");
};

const getClientIp = (ip) => (
  typeof ip === "string" && isIP(ip) ? ip.slice(0, 45) : null
);

const getPort = (port) => (
  Number.isInteger(port) && port > 0 && port <= 65535 ? port : null
);

const getPathSignature = (requestPath) => {
  if (typeof requestPath !== "string") return null;
  const path = requestPath.toLowerCase();
  if (/\/\.env(?:[./]|$)/.test(path)) return "environment_file";
  if (/\/\.git(?:[./]|$)|\/\.svn(?:[./]|$)/.test(path)) return "git_metadata";
  if (/\/(?:wp-admin|wp-login\.php|xmlrpc\.php)(?:\/|$)/.test(path)) return "cms_endpoint";
  if (/\/(?:phpmyadmin|adminer)(?:\/|$)/.test(path)) return "database_admin_tool";
  if (/\/(?:server-status|actuator)(?:\/|$)/.test(path)) return "server_diagnostic";
  if (/(?:\.\.|%2e%2e|%252e%252e)/.test(path)) return "path_traversal";
  return null;
};

const inspectRequest = (req) => {
  const pathSignature = getPathSignature(req?.path);
  if (pathSignature) {
    return {
      eventType: "http_probe",
      severity: pathSignature === "path_traversal" ? "high" : "warning",
      pathSignature,
    };
  }

  const method = typeof req?.method === "string" ? req.method.toUpperCase() : "";
  if (method && !ALLOWED_HTTP_METHODS.has(method)) {
    return { eventType: "unexpected_http_method", severity: "warning", pathSignature: null };
  }
  return null;
};

const shouldRecordUnusualRequest = ({
  eventType,
  source,
  clientIpHash,
  requestPathHash,
  pathSignature,
  requestMethod,
}) => {
  if (![
    "http_probe",
    "route_not_found",
    "directory_scan_detected",
    "unexpected_http_method",
    "origin_rejected",
  ].includes(eventType)) {
    return true;
  }
  const now = Date.now();
  const key = [
    eventType,
    source,
    clientIpHash || "unknown",
    requestPathHash || "",
    pathSignature || "",
    requestMethod || "",
  ].join(":");
  const previousAt = unusualRequestKeys.get(key);
  if (previousAt && now - previousAt < UNUSUAL_REQUEST_WINDOW_MS) return false;
  if (unusualRequestKeys.size >= 10000) {
    for (const [storedKey, storedAt] of unusualRequestKeys) {
      if (now - storedAt >= UNUSUAL_REQUEST_WINDOW_MS) unusualRequestKeys.delete(storedKey);
    }
    if (unusualRequestKeys.size >= 10000) {
      unusualRequestKeys.delete(unusualRequestKeys.keys().next().value);
    }
  }
  unusualRequestKeys.set(key, now);
  return true;
};

const pruneExpired = async (force = false) => {
  const now = Date.now();
  if (!force && now - lastPrunedAt < 60 * 60 * 1000) return;
  await SecurityEvent.destroy({ where: { createdAt: { [Op.lt]: new Date(now - RETENTION_MS) } } });
  lastPrunedAt = now;
};

const recordEvent = async ({ req, eventType, severity, source, pathSignature, responseStatus }) => {
  try {
    if (!EVENT_TYPES.has(eventType) || !SEVERITIES.has(severity) || !SOURCES.has(source)) return;
    if (pathSignature && !PATH_SIGNATURES.has(pathSignature)) return;
    const clientIpHash = hashClientIp(req?.ip || req?.socket?.remoteAddress);
    const clientIp = getClientIp(req?.ip || req?.socket?.remoteAddress);
    const requestPathHash = eventType === "route_not_found"
      ? hashRequestPath(req?.path)
      : null;
    const requestPath = typeof req?.path === "string" ? req.path.slice(0, 512) : null;
    const requestMethod = typeof req?.method === "string"
      ? req.method.toUpperCase().slice(0, 10)
      : null;
    const rawUserAgent = req?.get?.("user-agent") || req?.headers?.["user-agent"];
    const userAgent = typeof rawUserAgent === "string" ? rawUserAgent.slice(0, 512) : null;
    const statusCode = Number.isInteger(responseStatus) && responseStatus >= 100 && responseStatus <= 599
      ? responseStatus
      : null;
    if (!shouldRecordUnusualRequest({
      eventType,
      source,
      clientIpHash,
      requestPathHash,
      pathSignature,
      requestMethod,
    })) return;

    await SecurityEvent.create({
      eventType,
      severity,
      source,
      requestMethod,
      requestPath,
      pathSignature: pathSignature || null,
      requestPathHash,
      responseStatus: statusCode,
      clientIp,
      userAgent,
      localPort: getPort(req?.socket?.localPort),
      remotePort: getPort(req?.socket?.remotePort),
      // Express req.ip follows the application's trust-proxy setting; never read X-Forwarded-For directly.
      clientIpHash,
      createdAt: new Date(),
    });

    if (eventType === "route_not_found" && clientIpHash && requestPathHash) {
      const recentPathCount = await SecurityEvent.count({
        where: {
          eventType: "route_not_found",
          clientIpHash,
          requestPathHash: { [Op.ne]: null },
          createdAt: { [Op.gte]: new Date(Date.now() - DIRECTORY_SCAN_WINDOW_MS) },
        },
        distinct: true,
        col: "request_path_hash",
      });

      if (recentPathCount >= DIRECTORY_SCAN_THRESHOLD) {
        await recordEvent({
          req,
          eventType: "directory_scan_detected",
          severity: "high",
          source: "http",
          pathSignature: "directory_enumeration",
        });
      }
    }

    await pruneExpired();
  } catch (error) {
    // Monitoring must not interrupt authentication or an API request.
    console.warn("Security event persistence failed:", error.name);
  }
};

const getEvents = async ({ windowHours, eventType }) => {
  await pruneExpired();
  const where = { createdAt: { [Op.gte]: new Date(Date.now() - windowHours * 60 * 60 * 1000) } };
  if (eventType) where.eventType = eventType;

  const [events, grouped, groupedSeverity] = await Promise.all([
    SecurityEvent.findAll({
      where,
      attributes: [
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
      ],
      order: [["createdAt", "DESC"]],
      limit: 100,
    }),
    SecurityEvent.findAll({
      where,
      attributes: ["eventType", [SecurityEvent.sequelize.fn("COUNT", "*"), "count"]],
      group: ["eventType"],
      raw: true,
    }),
    SecurityEvent.findAll({
      where,
      attributes: ["severity", [SecurityEvent.sequelize.fn("COUNT", "*"), "count"]],
      group: ["severity"],
      raw: true,
    }),
  ]);
  const byType = grouped.reduce((counts, row) => {
    counts[row.eventType] = Number(row.count);
    return counts;
  }, {});
  const total = Object.values(byType).reduce((sum, count) => sum + count, 0);
  const bySeverity = groupedSeverity.reduce((counts, row) => {
    counts[row.severity] = Number(row.count);
    return counts;
  }, {});
  return {
    summary: {
      total,
      failures: (byType.password_login_failure || 0) + (byType.google_login_failure || 0),
      requests: byType.http_request || 0,
      denied: byType.authorization_denied || 0,
      rateLimited: byType.rate_limit_block || 0,
      directoryScans: byType.directory_scan_detected || 0,
      serverErrors: byType.http_server_error || 0,
      httpProbes: byType.http_probe || 0,
      unmatchedRoutes: byType.route_not_found || 0,
      unexpectedMethods: byType.unexpected_http_method || 0,
      rejectedOrigins: byType.origin_rejected || 0,
      highSeverity: bySeverity.high || 0,
      bySeverity,
      byType,
    },
    events,
  };
};

module.exports = {
  EVENT_TYPES,
  PATH_SIGNATURES,
  RETENTION_DAYS,
  getEvents,
  getPathSignature,
  hashClientIp,
  hashRequestPath,
  getClientIp,
  inspectRequest,
  pruneExpired,
  recordEvent,
};
