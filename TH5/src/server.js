const express = require('express');
require('dotenv').config();

const reportRoutes = require('./routes/reportRoutes');

const app = express();
app.use(express.json());

app.use('/reports', reportRoutes);

const PORT = Number(process.env.PORT || 3003);
app.listen(PORT, () => {
  console.log(`Reporting Service đang chạy tại http://localhost:${PORT}`);
});