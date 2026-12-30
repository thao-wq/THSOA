const pool = require('../config/db');

const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL || 'http://localhost:3001';
const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL || 'http://localhost:3002';
const DEFAULT_COST_RATIO = Number(process.env.DEFAULT_COST_RATIO || 0.7);

async function fetchJson(url, authHeader) {
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: authHeader }
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function parsePositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

exports.getAllProductReports = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM product_reports ORDER BY id DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy danh sách báo cáo sản phẩm', error: err.message });
  }
};

exports.getProductReportById = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID báo cáo không hợp lệ' });

    const [rows] = await pool.query('SELECT * FROM product_reports WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy báo cáo sản phẩm' });
    }
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy chi tiết báo cáo sản phẩm', error: err.message });
  }
};

exports.getAllOrderReports = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM orders_reports ORDER BY id DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy danh sách báo cáo đơn hàng', error: err.message });
  }
};

exports.getOrderReportById = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID báo cáo không hợp lệ' });

    const [rows] = await pool.query('SELECT * FROM orders_reports WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy báo cáo đơn hàng' });
    }

    const [items] = await pool.query(
      'SELECT * FROM product_reports WHERE order_report_id = ? ORDER BY id ASC',
      [id]
    );
    res.json({ ...rows[0], product_reports: items });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy chi tiết báo cáo đơn hàng', error: err.message });
  }
};

exports.createOrderReport = async (req, res) => {
  try {
    const orderId = parsePositiveInt(req.body.order_id);
    if (!orderId) {
      return res.status(400).json({ message: 'Thiếu hoặc sai order_id' });
    }

    const orderRes = await fetchJson(`${ORDER_SERVICE_URL}/orders/${orderId}`, req.headers.authorization);
    if (!orderRes.ok) {
      return res.status(orderRes.status === 404 ? 404 : 502).json({
        message: orderRes.data.message || `Không lấy được đơn hàng #${orderId} từ TH4`
      });
    }

    const order = orderRes.data.data || orderRes.data;
    const orderItems = Array.isArray(order.items) ? order.items : [];

    const costRatio = req.body.cost_ratio !== undefined ? Number(req.body.cost_ratio) : DEFAULT_COST_RATIO;
    let totalRevenue = 0;
    let totalCost = 0;

    if (orderItems.length > 0) {
      for (const item of orderItems) {
        const rev = Number(item.total_price ?? Number(item.unit_price || 0) * Number(item.quantity || 0));
        const unitCost = req.body.unit_cost !== undefined ? Number(req.body.unit_cost) : Number(item.unit_price || 0) * costRatio;
        const itemCost = unitCost * Number(item.quantity || 0);
        totalRevenue += rev;
        totalCost += itemCost;
      }
    } else {
      totalRevenue = Number(order.total_amount || 0);
      totalCost = req.body.total_cost !== undefined ? Number(req.body.total_cost) : totalRevenue * costRatio;
    }

    totalRevenue = Number(totalRevenue.toFixed(2));
    totalCost = Number(totalCost.toFixed(2));
    const totalProfit = Number((totalRevenue - totalCost).toFixed(2));

    const [result] = await pool.query(
      `INSERT INTO orders_reports (order_id, total_revenue, total_cost, total_profit)
       VALUES (?, ?, ?, ?)`,
      [orderId, totalRevenue, totalCost, totalProfit]
    );

    const [created] = await pool.query('SELECT * FROM orders_reports WHERE id = ?', [result.insertId]);
    res.status(201).json({
      message: 'Tạo báo cáo đơn hàng thành công',
      data: created[0]
    });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi tạo báo cáo đơn hàng', error: err.message });
  }
};

exports.createProductReport = async (req, res) => {
  try {
    const productId = parsePositiveInt(req.body.product_id);
    if (!productId) {
      return res.status(400).json({ message: 'Thiếu hoặc sai product_id' });
    }

    const orderReportId = req.body.order_report_id ? parsePositiveInt(req.body.order_report_id) : null;

    const prodRes = await fetchJson(`${PRODUCT_SERVICE_URL}/products/${productId}`, req.headers.authorization);
    if (!prodRes.ok) {
      return res.status(prodRes.status === 404 ? 404 : 502).json({
        message: prodRes.data.message || `Không lấy được sản phẩm #${productId} từ TH3`
      });
    }
    const product = prodRes.data.data || prodRes.data;

    const itemsRes = await fetchJson(`${ORDER_SERVICE_URL}/order_items`, req.headers.authorization);
    const allItems = itemsRes.ok && Array.isArray(itemsRes.data) ? itemsRes.data : [];
    const matchedItems = allItems.filter((it) => Number(it.product_id) === productId);

    const totalSold =
      req.body.total_sold !== undefined
        ? Number(req.body.total_sold)
        : matchedItems.reduce((sum, it) => sum + Number(it.quantity || 0), 0);

    const revenue =
      req.body.revenue !== undefined
        ? Number(req.body.revenue)
        : matchedItems.length > 0
          ? matchedItems.reduce((sum, it) => sum + Number(it.total_price || 0), 0)
          : totalSold * Number(product.price || 0);

    const unitCost =
      req.body.unit_cost !== undefined
        ? Number(req.body.unit_cost)
        : Number(product.price || 0) * DEFAULT_COST_RATIO;

    const cost =
      req.body.cost !== undefined
        ? Number(req.body.cost)
        : totalSold * unitCost;

    const profit = Number((revenue - cost).toFixed(2));

    const [result] = await pool.query(
      `INSERT INTO product_reports (order_report_id, product_id, total_sold, revenue, cost, profit)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        orderReportId,
        productId,
        totalSold,
        Number(revenue.toFixed(2)),
        Number(cost.toFixed(2)),
        profit
      ]
    );

    const [created] = await pool.query('SELECT * FROM product_reports WHERE id = ?', [result.insertId]);
    res.status(201).json({
      message: 'Tạo báo cáo sản phẩm thành công',
      stock_remaining: Number(product.quantity ?? 0),
      data: created[0]
    });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi tạo báo cáo sản phẩm', error: err.message });
  }
};

exports.deleteProductReport = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID báo cáo không hợp lệ' });

    const [result] = await pool.query('DELETE FROM product_reports WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Không tìm thấy báo cáo sản phẩm' });
    }
    res.json({ message: 'Xóa báo cáo sản phẩm thành công' });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi xóa báo cáo sản phẩm', error: err.message });
  }
};

exports.deleteOrderReport = async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID báo cáo không hợp lệ' });

    const [result] = await pool.query('DELETE FROM orders_reports WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Không tìm thấy báo cáo đơn hàng' });
    }
    res.json({ message: 'Xóa báo cáo đơn hàng thành công' });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi xóa báo cáo đơn hàng', error: err.message });
  }
};