const express = require('express');
require('dotenv').config();

const orderRoutes = require('./routes/orderRoutes');
const orderItemRoutes = require('./routes/orderItemRoutes');

const app = express();
app.use(express.json());

app.use('/orders', orderRoutes);
app.use('/order_items', orderItemRoutes);

const PORT = Number(process.env.PORT || 3002);
app.listen(PORT, () => {
  console.log(`Order Service đang chạy tại http://localhost:${PORT}`);
});