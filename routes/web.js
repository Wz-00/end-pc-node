const express = require('express');
const router = express.Router();
const TransactionController = require('../app/controllers/transactionControllers');

// Route untuk membuat transaksi baru
router.post('/create', TransactionController.createTransaction);

module.exports = router;
