'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class Product extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      // define association here
      Product.hasMany(models.TransactionItem, {
        foreignKey: 'product_id',
        as: 'transaction_items'
      });
    }
  }
  Product.init({
    product_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      primaryKey: true,
      autoIncrement: true
    },
    product_name: DataTypes.STRING,
    price: DataTypes.NUMBER,
    stock: DataTypes.INTEGER
  }, {
    sequelize,
    modelName: 'Product',
    underscored: true,
  });
  return Product;
};