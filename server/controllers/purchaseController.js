const PurchaseBill = require('../models/PurchaseBill');
const Party = require('../models/Party');
const Product = require('../models/Product');
const LedgerEntry = require('../models/LedgerEntry');

const generateBillNumber = async () => {
  const today = new Date();
  const datePart = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(
    today.getDate()
  ).padStart(2, '0')}`;
  const countToday = await PurchaseBill.countDocuments({
    billNumber: { $regex: `^PB-${datePart}` }
  });
  const seq = String(countToday + 1).padStart(4, '0');
  return `PB-${datePart}-${seq}`;
};

// @desc    Create a purchase bill — buys stock from a party, increases inventory,
//          and records the amount owed (or paid) against that party's ledger.
// @route   POST /api/purchases
// @access  Private/Admin/Staff
const createPurchaseBill = async (req, res, next) => {
  try {
    const { partyId, items, discount = 0, payment, notes, billDate } = req.body;

    if (!partyId) return res.status(400).json({ message: 'Party is required' });
    if (!items || items.length === 0) {
      return res.status(400).json({ message: 'At least one product is required' });
    }

    const party = await Party.findById(partyId);
    if (!party) return res.status(404).json({ message: 'Party not found' });

    let subtotal = 0;
    const billItems = [];

    for (const item of items) {
      const product = await Product.findById(item.product);
      if (!product) {
        return res.status(404).json({ message: `Product not found: ${item.product}` });
      }

      const purchasePrice = Number(item.purchasePrice);
      if (isNaN(purchasePrice) || purchasePrice < 0) {
        return res.status(400).json({ message: `Invalid purchase price for ${product.name}` });
      }

      const lineTotal = purchasePrice * item.quantity;
      subtotal += lineTotal;

      billItems.push({
        product: product._id,
        name: product.name,
        sku: product.sku,
        quantity: item.quantity,
        purchasePrice,
        taxRate: product.taxRate || 0,
        lineTotal
      });

      // Purchases INCREASE stock (opposite of sales orders)
      product.stock += item.quantity;
      await product.save();
    }

    const grandTotal = Math.round((subtotal - Number(discount || 0)) * 100) / 100;
    const amountPaid = Number(payment?.amountPaid || 0);

    const billNumber = await generateBillNumber();

    const bill = await PurchaseBill.create({
      billNumber,
      party: party._id,
      partyName: party.name,
      items: billItems,
      subtotal: Math.round(subtotal * 100) / 100,
      discount: Number(discount || 0),
      grandTotal,
      payment: {
        amountPaid,
        method: payment?.method || 'credit'
      },
      billDate: billDate || new Date(),
      notes,
      createdBy: req.user._id
    });

    // Ledger: the full bill amount increases what we owe the party
    party.currentBalance += grandTotal;
    await party.save();

    await LedgerEntry.create({
      party: party._id,
      type: 'purchase',
      refModel: 'PurchaseBill',
      refId: bill._id,
      description: `Purchase Bill ${bill.billNumber}`,
      debit: grandTotal,
      balanceAfter: party.currentBalance,
      recordedBy: req.user._id
    });

    // If part/all was paid immediately, record that as a separate credit entry
    if (amountPaid > 0) {
      party.currentBalance -= amountPaid;
      await party.save();

      await LedgerEntry.create({
        party: party._id,
        type: 'payment',
        refModel: 'PurchaseBill',
        refId: bill._id,
        description: `Payment against ${bill.billNumber}`,
        credit: amountPaid,
        balanceAfter: party.currentBalance,
        recordedBy: req.user._id
      });
    }

    res.status(201).json(bill);
  } catch (err) {
    next(err);
  }
};

// @desc    Get all purchase bills, optionally filtered by party
// @route   GET /api/purchases
// @access  Private/Admin/Staff
const getPurchaseBills = async (req, res, next) => {
  try {
    const { partyId, page = 1, limit = 20 } = req.query;
    const query = { isDeleted: { $ne: true } };
    if (partyId) query.party = partyId;

    const skip = (Number(page) - 1) * Number(limit);
    const [bills, total] = await Promise.all([
      PurchaseBill.find(query).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)),
      PurchaseBill.countDocuments(query)
    ]);

    res.json({ bills, page: Number(page), pages: Math.ceil(total / Number(limit)), total });
  } catch (err) {
    next(err);
  }
};

// @desc    Get a single purchase bill
// @route   GET /api/purchases/:id
// @access  Private/Admin/Staff
const getPurchaseBillById = async (req, res, next) => {
  try {
    const bill = await PurchaseBill.findById(req.params.id).populate('party', 'name phone email gstin address');
    if (!bill) return res.status(404).json({ message: 'Purchase bill not found' });
    res.json(bill);
  } catch (err) {
    next(err);
  }
};

// @desc    Record a payment against a specific purchase bill
// @route   PUT /api/purchases/:id/pay
// @access  Private/Admin/Staff
const recordPurchasePayment = async (req, res, next) => {
  try {
    const { amount } = req.body;
    if (!amount || amount <= 0) {
      return res.status(400).json({ message: 'Payment amount must be greater than zero' });
    }

    const bill = await PurchaseBill.findById(req.params.id);
    if (!bill) return res.status(404).json({ message: 'Purchase bill not found' });

    if (Number(amount) > bill.payment.amountDue) {
      return res.status(400).json({ message: `Amount exceeds balance due (${bill.payment.amountDue})` });
    }

    bill.payment.amountPaid += Number(amount);
    await bill.save();

    const party = await Party.findById(bill.party);
    party.currentBalance -= Number(amount);
    await party.save();

    await LedgerEntry.create({
      party: party._id,
      type: 'payment',
      refModel: 'PurchaseBill',
      refId: bill._id,
      description: `Payment against ${bill.billNumber}`,
      credit: Number(amount),
      balanceAfter: party.currentBalance,
      recordedBy: req.user._id
    });

    res.json(bill);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createPurchaseBill,
  getPurchaseBills,
  getPurchaseBillById,
  recordPurchasePayment
};