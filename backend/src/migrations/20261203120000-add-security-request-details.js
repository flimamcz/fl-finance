"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("security_events", "client_ip", {
      type: Sequelize.STRING(45),
      allowNull: true,
    });
    await queryInterface.addColumn("security_events", "request_path", {
      type: Sequelize.STRING(512),
      allowNull: true,
    });
    await queryInterface.addColumn("security_events", "response_status", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("security_events", "user_agent", {
      type: Sequelize.STRING(512),
      allowNull: true,
    });
    await queryInterface.addIndex("security_events", ["client_ip", "created_at"], {
      name: "security_events_client_ip_created_at",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex("security_events", "security_events_client_ip_created_at");
    await queryInterface.removeColumn("security_events", "user_agent");
    await queryInterface.removeColumn("security_events", "response_status");
    await queryInterface.removeColumn("security_events", "request_path");
    await queryInterface.removeColumn("security_events", "client_ip");
  },
};
