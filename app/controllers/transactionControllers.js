const { Transaction, TransactionItem, sequelize } = require('../models');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const midtransClient = require('midtrans-client');

// Fungsi helper untuk generate kode transaksi custom
function generateTransactionId() {
  const date = new Date();
  const yyyymmdd = date.toISOString().slice(0,10).replace(/-/g, ''); // 20250826
  const random = Math.floor(1000 + Math.random() * 9000); // random 4 digit
  return `TRX${yyyymmdd}${random}`; // TRX202508260001
}

class TransactionController {
  /**
   * Membuat transaksi baru + generate Snap Midtrans
   */
  // TransactionController.createTransaction (updated)
  // TransactionController.createTransaction (fixed)
  static async createTransaction(req, res) {
    const t = await sequelize.transaction();
    try {
      let userId = null;
      let guestIdentifier = null;

      const authHeader = req.headers['authorization'];
      const cookiesHeader = req.headers['cookie'];

      if (authHeader) {
        try {
          const token = authHeader.split(' ')[1];
          const decoded = jwt.verify(token, process.env.JWT_SECRET);

          // Preferensi: jika token membawa email -> resolve user via CI4
          if (decoded?.email) {
            const { data: userResponse } = await axios.post(
              `${process.env.CI4_API_URL}/cart/auth/resolve-user`,
              { email: decoded.email },
              { headers: { 'x-node-secret': process.env.NODE_SECRET } }
            );
            userId = userResponse?.user_id || null;
          } else if (decoded?.user_id) {
            // Jika token langsung berisi user_id, pakai itu
            userId = decoded.user_id;
          }
        } catch (err) {
          // Token invalid/expired -> stop
          await t.rollback();
          return res.status(401).json({ status: 'error', message: 'Token tidak valid' });
        }

        // IMPORTANT: jika authHeader ada tetapi kita gagal dapatkan userId,
        // coba fallback ambil guest_identifier dari cookie/header
        if (!userId) {
          if (req.cookies?.guest_identifier) {
            guestIdentifier = req.cookies.guest_identifier;
          } else if (cookiesHeader) {
            const match = cookiesHeader.match(/guest_identifier=([^;]+)/);
            if (match) guestIdentifier = match[1];
          }
        }
      } else {
        // Tidak ada Authorization -> ambil guest_identifier dari cookie/header
        if (req.cookies?.guest_identifier) {
          guestIdentifier = req.cookies.guest_identifier;
        } else if (cookiesHeader) {
          const match = cookiesHeader.match(/guest_identifier=([^;]+)/);
          if (match) guestIdentifier = match[1];
        } else {
          await t.rollback();
          return res.status(400).json({
            status: 'error',
            message: 'guest_identifier / authorization tidak ditemukan'
          });
        }
      }

      // Ambil data cart dari CI4
      const { cart_id } = req.body;
      if (!cart_id || !Array.isArray(cart_id) || cart_id.length === 0) {
        await t.rollback();
        return res.status(400).json({ status: 'error', message: 'Cart ID wajib array' });
      }

      // Forward headers untuk CI4 (kirim Authorization hanya jika ada)
      const forwardHeadersForCart = { 'x-node-secret': process.env.NODE_SECRET };
      if (authHeader) forwardHeadersForCart['Authorization'] = authHeader;

      const { data: cartResponse } = await axios.post(
        `${process.env.CI4_API_URL}/cart/get-items`,
        { cart_id, user_id: userId, guest_identifier: guestIdentifier },
        { headers: forwardHeadersForCart }
      );

      const cartItems = cartResponse?.data;
      if (!cartItems || cartItems.length === 0) {
        await t.rollback();
        return res.status(404).json({ status: 'error', message: 'Cart tidak ditemukan' });
      }

      // Buat transaksi ID & kalkulasi total
      const idTransaction = generateTransactionId();
      const totalPrice = cartItems.reduce((sum, item) => sum + (Number(item.quantity) * Number(item.price)), 0);

      // Simpan transaksi
      const transaction = await Transaction.create({
        id_transaction: idTransaction,
        user_id: userId,
        guest_identifier: guestIdentifier,
        total_price: totalPrice,
        status: 'unpaid',
      }, { transaction: t });

      // Insert transaction_items
      const transactionItems = cartItems.map(item => ({
        trans_id: transaction.trans_id,
        product_id: item.product_id,
        quantity: item.quantity,
        price_each: Number(item.price),
        total_price: Number(item.quantity) * Number(item.price)
      }));
      await TransactionItem.bulkCreate(transactionItems, { transaction: t });

      // --- Ambil userDetail dari CI4 (GET endpoint) ---
      let userDetail = null;
      try {
        let userDetailResp;
        const forwardHeaders = { 'x-node-secret': process.env.NODE_SECRET };
        if (authHeader) forwardHeaders['Authorization'] = authHeader;
        
        console.log('DEBUG NODEJS: ambil user detail', { userId, guestIdentifier });

        if (userId) {
          console.log(`DEBUG NODEJS: GET ${process.env.CI4_API_URL}/cart/user-detail/${userId}`);
          userDetailResp = await axios.get(
            `${process.env.CI4_API_URL}/cart/user-detail/${userId}`,
            { headers: forwardHeaders }
          );
        } else {
          // pastikan guestIdentifier tidak null
          if (!guestIdentifier) {
            await t.rollback();
            return res.status(400).json({
              status: 'error',
              message: 'guest_identifier tidak ditemukan'
            });
          }
          console.log(`DEBUG NODEJS: GET ${process.env.CI4_API_URL}/cart/guest-detail/${guestIdentifier}`);
          userDetailResp = await axios.get(
            `${process.env.CI4_API_URL}/cart/guest-detail/${encodeURIComponent(guestIdentifier)}`,
            { headers: forwardHeaders }
          );
        }
        console.log('DEBUG NODEJS: response userDetailResp', userDetailResp?.data);
        userDetail = userDetailResp?.data?.data ?? userDetailResp?.data ?? null;
      } catch (err) {
        console.error('DEBUG NODEJS: error axios userDetail', err.response?.status, err.response?.data);
        if (err.response && err.response.status === 404) {
          await t.rollback();
          return res.status(400).json({
            status: 'error',
            message: 'Tidak dapat melanjutkan transaksi, anda perlu menambahkan detail informasi alamat anda'
          });
        }
        console.error('Error fetching userDetail from CI4:', err.response?.data || err.message || err);
        await t.rollback();
        return res.status(500).json({ status: 'error', message: 'Gagal mengambil data user detail' });
      }

      if (!userDetail) {
        await t.rollback();
        return res.status(400).json({
          status: 'error',
          message: 'Tidak dapat melanjutkan transaksi, anda perlu menambahkan detail informasi alamat anda'
        });
      }

      // mapCountryToISO3 + build snapPayload (sama seperti versi Anda sebelumnya)
      const mapCountryToISO3 = (country) => {
        if (!country) return '';
        const map = {
          'Indonesia': 'IDN',
          'Malaysia': 'MYS',
          'Singapore': 'SGP',
          'Thailand': 'THA',
          'Vietnam': 'VNM',
          'Philippines': 'PHL',
          'Brunei': 'BRN',
          'Cambodia': 'KHM',
          'Laos': 'LAO',
          'Myanmar': 'MMR'
        };
        return map[country] || '';
      };

      const snapPayload = {
        transaction_details: {
          order_id: transaction.id_transaction,
          gross_amount: totalPrice
        },
        customer_details: {
          first_name: userDetail?.name || 'Guest',
          email: userDetail?.email || 'guest@example.com',
          phone: userDetail?.phone || '',
          billing_address: {
            first_name: userDetail?.name || 'Guest',
            email: userDetail?.email || 'guest@example.com',
            phone: userDetail?.phone || '',
            address: userDetail?.address || '',
            city: userDetail?.city || '',
            postal_code: userDetail?.postal_code || '',
            country_code: mapCountryToISO3(userDetail?.country)
          },
          shipping_address: {
            first_name: userDetail?.name || 'Guest',
            email: userDetail?.email || 'guest@example.com',
            phone: userDetail?.phone || '',
            address: userDetail?.address || '',
            city: userDetail?.city || '',
            postal_code: userDetail?.postal_code || '',
            country_code: mapCountryToISO3(userDetail?.country)
          }
        }
      };

      // ==== Midtrans Snap ====
      let snap = new midtransClient.Snap({
        isProduction: process.env.MIDTRANS_ENV === 'production',
        serverKey: process.env.MIDTRANS_SERVER_KEY
      });

      const snapResponse = await snap.createTransaction(snapPayload);

      // Simpan snap_token dan redirect_url
      transaction.snap_token = snapResponse.token;
      transaction.snap_redirect_url = snapResponse.redirect_url;
      await transaction.save({ transaction: t });

      // Commit DB transaction
      await t.commit();

      // Clear cart (setelah commit)
      const forwardHeadersForClear = { 'x-node-secret': process.env.NODE_SECRET };
      if (authHeader) forwardHeadersForClear['Authorization'] = authHeader;
      await axios.post(`${process.env.CI4_API_URL}/cart/clear`, {
        cart_id,
        user_id: userId,
        guest_identifier: guestIdentifier
      }, { headers: forwardHeadersForClear });

      return res.status(201).json({
        status: 'success',
        message: 'Transaksi berhasil dibuat',
        data: {
          transaction,
          items: transactionItems,
          payment: snapResponse
        }
      });

    } catch (error) {
      await t.rollback();
      console.error('Error detail:', error.response?.data || error.message || error);
      return res.status(500).json({ status: 'error', message: 'Terjadi kesalahan saat membuat transaksi' });
    }
  }

