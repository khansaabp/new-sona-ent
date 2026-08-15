const express = require('express');
const {
  createParty,
  getParties,
  getPartyById,
  updateParty,
  recordPartyPayment,
  deleteParty
} = require('../controllers/partyController');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(protect, authorize('admin', 'staff'));

router.post('/', createParty);
router.get('/', getParties);
router.get('/:id', getPartyById);
router.put('/:id', updateParty);
router.put('/:id/pay', recordPartyPayment);
router.delete('/:id', protect, authorize('admin'), deleteParty);

module.exports = router;
