const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://localhost:3000';

async function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        message: 'Thiếu hoặc sai định dạng Authorization header (Bearer <token>)'
      });
    }

    const response = await fetch(`${AUTH_SERVICE_URL}/auth`, {
      method: 'GET',
      headers: {
        Authorization: authHeader
      }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.valid) {
      return res.status(401).json({
        message: data.message || 'Token không hợp lệ hoặc đã hết hạn'
      });
    }

    req.user = data.decoded || null;
    next();
  } catch (err) {
    return res.status(503).json({
      message: 'Không thể kết nối tới dịch vụ xác thực (TH2)',
      error: err.message
    });
  }
}

module.exports = authMiddleware;