  /**
   * Endpoint notifikasi Midtrans
   */
  static async handlePaymentNotification(req, res) {
    try {
      const notification = req.body;
      const orderId = notification.order_id;

      // Jika ini test notification dari Midtrans
      if (orderId && orderId.startsWith('payment_notif_test')) {
        console.log('Received Midtrans test notification:', notification);
        return res.status(200).json({ status: 'ok-test' });
      }

      const transaction = await Transaction.findOne({ where: { id_transaction: orderId } });
      if (!transaction) {
        return res.status(404).json({ status: 'error', message: 'Transaksi tidak ditemukan' });
      }

      const { transaction_status, fraud_status } = notification;
      if (transaction_status === 'capture' || transaction_status === 'settlement') {
        if (fraud_status === 'accept') transaction.status = 'packaging';
      } else if (transaction_status === 'expire') {
        transaction.status = 'cancelled';
      } else if (transaction_status === 'cancel' || transaction_status === 'deny') {
        transaction.status = 'failed';
      }

      await transaction.save();
      return res.status(200).json({ status: 'ok' });

    } catch (err) {
      console.error('Midtrans notif error:', err.message);
      return res.status(500).json({ status: 'error', message: 'Gagal memproses notifikasi' });
    }
  }
  static async getTransactionById(req, res) {
    try {
      const { id } = req.params;

      const transaction = await Transaction.findOne({
        where: { id_transaction: id },
        include: [{ model: TransactionItem, as: 'items' }] // join dengan items
      });

      if (!transaction) {
        return res.status(404).json({ status: 'error', message: 'Transaksi tidak ditemukan' });
      }

      return res.json({ status: 'success', data: transaction });
    } catch (err) {
      console.error('Get transaction by ID error:', err.message);
      return res.status(500).json({ status: 'error', message: 'Gagal mengambil data transaksi' });
    }
  }

