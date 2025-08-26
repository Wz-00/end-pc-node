// import express and create router
const express = require('express');
const router = express.Router();
const TransactionController = require('../app/controllers/transactionControllers');

// Route to create a transaction
router.post('/create', TransactionController.createTransaction);
console.log("Transaction routes loaded");
router.post('/notification', (req, res, next) => {
  console.log(">>> Notification endpoint hit");
  next();
}, TransactionController.handlePaymentNotification);

// Get transaksi by ID
router.get('/:id', TransactionController.getTransactionById);

// Get transaksi by user (JWT/guest_identifier)
router.get('/', TransactionController.getUserTransactions);

module.exports = router;
