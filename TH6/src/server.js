const path = require('path');
const express = require('express');
require('dotenv').config();

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const AUTH_URL = process.env.AUTH_SERVICE_URL || 'http://localhost:3000';
const PRODUCT_URL = process.env.PRODUCT_SERVICE_URL || 'http://localhost:3001';
const ORDER_URL = process.env.ORDER_SERVICE_URL || 'http://localhost:3002';
const REPORT_URL = process.env.REPORT_SERVICE_URL || 'http://localhost:3003';

async function callService(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

// 1. Lấy token từ TH2
app.post('/api/flow/login', async (req, res) => {
  try {
    const result = await callService(`${AUTH_URL}/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body || {})
    });
    res.status(result.status).json(result.data);
  } catch (err) {
    res.status(503).json({ message: 'Không kết nối được TH2', error: err.message });
  }
});

// 2. Lấy danh sách sản phẩm từ TH3
app.get('/api/flow/products', async (req, res) => {
  try {
    const result = await callService(`${PRODUCT_URL}/products`, {
      headers: { Authorization: req.headers.authorization || '' }
    });
    res.status(result.status).json(result.data);
  } catch (err) {
    res.status(503).json({ message: 'Không kết nối được TH3', error: err.message });
  }
});

// 3. Quy trình mua hàng trọn gói (TH4 -> TH3 tồn kho -> TH4 status -> TH5 báo cáo)
app.post('/api/flow/checkout', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const { customer_name, customer_email, items = [], cost_ratio = 0.7, auto_complete = true } = req.body;
  const trace = [];

  try {
    if (!customer_name || !customer_email || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Thiếu customer_name, customer_email hoặc items' });
    }

    // Bước A: Tạo đơn hàng ở TH4 (kèm kiểm tra tồn kho qua TH3)
    const orderRes = await callService(`${ORDER_URL}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: authHeader },
      body: JSON.stringify({ customer_name, customer_email, items })
    });
    trace.push({ step: 'POST /orders (TH4)', status: orderRes.status, data: orderRes.data });
    if (!orderRes.ok) return res.status(orderRes.status).json({ message: 'Tạo đơn thất bại', trace });

    const order = orderRes.data.data || orderRes.data;
    const orderId = order.id;

    // Bước B: Thêm order_items & trừ tồn kho ở TH3 (PUT /products/:id)
    const addedItems = [];
    for (const item of items) {
      const productId = Number(item.product_id);
      const quantity = Number(item.quantity);

      const prodRes = await callService(`${PRODUCT_URL}/products/${productId}`, {
        headers: { Authorization: authHeader }
      });
      const product = prodRes.data.data || prodRes.data;
      const currentQty = Number(product.quantity ?? 0);
      const unitPrice = Number(item.unit_price ?? product.price ?? 0);

      const itemRes = await callService(`${ORDER_URL}/order_items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: authHeader },
        body: JSON.stringify({ order_id: orderId, product_id: productId, quantity, unit_price: unitPrice })
      });
      trace.push({ step: `POST /order_items product=${productId} (TH4)`, status: itemRes.status, data: itemRes.data });

      const nextQty = Math.max(0, currentQty - quantity);
      const stockRes = await callService(`${PRODUCT_URL}/products/${productId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: authHeader },
        body: JSON.stringify({ quantity: nextQty })
      });
      trace.push({ step: `PUT /products/${productId} qty=${nextQty} (TH3)`, status: stockRes.status, data: stockRes.data });

      addedItems.push({ product_id: productId, quantity, unit_price: unitPrice, product });
    }

    // Bước C: Cập nhật trạng thái đơn hàng sau thanh toán/vận chuyển
    if (auto_complete) {
      const statusRes = await callService(`${ORDER_URL}/orders/${orderId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: authHeader },
        body: JSON.stringify({ status: 'completed' })
      });
      trace.push({ step: `PUT /orders/${orderId} completed (TH4)`, status: statusRes.status, data: statusRes.data });
    }

    // Bước D: Tạo báo cáo đơn hàng & báo cáo từng sản phẩm ở TH5
    const orderReportRes = await callService(`${REPORT_URL}/reports/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: authHeader },
      body: JSON.stringify({ order_id: orderId, cost_ratio })
    });
    trace.push({ step: 'POST /reports/orders (TH5)', status: orderReportRes.status, data: orderReportRes.data });
    const orderReportId = orderReportRes.data?.data?.id || null;

    for (const it of addedItems) {
      const revenue = Number((it.quantity * it.unit_price).toFixed(2));
      const cost = Number((revenue * Number(cost_ratio)).toFixed(2));
      const prodReportRes = await callService(`${REPORT_URL}/reports/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: authHeader },
        body: JSON.stringify({
          order_report_id: orderReportId,
          product_id: it.product_id,
          total_sold: it.quantity,
          revenue,
          cost
        })
      });
      trace.push({ step: `POST /reports/products product=${it.product_id} (TH5)`, status: prodReportRes.status, data: prodReportRes.data });
    }

    res.status(201).json({
      message: 'Hoàn tất quy trình mua hàng & báo cáo SOA',
      order_id: orderId,
      trace
    });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi thực thi quy trình', error: err.message, trace });
  }
});

// 4. Lấy thống kê báo cáo từ TH5
app.get('/api/flow/reports', async (req, res) => {
  try {
    const headers = { Authorization: req.headers.authorization || '' };
    const [ordersRep, productsRep] = await Promise.all([
      callService(`${REPORT_URL}/reports/orders`, { headers }),
      callService(`${REPORT_URL}/reports/products`, { headers })
    ]);
    res.json({
      orders_reports: ordersRep.data,
      product_reports: productsRep.data
    });
  } catch (err) {
    res.status(503).json({ message: 'Không kết nối được TH5', error: err.message });
  }
});

const PORT = Number(process.env.PORT || 3004);
app.listen(PORT, () => {
  console.log(`TH6 Orchestrator & Client chạy tại http://localhost:${PORT}`);
});