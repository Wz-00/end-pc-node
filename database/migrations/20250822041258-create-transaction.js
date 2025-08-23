'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('Transactions', {
      trans_id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER.UNSIGNED
      },
      id_transaction: { 
        type: Sequelize.STRING(64), 
        unique: true, 
        allowNull: false 
      },
      user_id: { 
        type: Sequelize.BIGINT.UNSIGNED, 
        allowNull: true 
      },
      guest_identifier: { 
        type: Sequelize.STRING(64), 
        allowNull: true 
      },
      total_price: {
        type: Sequelize.INTEGER
      },
      payment_method: { 
        type: Sequelize.STRING(32), 
        allowNull: true 
      },
      status: { 
        type: Sequelize.ENUM('unpaid','packaging','on-delivery','success','cancelled','failed'), 
        defaultValue: 'unpaid' 
      },
      snap_token: { 
        type: Sequelize.STRING(255) 
      },
      snap_redirect_url: { 
        type: Sequelize.TEXT
      },
      created_at: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updated_at: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });
  },
  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('Transactions');
  }
};