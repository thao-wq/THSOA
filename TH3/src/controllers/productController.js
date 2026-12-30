const pool = require('../config/db');

exports.getAllProducts = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM products ORDER BY id DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy danh sách sản phẩm', error: err.message });
  }
};

exports.getProductById = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'ID sản phẩm không hợp lệ' });
    }

    const [rows] = await pool.query('SELECT * FROM products WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy sản phẩm' });
    }

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy chi tiết sản phẩm', error: err.message });
  }
};

exports.createProduct = async (req, res) => {
  try {
    const { name, description = '', price, quantity } = req.body;
    if (!name || price === undefined || quantity === undefined) {
      return res.status(400).json({
        message: 'Vui lòng cung cấp đầy đủ name, price, quantity'
      });
    }

    const [result] = await pool.query(
      'INSERT INTO products (name, description, price, quantity) VALUES (?, ?, ?, ?)',
      [name.trim(), description, Number(price), Number(quantity)]
    );

    const [rows] = await pool.query('SELECT * FROM products WHERE id = ?', [result.insertId]);
    res.status(201).json({
      message: 'Thêm sản phẩm thành công',
      data: rows[0]
    });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi thêm sản phẩm', error: err.message });
  }
};

exports.updateProduct = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'ID sản phẩm không hợp lệ' });
    }

    const [existing] = await pool.query('SELECT * FROM products WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy sản phẩm' });
    }

    const current = existing[0];
    const name = req.body.name !== undefined ? String(req.body.name).trim() : current.name;
    const description = req.body.description !== undefined ? req.body.description : current.description;
    const price = req.body.price !== undefined ? Number(req.body.price) : current.price;
    const quantity = req.body.quantity !== undefined ? Number(req.body.quantity) : current.quantity;

    await pool.query(
      'UPDATE products SET name = ?, description = ?, price = ?, quantity = ? WHERE id = ?',
      [name, description, price, quantity, id]
    );

    const [updated] = await pool.query('SELECT * FROM products WHERE id = ?', [id]);
    res.json({
      message: 'Cập nhật sản phẩm thành công',
      data: updated[0]
    });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi cập nhật sản phẩm', error: err.message });
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'ID sản phẩm không hợp lệ' });
    }

    const [result] = await pool.query('DELETE FROM products WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Không tìm thấy sản phẩm' });
    }

    res.json({ message: 'Xóa sản phẩm thành công' });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi xóa sản phẩm', error: err.message });
  }
};