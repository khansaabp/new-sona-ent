const express = require('express');
const {
  createParty,
  getParties,
  getPartyById,
  updateParty,
  recordPartyPayment,
  deleteParty,
  updateLedgerEntry,
  deleteLedgerEntry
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
router.put('/:partyId/ledger/:entryId', protect, authorize('admin'), updateLedgerEntry);
router.delete('/:partyId/ledger/:entryId', protect, authorize('admin'), deleteLedgerEntry);

module.exports = router;
