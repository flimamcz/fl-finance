// src/server.js
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });
const app = require("./app");
const { settleDueInstallments } = require("./src/app/services/Debt.service");
const { purgeExpiredArchivedAccounts } = require("./src/app/services/ArchivedAccountPurge.service");
const { pruneExpired: pruneSecurityEvents } = require("./src/app/services/SecurityEvent.service");

if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET precisa estar configurado para iniciar o servidor.");
  process.exit(1);
}

const port = Number(process.env.PORT) || 5000;
const host = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
const settleDebts = () => {
  settleDueInstallments().catch((error) => {
    console.error("Scheduled debt settlement failed:", error?.name || "UnknownError");
  });
};

settleDebts();
setInterval(settleDebts, 60 * 1000);

let archivePurgeRunning = false;
const purgeArchivedAccounts = async () => {
  if (archivePurgeRunning) return;
  archivePurgeRunning = true;
  try {
    const purgedCount = await purgeExpiredArchivedAccounts();
    if (purgedCount > 0) {
      console.info("Expired archived accounts purged", { count: purgedCount });
    }
  } catch (error) {
    console.error("Scheduled archived account purge failed:", error.name);
  } finally {
    archivePurgeRunning = false;
  }
};

purgeArchivedAccounts();
setInterval(purgeArchivedAccounts, 60 * 60 * 1000);

pruneSecurityEvents(true).catch((error) => {
  console.error("Initial security event retention cleanup failed:", error.name);
});
setInterval(() => {
  pruneSecurityEvents(true).catch((error) => {
    console.error("Security event retention cleanup failed:", error.name);
  });
}, 60 * 60 * 1000);

console.info("Starting FL Finance API", {
  environment: process.env.NODE_ENV || "development",
  port,
});

const server = app.listen(port, host, () => {
  console.info("FL Finance API is listening", {
    environment: process.env.NODE_ENV || "development",
    port,
  });
});

server.on("error", (error) => {
  console.error("FL Finance API failed to listen", {
    name: error.name,
    code: error.code,
  });
  process.exit(1);
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught server exception", {
    name: error.name,
    code: error.code,
  });
  process.exit(1);
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled server rejection", {
    name: reason instanceof Error ? reason.name : typeof reason,
  });
  process.exit(1);
});
