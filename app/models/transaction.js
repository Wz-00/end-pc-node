'use strict';
const { Model, Op } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Transaction extends Model {
    static associate(models) {
      Transaction.belongsTo(models.User, {
        foreignKey: 'user_id',
        as: 'user'
      });

      Transaction.hasMany(models.TransactionItem, {
        foreignKey: 'trans_id',
        as: 'items'
      });
    }
  }

  Transaction.init({
    trans_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true
    },
    id_transaction: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true
    },
    user_id: DataTypes.INTEGER,
    guest_identifier: DataTypes.STRING,
    total_price: DataTypes.DECIMAL(10, 2),
    status: {
      type: DataTypes.STRING,
      defaultValue: 'pending'
    },
    created_at: DataTypes.DATE,
    updated_at: DataTypes.DATE
  }, {
    sequelize,
    modelName: 'Transaction',
    tableName: 'Transactions',
    underscored: true,
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  });

  // Hook generate kode transaksi
  Transaction.beforeCreate(async (transaction, options) => {
    const today = new Date();
    const yy = today.getFullYear().toString().slice(-2);
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const prefix = `TRX${yy}${mm}${dd}`;

    const lastTrans = await Transaction.findOne({
      where: { id_transaction: { [Op.like]: `${prefix}%` } },
      order: [['id_transaction', 'DESC']]
    });

    let nextNumber = '001';
    if (lastTrans) {
      const lastNumber = parseInt(lastTrans.id_transaction.slice(-3), 10);
      nextNumber = String(lastNumber + 1).padStart(3, '0');
    }

    transaction.id_transaction = prefix + nextNumber;
  });

  return Transaction;
};
