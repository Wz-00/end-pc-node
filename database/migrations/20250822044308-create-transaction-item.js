'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('TransactionItems', {
      trans_item_id: { 
        type: Sequelize.INTEGER.UNSIGNED, 
        autoIncrement: true, 
        primaryKey: true 
      },
      trans_id: { 
        type: Sequelize.INTEGER.UNSIGNED, 
        allowNull: false, 
        references: { model: 'transactions', key: 'trans_id' }, 
        onDelete: 'CASCADE' 
      },
      product_id: { 
        type: Sequelize.INTEGER.UNSIGNED, 
        allowNull: false 
      },
      quantity: { 
        type: Sequelize.INTEGER.UNSIGNED, 
        allowNull: false 
      },
      price_each: { 
        type: Sequelize.DECIMAL(18,2), 
        allowNull: false 
      },
      total_price: { 
        type: Sequelize.DECIMAL(18,2), 
        allowNull: false 
      },
      created_at: { 
        type: Sequelize.DATE, 
        defaultValue: Sequelize.fn('NOW') 
      },
      updated_at: { 
        type: Sequelize.DATE, 
        defaultValue: Sequelize.fn('NOW') 
      }
    });
  },
  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('TransactionItems');
  }
};