const express = require('express');
const router = express.Router();
const { loginService, verifyTokenService } = require('../services/authService');
const authMiddleware = require('../middlewares/authMiddleware');

// Đăng nhập & sinh JWT: POST http://localhost:3000/
router.post('/', async (req, res) => {
  const { userName, password } = req.body;
  if (!userName || !password) {
    return res.status(400).json({ message: 'Thiếu userName hoặc password' });
  }

  try {
    const result = await loginService(userName, password);
    if (!result.ok) {
      return res.status(result.status).json({ message: result.message });
    }
    return res.status(200).json({ message: 'Đăng nhập thành công', ...result.data });
  } catch (err) {
    return res.status(500).json({ message: 'Lỗi server', error: err.message });
  }
});

// Xác thực token: GET/POST http://localhost:3000/auth
router.all('/auth', (req, res) => {
  const authHeader = req.headers['authorization'];
  const token =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.split(' ')[1]
      : req.body?.token;

  if (!token) {
    return res.status(401).json({ valid: false, message: 'Không có token' });
  }

  try {
    const decoded = verifyTokenService(token);
    return res.json({ valid: true, message: 'Token hợp lệ', decoded });
  } catch (err) {
    return res.status(403).json({ valid: false, message: 'Token không hợp lệ', error: err.message });
  }
});

// API "Hello World" được bảo vệ bởi Middleware JWT
router.get('/hello', authMiddleware, (req, res) => {
  res.type('text/plain').send('Hello World');
});

module.exports = router;