  /**
   * Ambil list transaksi berdasarkan JWT user / guest_identifier
   */
  static async getUserTransactions(req, res) {
    try {
      let userId = null;
      let guestIdentifier = null;

      const authHeader = req.headers['authorization'];
      const cookiesHeader = req.headers['cookie'];

      if (authHeader) {
        try {
          const token = authHeader.split(' ')[1];
          const decoded = jwt.verify(token, process.env.JWT_SECRET);
          if (decoded?.user_id) {
            userId = decoded.user_id;
          }
        } catch (err) {
          return res.status(401).json({ status: 'error', message: 'Token tidak valid' });
        }
      } else {
        if (req.cookies?.guest_identifier) {
          guestIdentifier = req.cookies.guest_identifier;
        } else if (cookiesHeader) {
          const match = cookiesHeader.match(/guest_identifier=([^;]+)/);
          if (match) guestIdentifier = match[1];
        }
      }

      if (!userId && !guestIdentifier) {
        return res.status(400).json({ status: 'error', message: 'guest_identifier / token tidak ditemukan' });
      }

      const whereClause = userId ? { user_id: userId } : { guest_identifier: guestIdentifier };

      const transactions = await Transaction.findAll({
        where: whereClause,
        include: [{ model: TransactionItem, as: 'items' }],
        order: [['created_at', 'DESC']]
      });

      return res.json({ status: 'success', data: transactions });
    } catch (err) {
      console.error('Get user transactions error:', err.message);
      return res.status(500).json({ status: 'error', message: 'Gagal mengambil data transaksi' });
    }
  }

}

module.exports = TransactionController;
