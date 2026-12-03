"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Op } = require("sequelize");
const { OAuth2Client } = require("google-auth-library");
const { SystemSetting, User } = require("../../models");
const AuthService = require("./Auth.service");
const UserService = require("./User.service");

test("Google login links a verified Google email to an existing account", async () => {
  const originalVerify = OAuth2Client.prototype.verifyIdToken;
  const originalFindOne = User.findOne;
  const previousClientId = process.env.GOOGLE_CLIENT_ID;
  const previousSecret = process.env.JWT_SECRET;
  OAuth2Client.prototype.verifyIdToken = async ({ audience }) => {
    assert.equal(audience, "google-client-id");
    return {
      getPayload: () => ({
        email: "member@example.com",
        email_verified: true,
        sub: "google-account",
      }),
    };
  };
  User.findOne = async ({ where }) => {
    assert.equal(where.email, "member@example.com");
    return {
      id: 8,
      email: "member@example.com",
      isAdmin: true,
      isBlocked: false,
      sessionVersion: 0,
    };
  };
  process.env.GOOGLE_CLIENT_ID = "google-client-id";
  process.env.JWT_SECRET = "test-only-signing-secret";

  try {
    const result = await AuthService.loginWithGoogle("signed-google-id-token");
    assert.equal(result.error, false);
    assert.deepEqual(result.message.user, { authenticated: true });
    assert.equal(jwt.decode(result.message.token).isAdmin, true);
  } finally {
    OAuth2Client.prototype.verifyIdToken = originalVerify;
    User.findOne = originalFindOne;
    if (previousClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousClientId;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("Google login rejects unverified email addresses", async () => {
  const originalVerify = OAuth2Client.prototype.verifyIdToken;
  const originalFindOne = User.findOne;
  const previousClientId = process.env.GOOGLE_CLIENT_ID;
  OAuth2Client.prototype.verifyIdToken = async () => ({
    getPayload: () => ({
      email: "member@example.com",
      email_verified: false,
    }),
  });
  User.findOne = async () => {
    throw new Error("Unverified Google email must not be used for account lookup");
  };
  process.env.GOOGLE_CLIENT_ID = "google-client-id";

  try {
    const result = await AuthService.loginWithGoogle("unverified-id-token");
    assert.equal(result.error, true);
    assert.equal(result.status, 401);
  } finally {
    OAuth2Client.prototype.verifyIdToken = originalVerify;
    User.findOne = originalFindOne;
    if (previousClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousClientId;
  }
});

test("Google login creates a regular account after admin setup", async () => {
  const originals = {
    verify: OAuth2Client.prototype.verifyIdToken,
    findOne: User.findOne,
    findSetting: SystemSetting.findByPk,
    createUser: UserService.createUser,
    clientId: process.env.GOOGLE_CLIENT_ID,
    secret: process.env.JWT_SECRET,
  };
  let createdUserInput;
  OAuth2Client.prototype.verifyIdToken = async () => ({
    getPayload: () => ({
      email: "new.member@example.com",
      email_verified: true,
      name: "New Member",
    }),
  });
  User.findOne = async () => null;
  SystemSetting.findByPk = async () => ({ adminSetupComplete: true });
  UserService.createUser = async (input) => {
    createdUserInput = input;
    return {
      error: null,
      message: { id: 9, email: input.email, isAdmin: false, isBlocked: false, sessionVersion: 0 },
    };
  };
  process.env.GOOGLE_CLIENT_ID = "google-client-id";
  process.env.JWT_SECRET = "test-only-signing-secret";

  try {
    const result = await AuthService.loginWithGoogle("new-member-id-token");
    assert.equal(result.error, false);
    assert.equal(createdUserInput.email, "new.member@example.com");
    assert.equal(createdUserInput.fullname, "New Member");
    assert.match(createdUserInput.username, /^new\.member\.[a-f0-9]{6}$/);
    assert.ok(createdUserInput.password.length >= 40);
    assert.equal(jwt.decode(result.message.token).isAdmin, false);
  } finally {
    OAuth2Client.prototype.verifyIdToken = originals.verify;
    User.findOne = originals.findOne;
    SystemSetting.findByPk = originals.findSetting;
    UserService.createUser = originals.createUser;
    if (originals.clientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = originals.clientId;
    if (originals.secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originals.secret;
  }
});

test("login accepts usernames and email addresses", async () => {
  const originalFindOne = User.findOne;
  const previousSecret = process.env.JWT_SECRET;
  const foundQueries = [];
  const user = {
    id: 8,
    fullname: "Test User",
    username: "test.user",
    email: "test@example.com",
    password: bcrypt.hashSync("test-password", 4),
    isAdmin: false,
  };
  User.findOne = async ({ where }) => {
    foundQueries.push(where);
    return user;
  };
  process.env.JWT_SECRET = "test-only-signing-secret";

  try {
    for (const identifier of [" TEST.USER ", "TEST@EXAMPLE.COM"]) {
      const result = await AuthService.login(identifier, "test-password");
      assert.equal(result.error, false);
      assert.deepEqual(result.message.user, { authenticated: true });
      assert.equal(typeof result.message.token, "string");
      const decodedToken = jwt.decode(result.message.token);
      assert.equal(decodedToken.exp - decodedToken.iat, 8 * 60 * 60);
      assert.equal(decodedToken.email, undefined);
      assert.equal(decodedToken.username, undefined);
      assert.equal(decodedToken.name, undefined);
      assert.equal(decodedToken.isAdmin, false);
      assert.equal(decodedToken.ver, 3);
      assert.equal(decodedToken.sv, 0);
    }

    assert.equal(foundQueries.length, 2);
    for (const where of foundQueries) {
      assert.equal(where[Op.or][0].email, where[Op.or][1].username);
    }
  } finally {
    User.findOne = originalFindOne;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("token verification rejects sessions older than eight hours", async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-signing-secret";

  try {
    const token = jwt.sign(
      { id: 8, iat: Math.floor(Date.now() / 1000) - 9 * 60 * 60 },
      process.env.JWT_SECRET,
      { expiresIn: "24h" }
    );
    const result = await AuthService.verifyToken(token);
    assert.equal(result.error, true);
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("blocked account cannot log in with otherwise valid credentials", async () => {
  const originalFindOne = User.findOne;
  const previousSecret = process.env.JWT_SECRET;
  User.findOne = async () => ({
    id: 8,
    username: "test.user",
    email: "test@example.com",
    password: bcrypt.hashSync("test-password", 4),
    isAdmin: false,
    isBlocked: true,
  });
  process.env.JWT_SECRET = "test-only-signing-secret";

  try {
    const result = await AuthService.login("test.user", "test-password");
    assert.equal(result.error, true);
    assert.equal(result.blocked, true);
    assert.equal(result.message, "Esta conta está bloqueada. Entre em contato com o suporte.");
  } finally {
    User.findOne = originalFindOne;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("session verification uses current account status and administrator role", async () => {
  const originalFindByPk = User.findByPk;
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-signing-secret";
  User.findByPk = async () => ({ id: 8, isAdmin: false, isBlocked: false, sessionVersion: 0 });

  try {
    const token = jwt.sign(
      { id: 8, isAdmin: true, ver: 3, sv: 0 },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );
    const result = await AuthService.verifyToken(token);
    assert.equal(result.error, false);
    assert.deepEqual(result.message, { id: 8, isAdmin: false });

    User.findByPk = async () => ({ id: 8, isAdmin: true, isBlocked: true, sessionVersion: 0 });
    const blockedResult = await AuthService.verifyToken(token);
    assert.equal(blockedResult.error, true);

    User.findByPk = async () => ({ id: 8, isAdmin: false, isBlocked: false, sessionVersion: 1 });
    const revokedResult = await AuthService.verifyToken(token);
    assert.equal(revokedResult.error, true);
  } finally {
    User.findByPk = originalFindByPk;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("first-admin creation is not exposed through the authentication service", () => {
  assert.equal(AuthService.setupAdmin, undefined);
  assert.equal(AuthService.getSetupStatus, undefined);
});
