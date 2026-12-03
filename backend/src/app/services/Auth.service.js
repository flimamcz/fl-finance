// src/app/services/Auth.service.js
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { OAuth2Client } = require("google-auth-library");
const { User, SystemSetting } = require("../../models");
const UserService = require("./User.service");
const SESSION_LIFETIME = "8h";
const TOKEN_VERSION = 3;

const getJwtSecret = () => {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET must be configured before authentication is available");
  }
  return process.env.JWT_SECRET;
};

const makeToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      isAdmin: Boolean(user.isAdmin),
      ver: TOKEN_VERSION,
      sv: Number(user.sessionVersion) || 0,
    },
    getJwtSecret(),
    { expiresIn: SESSION_LIFETIME }
  );

const publicUser = () => ({ authenticated: true });

class AuthService {
  async loginWithGoogle(idToken) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      return {
        error: true,
        status: 503,
        message: "O login com Google não está configurado no servidor.",
      };
    }

    let payload;
    try {
      const ticket = await new OAuth2Client(clientId).verifyIdToken({
        idToken,
        audience: clientId,
      });
      payload = ticket.getPayload();
    } catch (error) {
      console.warn("Google credential verification failed:", error.name);
      return { error: true, status: 401, message: "Não foi possível validar sua conta Google." };
    }

    if (!payload?.email || payload.email_verified !== true) {
      return {
        error: true,
        status: 401,
        message: "Sua conta Google precisa ter um email verificado.",
      };
    }

    const email = payload.email.trim().toLowerCase();
    let user = await User.findOne({ where: { email }, paranoid: false });
    if (user?.deletedAt) {
      return { error: true, status: 403, message: "Esta conta não está disponível." };
    }

    if (!user) {
      const setting = await SystemSetting.findByPk(1);
      if (!setting?.adminSetupComplete) {
        return {
          error: true,
          status: 403,
          message: "Conclua a configuração inicial antes de criar uma conta.",
        };
      }

      const usernameBase = email.split("@")[0]
        .replace(/[^a-z0-9._-]/g, "")
        .slice(0, 20) || "google-user";
      let username;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const suffix = crypto.randomBytes(3).toString("hex");
        const candidate = `${usernameBase}.${suffix}`;
        const existingUsername = await User.findOne({
          where: { username: candidate },
          attributes: ["id"],
        });
        if (!existingUsername) {
          username = candidate;
          break;
        }
      }

      if (!username) {
        return { error: true, status: 500, message: "Não foi possível criar sua conta." };
      }

      const created = await UserService.createUser({
        fullname: payload.name || username,
        username,
        email,
        password: crypto.randomBytes(48).toString("base64url"),
      });

      if (created.error) {
        user = await User.findOne({ where: { email }, paranoid: false });
        if (!user || user.deletedAt) {
          return {
            error: true,
            status: created.error.startsWith("INVALID_") ? 400 : 500,
            message: "Não foi possível criar sua conta com o Google.",
          };
        }
      } else {
        user = created.message;
      }
    }

    if (user.isBlocked) {
      return {
        error: true,
        blocked: true,
        status: 403,
        message: "Esta conta está bloqueada. Entre em contato com o suporte.",
      };
    }

    return {
      error: false,
      message: {
        user: publicUser(user),
        token: makeToken(user),
      },
    };
  }

  async login(identifier, password) {
    try {
      const { error: userError, message: user } =
        await UserService.findUserForLogin(identifier);

      if (userError === "USER_NOT_FOUND") {
        return { error: true, message: "Usuário/email ou senha incorretos" };
      }

      if (userError) {
        return { error: true, message: "Erro ao buscar usuário" };
      }

      if (!user) {
        return { error: true, message: "Usuário não encontrado" };
      }

      if (!user.password) {
        return {
          error: true,
          message: "Erro no sistema. Contate o administrador.",
        };
      }

      // ✅ VERIFICAR SE É HASH VÁLIDO
      const isBcryptHash =
        user.password &&
        (user.password.startsWith("$2a$") ||
          user.password.startsWith("$2b$") ||
          user.password.startsWith("$2y$"));

      if (!isBcryptHash) {
        console.error("❌ ERRO: Senha não está criptografada!");
        return { error: true, message: "Erro no sistema. Senha não segura." };
      }

      const isValidPassword = await bcrypt.compare(password, user.password);

      if (!isValidPassword) {
        return { error: true, message: "Usuário/email ou senha incorretos" };
      }

      if (user.isBlocked) {
        return { error: true, blocked: true, message: "Esta conta está bloqueada. Entre em contato com o suporte." };
      }

      return {
        error: false,
        message: {
          user: publicUser(user),
          token: makeToken(user),
        },
      };
    } catch (error) {
      console.error("Authentication failed:", error.name);
      return { error: true, message: "Erro interno no servidor" };
    }
  }

  async resetPassword(email, code, newPassword) {
    return UserService.resetPassword(email, code, newPassword);
  }

  async register(userData) {
    try {
      const setting = await SystemSetting.findByPk(1);
      if (!setting || !setting.adminSetupComplete) {
        return { error: true, message: "Conclua primeiro a configuração inicial do administrador" };
      }

      const { error, message } = await UserService.createUser(userData);

      if (error) {
        return { error: true, message };
      }

      return {
        error: false,
        message: {
          user: publicUser(message),
          recoveryCode: message.recoveryCode,
        },
      };
    } catch (error) {
      console.error("Registration failed:", error.name);
      return { error: true, message: "Erro ao registrar usuário" };
    }
  }

  async verifyToken(token) {
    try {
      const decoded = jwt.verify(
        token,
        getJwtSecret(),
        { maxAge: SESSION_LIFETIME }
      );
      if (decoded.ver !== TOKEN_VERSION) {
        return { error: true, message: "Token version is no longer supported" };
      }
      const user = await User.findByPk(decoded.id, {
        attributes: ["id", "isAdmin", "isBlocked", "sessionVersion"],
      });
      if (!user || user.isBlocked || decoded.sv !== Number(user.sessionVersion)) {
        return { error: true, message: "Account is unavailable" };
      }
      return {
        error: false,
        message: { id: user.id, isAdmin: Boolean(user.isAdmin) },
      };
    } catch (error) {
      console.error("Session token verification failed:", error.name);
      return { error: true, message: "Token inválido ou expirado" };
    }
  }
}

module.exports = new AuthService();
