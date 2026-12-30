const jwt = require('jsonwebtoken');
const db = require('../config/db');

async function loginService(userName, encodedPassword) {
  const [rows] = await db.query(
    'SELECT IdUser, UserName, Password, Token FROM User WHERE UserName = ? LIMIT 1',
    [userName]
  );

  if (rows.length === 0) {
    return { ok: false, status: 401, message: 'Sai userName hoặc password' };
  }

  const user = rows[0];
  if (user.Password !== encodedPassword) {
    return { ok: false, status: 401, message: 'Sai userName hoặc password' };
  }

  const token = jwt.sign(
    { idUser: user.IdUser, userName: user.UserName },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '1h' }
  );

  await db.query('UPDATE User SET Token = ? WHERE IdUser = ?', [
    token.slice(0, 255),
    user.IdUser
  ]);

  return {
    ok: true,
    status: 200,
    data: { idUser: user.IdUser, userName: user.UserName, token }
  };
}

function verifyTokenService(token) {
  return jwt.verify(token, process.env.JWT_SECRET);
}

module.exports = { loginService, verifyTokenService };