const express = require('express');
require('dotenv').config();
const apiRouter = require('./routes/apiRouter');

const app = express();
app.use(express.json());
app.use('/', apiRouter);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server chạy tại http://localhost:${PORT}`);
});