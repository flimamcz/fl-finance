// src/app/controllers/Auth.controller.js
const authService = require('../services/Auth.service');
const jwt = require("jsonwebtoken");
const { recordEvent } = require("../services/SecurityEvent.service");
const { clearAuthCookies, csrfCookieName, getCookie, sessionCookieName, setAuthCookies } =
  require("../services/AuthCookie.service");

const forgotPassword = async (req, res) => {
  const email = req.body?.email;
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: true, message: "Informe um email válido." });
  }
  return res.status(200).json({
    error: false,
    message: "Se a conta existir, use o código de recuperação salvo ao criar a conta.",
  });
};

const resetPassword = async (req, res) => {
  const { email, code, newPassword } = req.body || {};
  if (typeof email !== "string" || typeof code !== "string" || typeof newPassword !== "string"
    || !email.trim() || !code || !newPassword) {
    return res.status(400).json({ error: true, message: "Email, código e nova senha são obrigatórios." });
  }
  if (!/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: true, message: "O código de recuperação é inválido." });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: true, message: "A nova senha deve ter pelo menos 6 caracteres." });
  }

  try {
    const result = await authService.resetPassword(email.toLowerCase().trim(), code, newPassword);
    if (result.error) return res.status(400).json({ error: true, message: "Email ou código de recuperação inválidos." });
    return res.status(200).json({
      error: false,
      message: result.message,
      recoveryCode: result.recoveryCode,
    });
  } catch (error) {
    console.error("Password recovery request failed:", error.name);
    return res.status(500).json({ error: true, message: "Não foi possível redefinir a senha." });
  }
};

const login = async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    const { identifier, username, email, password, rememberMe } = req.body;
    const loginIdentifier = identifier || username || email;
    
    if (!loginIdentifier || !password) {
      void recordEvent({ req, eventType: "password_login_failure", severity: "warning", source: "password" });
      return res.status(400).json({ 
        error: true, 
        message: "Usuário ou email e senha são obrigatórios"
      });
    }

    const loginResult = await authService.login(loginIdentifier, password);
    const { error, message } = loginResult;
    
    if (error) {
      void recordEvent({
        req,
        eventType: "password_login_failure",
        severity: loginResult.blocked ? "high" : "warning",
        source: "password",
      });
      return res.status(loginResult.blocked ? 403 : 401).json({
        error: true, 
        message 
      });
    }

    void recordEvent({ req, eventType: "password_login_success", severity: "info", source: "password" });
    const csrfToken = setAuthCookies(res, message.token, rememberMe === true);
    const expiresAt = jwt.decode(message.token).exp * 1000;
    return res.status(200).json({
      error: false,
      user: message.user,
      csrfToken,
      expiresAt,
    });
    
  } catch (error) {
    console.error("Login request failed:", error.name);
    return res.status(500).json({ 
      error: true, 
      message: "Erro interno no servidor" 
    });
  }
};

const googleLogin = async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { credential, rememberMe } = req.body || {};
  if (typeof credential !== "string" || !credential.trim() || credential.length > 8192) {
    void recordEvent({ req, eventType: "google_login_failure", severity: "warning", source: "google" });
    return res.status(400).json({ error: true, message: "Credencial Google inválida." });
  }

  try {
    const result = await authService.loginWithGoogle(credential);
    if (result.error) {
      void recordEvent({
        req,
        eventType: "google_login_failure",
        severity: result.blocked ? "high" : "warning",
        source: "google",
      });
      return res.status(result.status || 401).json({
        error: true,
        message: result.message,
      });
    }

    void recordEvent({ req, eventType: "google_login_success", severity: "info", source: "google" });
    const csrfToken = setAuthCookies(res, result.message.token, rememberMe === true);
    const expiresAt = jwt.decode(result.message.token).exp * 1000;
    return res.status(200).json({
      error: false,
      user: result.message.user,
      csrfToken,
      expiresAt,
    });
  } catch (error) {
    console.error("Google login failed:", error.name);
    return res.status(500).json({
      error: true,
      message: "Não foi possível entrar com o Google.",
    });
  }
};

const verify = async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    const token = getCookie(req, sessionCookieName);
    if (!token) {
      void recordEvent({ req, eventType: "session_verification_failure", severity: "warning", source: "session" });
      return res.status(401).json({ 
        error: true, 
        message: "Sessão ausente"
      });
    }

    const { error, message } = await authService.verifyToken(token);
    
    if (error) {
      void recordEvent({ req, eventType: "session_verification_failure", severity: "warning", source: "session" });
      clearAuthCookies(res);
      return res.status(401).json({ 
        error: true, 
        message 
      });
    }

    return res.status(200).json({
      error: false,
      user: { authenticated: true, isAdmin: Boolean(message.isAdmin) },
      csrfToken: getCookie(req, csrfCookieName),
      expiresAt: jwt.decode(token).exp * 1000,
    });
    
  } catch (error) {
    console.error("Session verification request failed:", error.name);
    return res.status(500).json({ 
      error: true, 
      message: "Erro interno no servidor" 
    });
  }

};

const logout = (req, res) => {
  clearAuthCookies(res);
  return res.status(200).json({ error: false });
};

const register = async (req, res) => {
  try {
    const { fullname, username, email, password } = req.body;
    
    if (!username || !email || !password) {
      return res.status(400).json({ 
        error: true, 
        message: "Usuário, email e senha são obrigatórios"
      });
    }

    const { error, message } = await authService.register({
      fullname,
      username,
      email,
      password
    });
    
    if (error) {
      return res.status(400).json({ 
        error: true, 
        message 
      });
    }

    return res.status(201).json({
      error: false,
      ...message
    });
    
  } catch (error) {
    console.error("Registration request failed:", error.name);
    return res.status(500).json({ 
      error: true, 
      message: "Erro interno no servidor" 
    });
  }
};

module.exports = {
  login,
  googleLogin,
  logout,
  verify,
  register,
  forgotPassword,
  resetPassword
};