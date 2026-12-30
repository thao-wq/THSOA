const pool = require('../config/db');

const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL || 'http://localhost:3001';
const ALLOWED_STATUSES = ['pending', 'completed', 'cancelled'];

async function fetchProductFromTH3(productId, authHeader) {
  const res = await fetch(`${PRODUCT_SERVICE_URL}/products/${productId}`, {
    method: 'GET',
    headers: { Authorization: authHeader }
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { error: data.message || `Không lấy được sản phẩm #${productId} từ TH3`, status: res.status };
  }
  return { product: data.data || data };
}

async function recalculateOrderTotal(orderId) {
  const [rows] = await pool.query(
    'SELECT COALESCE(SUM(total_price), 0) AS total FROM order_items WHERE order_id = ?',
    [orderId]
  );
  const total = Number(rows[0].total || 0);
  await pool.query('UPDATE orders SET total_amount = ? WHERE id = ?', [total, orderId]);
  return total;
}

exports.getAllOrders = async (req, res) => {
  try {
    const [orders] = await pool.query('SELECT * FROM orders ORDER BY id DESC');
    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy danh sách đơn hàng', error: err.message });
  }
};

exports.getOrderById = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [orders] = await pool.query('SELECT * FROM orders WHERE id = ?', [id]);
    if (orders.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy đơn hàng' });
    }

    const [items] = await pool.query('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC', [id]);
    res.json({ ...orders[0], items });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy chi tiết đơn hàng', error: err.message });
  }
};

exports.createOrder = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { customer_name, customer_email, items = [] } = req.body;
    if (!customer_name || !customer_email) {
      return res.status(400).json({ message: 'Thiếu customer_name hoặc customer_email' });
    }

    const checkedItems = [];
    let totalAmount = 0;

    for (const item of items) {
      const productId = Number(item.product_id);
      const quantity = Number(item.quantity);
      if (!productId || !quantity || quantity <= 0) {
        return res.status(400).json({ message: 'product_id và quantity phải hợp lệ' });
      }

      const result = await fetchProductFromTH3(productId, req.headers.authorization);
      if (result.error) {
        return res.status(result.status === 404 ? 404 : 502).json({ message: result.error });
      }

      const product = result.product;
      if (Number(product.quantity) < quantity) {
        return res.status(400).json({
          message: `Sản phẩm "${product.name}" không đủ tồn kho (còn ${product.quantity})`
        });
      }

      const unitPrice = Number(product.price);
      const totalPrice = Number((unitPrice * quantity).toFixed(2));
      totalAmount += totalPrice;

      checkedItems.push({
        product_id: product.id,
        product_name: product.name,
        quantity,
        unit_price: unitPrice,
        total_price: totalPrice
      });
    }

    await conn.beginTransaction();

    const [orderResult] = await conn.query(
      'INSERT INTO orders (customer_name, customer_email, total_amount, status) VALUES (?, ?, ?, ?)',
      [customer_name.trim(), customer_email.trim(), Number(totalAmount.toFixed(2)), 'pending']
    );
    const orderId = orderResult.insertId;

    for (const ci of checkedItems) {
      await conn.query(
        `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, total_price)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [orderId, ci.product_id, ci.product_name, ci.quantity, ci.unit_price, ci.total_price]
      );
    }

    await conn.commit();

    const [created] = await pool.query('SELECT * FROM orders WHERE id = ?', [orderId]);
    res.status(201).json({ message: 'Tạo đơn hàng thành công', data: created[0] });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ message: 'Lỗi tạo đơn hàng', error: err.message });
  } finally {
    conn.release();
  }
};

exports.updateOrderStatus = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body;
    if (!ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({
        message: 'Trạng thái không hợp lệ (chỉ nhận: pending, completed, cancelled)'
      });
    }

    const [result] = await pool.query('UPDATE orders SET status = ? WHERE id = ?', [status, id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Không tìm thấy đơn hàng' });
    }

    const [updated] = await pool.query('SELECT * FROM orders WHERE id = ?', [id]);
    res.json({ message: 'Cập nhật trạng thái đơn hàng thành công', data: updated[0] });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi cập nhật đơn hàng', error: err.message });
  }
};

exports.deleteOrder = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [result] = await pool.query('DELETE FROM orders WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Không tìm thấy đơn hàng' });
    }

    res.json({ message: 'Xóa đơn hàng thành công' });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi xóa đơn hàng', error: err.message });
  }
};

exports.recalculateOrderTotal = recalculateOrderTotal;