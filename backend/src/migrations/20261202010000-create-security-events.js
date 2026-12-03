"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("security_events", {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      event_type: { type: Sequelize.STRING(64), allowNull: false },
      severity: { type: Sequelize.STRING(16), allowNull: false },
      source: { type: Sequelize.STRING(24), allowNull: false },
      client_ip_hash: { type: Sequelize.STRING(64), allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex("security_events", ["created_at"], { name: "security_events_created_at" });
    await queryInterface.addIndex("security_events", ["event_type", "created_at"], {
      name: "security_events_type_created_at",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("security_events");
  },
};
