"use strict";

module.exports = {
  async up(queryInterface) {
    await queryInterface.addIndex("transactions", ["user_id", "date", "id"], {
      name: "transactions_user_date_id_idx",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex("transactions", "transactions_user_date_id_idx");
  },
};
