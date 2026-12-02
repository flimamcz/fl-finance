"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("rate_limit_buckets", {
      key_hash: {
        type: Sequelize.STRING(64),
        primaryKey: true,
        allowNull: false,
      },
      window_started_at: {
        type: Sequelize.BIGINT.UNSIGNED,
        allowNull: false,
      },
      attempts: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
      },
      expires_at: {
        type: Sequelize.BIGINT.UNSIGNED,
        allowNull: false,
      },
    });
    await queryInterface.addIndex("rate_limit_buckets", ["expires_at"]);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("rate_limit_buckets");
  },
};
