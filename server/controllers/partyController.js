const Party = require('../models/Party');
const LedgerEntry = require('../models/LedgerEntry');

// @desc    Create a new party (supplier)
// @route   POST /api/parties
// @access  Private/Admin/Staff
const createParty = async (req, res, next) => {
  try {
    const { name, phone, email, gstin, address, openingBalance, notes } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Party name is required' });
    }

    const party = await Party.create({
      name: name.trim(),
      phone,
      email,
      gstin,
      address,
      notes,
      currentBalance: Number(openingBalance || 0)
    });

    // Record the opening balance as the first ledger entry, if non-zero
    if (Number(openingBalance || 0) !== 0) {
      await LedgerEntry.create({
        party: party._id,
        type: 'opening_balance',
        description: 'Opening balance',
        debit: Number(openingBalance) > 0 ? Number(openingBalance) : 0,
        credit: Number(openingBalance) < 0 ? Math.abs(Number(openingBalance)) : 0,
        balanceAfter: party.currentBalance,
        recordedBy: req.user._id
      });
    }

    res.status(201).json(party);
  } catch (err) {
    next(err);
  }
};

// @desc    Get all parties with balances
// @route   GET /api/parties
// @access  Private/Admin/Staff
const getParties = async (req, res, next) => {
  try {
    const { keyword } = req.query;
    const query = { isActive: true };
    if (keyword) {
      query.$or = [
        { name: { $regex: keyword, $options: 'i' } },
        { phone: { $regex: keyword, $options: 'i' } },
        { email: { $regex: keyword, $options: 'i' } }
      ];
    }
    const parties = await Party.find(query).sort({ name: 1 });
    res.json(parties);
  } catch (err) {
    next(err);
  }
};

// @desc    Get a single party with full ledger history
// @route   GET /api/parties/:id
// @access  Private/Admin/Staff
const getPartyById = async (req, res, next) => {
  try {
    const party = await Party.findById(req.params.id);
    if (!party) return res.status(404).json({ message: 'Party not found' });

    const ledger = await LedgerEntry.find({ party: party._id }).sort({ date: 1, createdAt: 1 });

    res.json({ party, ledger });
  } catch (err) {
    next(err);
  }
};

// @desc    Update party details (not balance directly — balance only moves via bills/payments)
// @route   PUT /api/parties/:id
// @access  Private/Admin
const updateParty = async (req, res, next) => {
  try {
    const party = await Party.findById(req.params.id);
    if (!party) return res.status(404).json({ message: 'Party not found' });

    const { name, phone, email, gstin, address, notes, isActive } = req.body;
    if (name !== undefined) party.name = name;
    if (phone !== undefined) party.phone = phone;
    if (email !== undefined) party.email = email;
    if (gstin !== undefined) party.gstin = gstin;
    if (address !== undefined) party.address = { ...party.address, ...address };
    if (notes !== undefined) party.notes = notes;
    if (typeof isActive === 'boolean') party.isActive = isActive;

    const updated = await party.save();
    res.json(updated);
  } catch (err) {
    next(err);
  }
};

