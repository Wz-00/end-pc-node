const { Transaction, TransactionItem, sequelize } = require('../models');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const axios = require('axios');

class TransactionController {
  /**
   * Membuat transaksi baru
   */
  static async createTransaction(req, res) {
    const t = await sequelize.transaction(); // mulai transaksi DB
    try {
      // ========================
      // 1. Identifikasi user
      // ========================
      let userId = null;
      let guestIdentifier = null;

      const authHeader = req.headers['authorization'];
      const cookiesHeader = req.headers['cookie'];
      if (authHeader) {
        try {
          const token = authHeader.split(' ')[1];
          const decoded = jwt.verify(token, process.env.JWT_SECRET);
          console.log("decoded token:", decoded);

          // Ambil user_id berdasarkan email lewat CI4
          if (decoded?.email) {
            try {
              const { data: userResponse } = await axios.post(
                `${process.env.CI4_API_URL}/cart/auth/resolve-user`, // endpoint baru di CI4
                { email: decoded.email },
                { headers: { 'x-node-secret': process.env.NODE_SECRET } }
              );

              userId = userResponse?.user_id || null;
              console.log("resolved userId from CI4:", userId);

            } catch (err) {
              console.error("Gagal resolve user_id dari CI4:", err.response?.data || err.message);
            }
          }

        } catch (err) {
          return res.status(401).json({
            status: 'error',
            message: 'Token tidak valid'
          });
        }
      } else {
        // Cek guest_identifier dari cookie
        if (req.cookies?.guest_identifier) {
          guestIdentifier = req.cookies.guest_identifier;
        } 
        // Cek guest_identifier dari header Authorization (mode guest)
        else if (cookiesHeader) {
          // cookiesHeader biasanya string seperti:
          // "guest_identifier=abcd123; another_cookie=value"
          const match = cookiesHeader.match(/guest_identifier=([^;]+)/);
          if (match) {
            guestIdentifier = match[1];
          }
        }
        // fallback terakhir → IP address
        // else {
        //   return res.status(400).json({
        //     status: 'error',
        //     message: 'guest_identifier/ authorization id tidak ada di cookie atau body'
        //   });
        // }
      }
        console.log("=== DEBUG Node.js ===");
        
        console.log("userId:", userId);
        console.log("guestIdentifier:", guestIdentifier);
        console.log("cart_id (body):", req.body.cart_id);

      // ========================
      // 2. Ambil data cart
      // ========================
      const { cart_id } = req.body; 
      if (!cart_id || !Array.isArray(cart_id) || cart_id.length === 0) {
        return res.status(400).json({
          status: 'error',
          message: 'Cart ID harus disediakan dalam bentuk array'
        });
      }

      // Ambil data cart dari API CI4
      const { data: cartResponse } = await axios.post(
        `${process.env.CI4_API_URL}/cart/get-items`,
        {
          cart_id,
          user_id: userId,
          guest_identifier: guestIdentifier
        }, 
        { headers: { 
          'x-node-secret': process.env.NODE_SECRET,
          'Authorization': req.headers['authorization']
         } } 
      );

      const cartItems = cartResponse?.data;

      if (!cartItems || cartItems.length === 0) {
        return res.status(404).json({
          status: 'error',
          message: 'Cart tidak ditemukan atau tidak sesuai dengan user'
        });
      }

      // ========================
      // 3. Buat transaksi utama
      // ========================
      const idTransaction = uuidv4();
      const totalPrice = cartItems.reduce((sum, item) => {
        return sum + (Number(item.quantity) * Number(item.price));
      }, 0);

      const transaction = await Transaction.create({
        id_transaction: idTransaction,
        user_id: userId,
        guest_identifier: guestIdentifier,
        total_price: totalPrice,
        status: 'unpaid',
      }, { transaction: t });

      // ========================
      // 4. Isi transaction_items
      // ========================
      const transactionItems = cartItems.map(item => ({
        trans_id: transaction.trans_id,
        product_id: item.product_id,
        quantity: item.quantity,
        price_each: Number(item.price),
        total_price: Number(item.quantity) * Number(item.price)
      }));

      await TransactionItem.bulkCreate(transactionItems, { transaction: t });

      // ========================
      // 5. Hapus cart setelah transaksi
      // ========================
      await axios.post(`${process.env.CI4_API_URL}/cart/clear`, {
        cart_id, // gunakan langsung dari request body
        user_id: userId,
        guest_identifier: guestIdentifier
      }, { headers: { 
        'x-node-secret': process.env.NODE_SECRET,
        'Authorization': req.headers['authorization'] 
      } });

      // ========================
      // 6. Commit transaksi DB
      // ========================
      await t.commit();

      // ========================
      // 7. Response JSON
      // ========================
      return res.status(201).json({
        status: 'success',
        message: 'Transaksi berhasil dibuat',
        data: {
          transaction,
          items: transactionItems
        }
      });

    } catch (error) {
      await t.rollback(); // rollback jika gagal
      console.error('Error detail:', error.response?.data || error.message || error);
      return res.status(500).json({
        status: 'error',
        message: 'Terjadi kesalahan saat membuat transaksi'
      });
    }
  }
}

module.exports = TransactionController;
