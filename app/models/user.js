'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class User extends Model {
    static associate(models) {
      // 1 User punya banyak transaksi
      User.hasMany(models.Transaction, {
        foreignKey: 'user_id',
        as: 'transactions'
      });
    }
  }

  User.init({
    user_id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    guest_identifier: DataTypes.STRING,
    username: DataTypes.STRING,
    email: DataTypes.STRING
  }, {
    sequelize,
    modelName: 'User',
    tableName: 'users',   // wajib sama dengan tabel di DB
    timestamps: true,    // kalau CI4 tabel User tidak ada created_at / updated_at
    underscored: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  });

  return User;
};