// @desc    Record a standalone payment to a party (not tied to a specific bill,
//          reduces the oldest outstanding balance generally)
// @route   PUT /api/parties/:id/pay
// @access  Private/Admin/Staff
const recordPartyPayment = async (req, res, next) => {
  try {
    const { amount, method, notes } = req.body;
    if (!amount || amount <= 0) {
      return res.status(400).json({ message: 'Payment amount must be greater than zero' });
    }

    const party = await Party.findById(req.params.id);
    if (!party) return res.status(404).json({ message: 'Party not found' });

    party.currentBalance -= Number(amount);
    await party.save();

    const entry = await LedgerEntry.create({
      party: party._id,
      type: 'payment',
      description: notes || `Payment made${method ? ' via ' + method : ''}`,
      credit: Number(amount),
      balanceAfter: party.currentBalance,
      recordedBy: req.user._id
    });

    res.json({ party, entry });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete a party (soft delete — deactivates, preserves ledger/purchase history)
// @route   DELETE /api/parties/:id
// @access  Private/Admin
const deleteParty = async (req, res, next) => {
  try {
    const party = await Party.findById(req.params.id);
    if (!party) return res.status(404).json({ message: 'Party not found' });

    if (party.currentBalance !== 0) {
      return res.status(400).json({
        message: `Cannot delete: this party still has an outstanding balance of ₹${party.currentBalance.toFixed(2)}. Settle the balance first, or contact support to force-remove.`
      });
    }

    party.isActive = false;
    await party.save();

    res.json({ message: `${party.name} deactivated. Ledger and purchase history preserved.` });
  } catch (err) {
    next(err);
  }
};

// Recomputes balanceAfter for every ledger entry of a party, in chronological order,
// and syncs the party's currentBalance to the final running total.
// Call this after any manual edit/delete of a ledger entry.
const recalculatePartyLedger = async (partyId) => {
  const entries = await LedgerEntry.find({ party: partyId }).sort({ date: 1, createdAt: 1 });

  let runningBalance = 0;
  for (const entry of entries) {
    runningBalance += entry.debit - entry.credit;
    if (entry.balanceAfter !== runningBalance) {
      entry.balanceAfter = runningBalance;
      await entry.save();
    }
  }

  await Party.findByIdAndUpdate(partyId, { currentBalance: runningBalance });
  return runningBalance;
};

// @desc    Edit a manually-recorded ledger entry (opening balance, standalone payment, or adjustment).
//          Entries generated from a purchase bill cannot be edited here — edit the bill instead,
//          so the bill and ledger never fall out of sync.
// @route   PUT /api/parties/:partyId/ledger/:entryId
// @access  Private/Admin
const updateLedgerEntry = async (req, res, next) => {
  try {
    const { partyId, entryId } = req.params;
    const { description, debit, credit, date } = req.body;

    const entry = await LedgerEntry.findOne({ _id: entryId, party: partyId });
    if (!entry) return res.status(404).json({ message: 'Ledger entry not found' });

    if (entry.refModel === 'PurchaseBill') {
      return res.status(400).json({
        message: 'This entry was generated from a purchase bill. Edit the bill itself instead so the ledger stays in sync.'
      });
    }

    if (description !== undefined) {
      if (!description.trim()) return res.status(400).json({ message: 'Description cannot be empty' });
      entry.description = description.trim();
    }
    if (debit !== undefined) entry.debit = Math.max(0, Number(debit) || 0);
    if (credit !== undefined) entry.credit = Math.max(0, Number(credit) || 0);
    if (date !== undefined) entry.date = new Date(date);

    if (entry.debit > 0 && entry.credit > 0) {
      return res.status(400).json({ message: 'An entry cannot have both a debit and a credit amount' });
    }

    await entry.save();

    const newBalance = await recalculatePartyLedger(partyId);

    res.json({ message: 'Ledger entry updated', entry, newBalance });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete a manually-recorded ledger entry
// @route   DELETE /api/parties/:partyId/ledger/:entryId
// @access  Private/Admin
const deleteLedgerEntry = async (req, res, next) => {
  try {
    const { partyId, entryId } = req.params;

    const entry = await LedgerEntry.findOne({ _id: entryId, party: partyId });
    if (!entry) return res.status(404).json({ message: 'Ledger entry not found' });

    if (entry.refModel === 'PurchaseBill') {
      return res.status(400).json({
        message: 'This entry was generated from a purchase bill. Delete the bill itself instead so the ledger stays in sync.'
      });
    }

    await entry.deleteOne();
    const newBalance = await recalculatePartyLedger(partyId);

    res.json({ message: 'Ledger entry deleted', newBalance });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createParty,
  getParties,
  getPartyById,
  updateParty,
  recordPartyPayment,
  deleteParty,
  updateLedgerEntry,
  deleteLedgerEntry
};
