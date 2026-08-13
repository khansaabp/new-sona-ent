const express = require('express');
const {
  createPurchaseBill,
  getPurchaseBills,
  getPurchaseBillById,
  recordPurchasePayment
} = require('../controllers/purchaseController');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(protect, authorize('admin', 'staff'));

router.post('/', createPurchaseBill);
router.get('/', getPurchaseBills);
router.get('/:id', getPurchaseBillById);
router.put('/:id/pay', recordPurchasePayment);

module.exports = router;