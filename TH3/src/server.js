const express = require('express');
require('dotenv').config();
const apiRouter = require('./routes/apiRouter');
const app = express();
app.use(express.json());
app.use('/products', apiRouter);
const PORT = Number(process.env.PORT || 3001);
app.listen(PORT, () => {
  console.log(`Product Service đang chạy tại http://localhost:${PORT}`);
});
