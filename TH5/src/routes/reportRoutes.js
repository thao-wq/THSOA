const express = require('express');
const router = express.Router();
const authMiddleware = require('../middlewares/authMiddleware');
const reportController = require('../controllers/reportController');

router.use(authMiddleware);

router.get('/products', reportController.getAllProductReports);
router.get('/products/:id', reportController.getProductReportById);
router.post('/products', reportController.createProductReport);
router.delete('/products/:id', reportController.deleteProductReport);

router.get('/orders', reportController.getAllOrderReports);
router.get('/orders/:id', reportController.getOrderReportById);
router.post('/orders', reportController.createOrderReport);
router.delete('/orders/:id', reportController.deleteOrderReport);

module.exports = router;