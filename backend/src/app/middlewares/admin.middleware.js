"use strict";

const { recordEvent } = require("../services/SecurityEvent.service");

const requireAdmin = (req, res, next) => {
  if (!req.user?.isAdmin) {
    void recordEvent({ req, eventType: "authorization_denied", severity: "high", source: "authorization" });
    return res.status(403).json({
      error: true,
      message: "Acesso restrito a administradores.",
    });
  }
  return next();
};

module.exports = { requireAdmin };
