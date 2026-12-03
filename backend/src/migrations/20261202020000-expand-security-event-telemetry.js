"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("security_events", "request_method", {
      type: Sequelize.STRING(10),
      allowNull: true,
    });
    await queryInterface.addColumn("security_events", "path_signature", {
      type: Sequelize.STRING(48),
      allowNull: true,
    });
    await queryInterface.addColumn("security_events", "local_port", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("security_events", "remote_port", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("security_events", "remote_port");
    await queryInterface.removeColumn("security_events", "local_port");
    await queryInterface.removeColumn("security_events", "path_signature");
    await queryInterface.removeColumn("security_events", "request_method");
  },
};
