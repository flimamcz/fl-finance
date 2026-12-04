"use strict";

module.exports = (sequelize, DataTypes) => sequelize.define(
  "SecurityEvent",
  {
    eventType: {
      field: "event_type",
      type: DataTypes.STRING(64),
      allowNull: false,
    },
    severity: {
      type: DataTypes.STRING(16),
      allowNull: false,
    },
    source: {
      type: DataTypes.STRING(24),
      allowNull: false,
    },
    clientIpHash: {
      field: "client_ip_hash",
      type: DataTypes.STRING(64),
      allowNull: true,
    },
    requestMethod: {
      field: "request_method",
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    pathSignature: {
      field: "path_signature",
      type: DataTypes.STRING(48),
      allowNull: true,
    },
    requestPathHash: {
      field: "request_path_hash",
      type: DataTypes.STRING(64),
      allowNull: true,
    },
    localPort: {
      field: "local_port",
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    remotePort: {
      field: "remote_port",
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    createdAt: {
      field: "created_at",
      type: DataTypes.DATE,
      allowNull: false,
    },
  },
  {
    tableName: "security_events",
    timestamps: false,
    indexes: [{ fields: ["created_at"] }, { fields: ["event_type", "created_at"] }],
  }
);
