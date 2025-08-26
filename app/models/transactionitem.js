'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class TransactionItem extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      // define association here
      TransactionItem.belongsTo(models.Transaction, {
        foreignKey: 'trans_id',
        as: 'transaction'
      });
      TransactionItem.belongsTo(models.Product, {
        foreignKey: 'product_id',
        as: 'product'
      });
    }
  }
  TransactionItem.init({
    trans_item_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true
    },
    trans_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: {
        model: 'transactions',
        key: 'trans_id'
      },
      onDelete: 'CASCADE'
    },
    product_id: DataTypes.INTEGER.UNSIGNED,
    quantity: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false
    },
    price_each: {
      type: DataTypes.DECIMAL(15, 2),
      allowNull: false
    },
    total_price: DataTypes.DECIMAL(15, 2),
    created_at: DataTypes.DATE,
    updated_at: DataTypes.DATE
  }, {
    sequelize,
    modelName: 'TransactionItem',
    tableName: 'TransactionItems',
    underscored: true,
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  });

  return TransactionItem;
};