"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("security_events", "request_path_hash", {
      type: Sequelize.STRING(64),
      allowNull: true,
    });
    await queryInterface.addIndex(
      "security_events",
      ["event_type", "client_ip_hash", "created_at", "request_path_hash"],
      { name: "security_events_scan_window" },
    );
  },

  async down(queryInterface) {
    await queryInterface.removeIndex("security_events", "security_events_scan_window");
    await queryInterface.removeColumn("security_events", "request_path_hash");
  },
};
