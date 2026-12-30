const pool = require('../config/db');
const { recalculateOrderTotal } = require('./orderController');

const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL || 'http://localhost:3001';

exports.getAllOrderItems = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM order_items ORDER BY id DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy danh sách mặt hàng', error: err.message });
  }
};

exports.getOrderItemById = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM order_items WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy mặt hàng trong đơn' });
    }
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy chi tiết mặt hàng', error: err.message });
  }
};

exports.createOrderItem = async (req, res) => {
  try {
    const orderId = Number(req.body.order_id);
    const productId = Number(req.body.product_id);
    const quantity = Number(req.body.quantity);

    if (!orderId || !productId || !quantity || quantity <= 0) {
      return res.status(400).json({ message: 'Thiếu hoặc sai order_id, product_id, quantity' });
    }

    const [orders] = await pool.query('SELECT id FROM orders WHERE id = ?', [orderId]);
    if (orders.length === 0) {
      return res.status(404).json({ message: 'Đơn hàng không tồn tại' });
    }

    const prodRes = await fetch(`${PRODUCT_SERVICE_URL}/products/${productId}`, {
      headers: { Authorization: req.headers.authorization }
    });
    const prodData = await prodRes.json().catch(() => ({}));
    if (!prodRes.ok) {
      return res.status(prodRes.status === 404 ? 404 : 502).json({
        message: prodData.message || 'Không lấy được sản phẩm từ TH3'
      });
    }

    const product = prodData.data || prodData;
    if (Number(product.quantity) < quantity) {
      return res.status(400).json({
        message: `Sản phẩm "${product.name}" không đủ tồn kho (còn ${product.quantity})`
      });
    }

    const unitPrice = Number(product.price);
    const totalPrice = Number((unitPrice * quantity).toFixed(2));

    const [result] = await pool.query(
      `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, total_price)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [orderId, product.id, product.name, quantity, unitPrice, totalPrice]
    );

    await recalculateOrderTotal(orderId);
    const [created] = await pool.query('SELECT * FROM order_items WHERE id = ?', [result.insertId]);
    res.status(201).json({ message: 'Thêm mặt hàng thành công', data: created[0] });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi thêm mặt hàng', error: err.message });
  }
};

exports.updateOrderItem = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existingRows] = await pool.query('SELECT * FROM order_items WHERE id = ?', [id]);
    if (existingRows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy mặt hàng trong đơn' });
    }

    const current = existingRows[0];
    const quantity = req.body.quantity !== undefined ? Number(req.body.quantity) : current.quantity;
    const unitPrice = req.body.unit_price !== undefined ? Number(req.body.unit_price) : Number(current.unit_price);
    const totalPrice = Number((quantity * unitPrice).toFixed(2));

    await pool.query(
      'UPDATE order_items SET quantity = ?, unit_price = ?, total_price = ? WHERE id = ?',
      [quantity, unitPrice, totalPrice, id]
    );

    await recalculateOrderTotal(current.order_id);
    const [updated] = await pool.query('SELECT * FROM order_items WHERE id = ?', [id]);
    res.json({ message: 'Cập nhật mặt hàng thành công', data: updated[0] });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi cập nhật mặt hàng', error: err.message });
  }
};

exports.deleteOrderItem = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existingRows] = await pool.query('SELECT * FROM order_items WHERE id = ?', [id]);
    if (existingRows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy mặt hàng trong đơn' });
    }

    const orderId = existingRows[0].order_id;
    await pool.query('DELETE FROM order_items WHERE id = ?', [id]);
    await recalculateOrderTotal(orderId);

    res.json({ message: 'Xóa mặt hàng thành công' });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi xóa mặt hàng', error: err.message });
  }
};