const { verifyTokenService } = require('../services/authService');

function authMiddleware(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      message: 'Thiếu hoặc sai định dạng Authorization: Bearer <token>'
    });
  }

  const token = authHeader.split(' ')[1];
  try {
    req.user = verifyTokenService(token);
    next();
  } catch (err) {
    return res.status(403).json({
      message: 'Token không hợp lệ hoặc đã hết hạn',
      error: err.message
    });
  }
}

module.exports = authMiddleware;