"use strict";

const adminService = require("../services/Admin.service");
const securityEventService = require("../services/SecurityEvent.service");

const listSecurityEvents = async (req, res) => {
  const windows = { "24h": 24, "7d": 24 * 7, "30d": 24 * 30 };
  const windowKey = typeof req.query.window === "string" ? req.query.window : "24h";
  const eventType = typeof req.query.type === "string" ? req.query.type : "";
  if (!Object.prototype.hasOwnProperty.call(windows, windowKey)
    || (eventType && !securityEventService.EVENT_TYPES.has(eventType))) {
    return res.status(400).json({ error: true, message: "Filtros de monitoramento inválidos." });
  }

  try {
    return res.status(200).json({
      error: false,
      window: windowKey,
      retentionDays: securityEventService.RETENTION_DAYS,
      monitoringStatus: {
        status: "operational",
        checkedAt: new Date().toISOString(),
      },
      ...await securityEventService.getEvents({ windowHours: windows[windowKey], eventType }),
    });
  } catch (error) {
    console.error("Security event listing failed:", error.name);
    return res.status(500).json({ error: true, message: "Não foi possível carregar o monitoramento." });
  }
};

const listUsers = async (req, res) => {
  try {
    const rawPage = Number(req.query.page || 1);
    const rawPageSize = Number(req.query.pageSize || 20);
    const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const status = typeof req.query.status === "string" ? req.query.status : "all";

    if (!Number.isInteger(rawPage) || rawPage < 1
      || !Number.isInteger(rawPageSize) || rawPageSize < 1 || rawPageSize > 100
      || query.length > 100
      || !["all", "active", "blocked", "archived"].includes(status)) {
      return res.status(400).json({ error: true, message: "Filtros inválidos." });
    }

    return res.status(200).json({
      error: false,
      ...await adminService.listUsers({
        adminId: req.user.id,
        query,
        status,
        page: rawPage,
        pageSize: rawPageSize,
      }),
    });
  } catch (error) {
    console.error("Admin user listing failed:", error.name);
    return res.status(500).json({ error: true, message: "Não foi possível carregar os usuários." });
  }
};

const editUser = async (req, res) => {
  const targetId = Number(req.params.id);
  if (!Number.isSafeInteger(targetId) || targetId < 1) {
    return res.status(400).json({ error: true, message: "Identificador de usuário inválido." });
  }

  const body = req.body;
  const requiredFields = ["fullname", "username", "email", "isAdmin"];
  const allowedFields = [...requiredFields, "currentPassword"];
  if (!body || typeof body !== "object" || Array.isArray(body)
    || Object.keys(body).some((field) => !allowedFields.includes(field))
    || requiredFields.some((field) => !Object.prototype.hasOwnProperty.call(body, field))
    || requiredFields.slice(0, 3).some((field) => typeof body[field] !== "string")
    || typeof body.isAdmin !== "boolean"
    || (Object.prototype.hasOwnProperty.call(body, "currentPassword")
      && typeof body.currentPassword !== "string")) {
    return res.status(400).json({ error: true, message: "Informe somente nome, usuário, email e função administrativa válidos." });
  }

  try {
    const result = await adminService.editUser(req.user.id, targetId, body);
    if (result.error) {
      const status = result.error === "NOT_FOUND" ? 404
        : result.error === "NOT_AUTHORIZED" ? 403
          : result.error === "REAUTH_REQUIRED" ? 401
            : 400;
      return res.status(status).json({ error: true, message: result.message });
    }

    console.info("Admin user profile or role changed");
    return res.status(200).json({ error: false, user: result.user });
  } catch (error) {
    console.error("Admin user edit failed:", error.name);
    return res.status(500).json({ error: true, message: "Não foi possível atualizar o usuário." });
  }
};

const setUserBlocked = (blocked) => async (req, res) => {
  const targetId = Number(req.params.id);
  if (!Number.isSafeInteger(targetId) || targetId < 1) {
    return res.status(400).json({ error: true, message: "Identificador de usuário inválido." });
  }

  try {
    const result = await adminService.setUserBlocked(req.user.id, targetId, blocked);
    if (result.error) {
      const status = result.error === "NOT_FOUND" ? 404 : 400;
      return res.status(status).json({ error: true, message: result.message });
    }

    console.info("Admin account status changed", { blocked });
    return res.status(200).json({ error: false, user: result.user });
  } catch (error) {
    console.error("Admin account status update failed:", error.name);
    return res.status(500).json({ error: true, message: "Não foi possível alterar o status da conta." });
  }
};

const generateRecoveryCode = async (req, res) => {
  const targetId = Number(req.params.id);
  if (!Number.isSafeInteger(targetId) || targetId < 1) {
    return res.status(400).json({ error: true, message: "Identificador de usuário inválido." });
  }

  try {
    const result = await adminService.generateRecoveryCode(req.user.id, targetId);
    if (result.error) {
      return res.status(result.error === "NOT_FOUND" ? 404 : 400)
        .json({ error: true, message: result.message });
    }

    console.info("Admin generated account recovery code");
    return res.status(200).json({
      error: false,
      user: result.user,
      recoveryCode: result.recoveryCode,
      expiresAt: result.expiresAt,
    });
  } catch (error) {
    console.error("Admin recovery code generation failed:", error.name);
    return res.status(500).json({ error: true, message: "Não foi possível redefinir o acesso." });
  }
};

const archiveUser = async (req, res) => {
  const targetId = Number(req.params.id);
  if (!Number.isSafeInteger(targetId) || targetId < 1) {
    return res.status(400).json({ error: true, message: "Identificador de usuário inválido." });
  }

  try {
    const result = await adminService.archiveUser(req.user.id, targetId);
    if (result.error) {
      const status = result.error === "NOT_FOUND" ? 404 : 400;
      return res.status(status).json({ error: true, message: result.message });
    }

    console.info("Admin archived an account");
    return res.status(200).json({ error: false, user: result.user });
  } catch (error) {
    console.error("Admin account archive failed:", error.name);
    return res.status(500).json({ error: true, message: "Não foi possível arquivar a conta." });
  }
};

const restoreUser = async (req, res) => {
  const targetId = Number(req.params.id);
  if (!Number.isSafeInteger(targetId) || targetId < 1) {
    return res.status(400).json({ error: true, message: "Identificador de usuário inválido." });
  }

  try {
    const result = await adminService.restoreUser(req.user.id, targetId);
    if (result.error) {
      const status = result.error === "NOT_ARCHIVED" ? 404 : 400;
      return res.status(status).json({ error: true, message: result.message });
    }

    console.info("Admin restored an archived account");
    return res.status(200).json({ error: false, user: result.user });
  } catch (error) {
    console.error("Admin account restore failed:", error.name);
    return res.status(500).json({ error: true, message: "Não foi possível restaurar a conta." });
  }
};

module.exports = {
  archiveUser,
  editUser,
  generateRecoveryCode,
  listSecurityEvents,
  listUsers,
  restoreUser,
  setUserBlocked,
};
