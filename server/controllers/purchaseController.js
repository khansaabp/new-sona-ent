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
    if (bill.isDeleted && req.user.role !== 'admin') {
      return res.status(404).json({ message: 'Purchase bill not found' });
    }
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

// @desc    Edit a purchase bill — date, products, quantities, prices, discount.
//          Reconciles stock (only the delta per product moves) and adjusts the
//          party's ledger with a single 'adjustment' entry for the net change,
//          rather than rewriting historical entries.
// @route   PUT /api/purchases/:id
// @access  Private/Admin/Staff
const updatePurchaseBill = async (req, res, next) => {
  try {
    const { items, discount, billDate, notes } = req.body;

    const bill = await PurchaseBill.findById(req.params.id);
    if (!bill) return res.status(404).json({ message: 'Purchase bill not found' });
    if (bill.isDeleted) return res.status(400).json({ message: 'Cannot edit a deleted purchase bill' });

    const oldGrandTotal = bill.grandTotal;

    // If items were changed, reconcile stock by the delta per product only
    if (items && items.length > 0) {
      const oldQtyByProduct = {};
      bill.items.forEach((i) => {
        oldQtyByProduct[i.product.toString()] = (oldQtyByProduct[i.product.toString()] || 0) + i.quantity;
      });

      const newQtyByProduct = {};
      items.forEach((i) => {
        newQtyByProduct[i.product] = (newQtyByProduct[i.product] || 0) + Number(i.quantity);
      });

      const allProductIds = new Set([...Object.keys(oldQtyByProduct), ...Object.keys(newQtyByProduct)]);

      // Validate before applying anything — don't leave stock half-adjusted on error
      for (const productId of allProductIds) {
        const oldQty = oldQtyByProduct[productId] || 0;
        const newQty = newQtyByProduct[productId] || 0;
        const delta = newQty - oldQty;
        if (delta < 0) {
          const product = await Product.findById(productId);
          if (product && product.stock + delta < 0) {
            return res.status(400).json({
              message: `Cannot reduce quantity for ${product.name}: current stock (${product.stock}) is lower than the reduction (${Math.abs(delta)}). Some of this stock may have already been sold.`
            });
          }
        }
      }

      // Apply stock deltas
      let subtotal = 0;
      const newBillItems = [];
      for (const item of items) {
        const product = await Product.findById(item.product);
        if (!product) return res.status(404).json({ message: `Product not found: ${item.product}` });

        const oldQty = oldQtyByProduct[item.product] || 0;
        const newQty = Number(item.quantity);
        // Only apply each product's net delta once (handled per-product below via allProductIds loop instead
        // of per-line, since a product could theoretically appear once per line here — simplify by summing)
        const purchasePrice = Number(item.purchasePrice);
        const lineTotal = purchasePrice * newQty;
        subtotal += lineTotal;

        newBillItems.push({
          product: product._id,
          name: product.name,
          sku: product.sku,
          quantity: newQty,
          purchasePrice,
          taxRate: product.taxRate || 0,
          lineTotal
        });
      }

      // Apply the actual stock deltas (one write per unique product)
      for (const productId of allProductIds) {
        const delta = (newQtyByProduct[productId] || 0) - (oldQtyByProduct[productId] || 0);
        if (delta !== 0) {
          await Product.findByIdAndUpdate(productId, { $inc: { stock: delta } });
        }
      }

      bill.items = newBillItems;
      bill.subtotal = Math.round(subtotal * 100) / 100;
    }

    if (discount !== undefined) bill.discount = Number(discount);
    if (billDate !== undefined) bill.billDate = billDate;
    if (notes !== undefined) bill.notes = notes;

    bill.grandTotal = Math.round((bill.subtotal - bill.discount) * 100) / 100;
    await bill.save();

    // Adjust the party's ledger for the CHANGE in grandTotal only
    const delta = Math.round((bill.grandTotal - oldGrandTotal) * 100) / 100;
    if (delta !== 0) {
      const party = await Party.findById(bill.party);
      party.currentBalance += delta;
      await party.save();

      await LedgerEntry.create({
        party: party._id,
        type: 'adjustment',
        refModel: 'PurchaseBill',
        refId: bill._id,
        description: `Purchase Bill ${bill.billNumber} edited (${delta > 0 ? 'increased' : 'decreased'} by ${formatAmount(Math.abs(delta))})`,
        debit: delta > 0 ? delta : 0,
        credit: delta < 0 ? Math.abs(delta) : 0,
        balanceAfter: party.currentBalance,
        recordedBy: req.user._id
      });
    }

    res.json(bill);
  } catch (err) {
    next(err);
  }
};

// @desc    Delete a purchase bill — reverses the stock it added and reverses its
//          net effect on the party's ledger with an adjustment entry (audit trail
//          preserved; historical entries are never rewritten or removed).
// @route   DELETE /api/purchases/:id
// @access  Private/Admin
const deletePurchaseBill = async (req, res, next) => {
  try {
    const bill = await PurchaseBill.findById(req.params.id);
    if (!bill) return res.status(404).json({ message: 'Purchase bill not found' });
    if (bill.isDeleted) return res.status(400).json({ message: 'This purchase bill is already deleted' });

    // Validate stock can be safely reversed before making any changes
    for (const item of bill.items) {
      const product = await Product.findById(item.product);
      if (product && product.stock - item.quantity < 0) {
        return res.status(400).json({
          message: `Cannot delete: ${product.name} only has ${product.stock} in stock, but this bill added ${item.quantity}. Some of it has already been sold.`
        });
      }
    }

    for (const item of bill.items) {
      await Product.findByIdAndUpdate(item.product, { $inc: { stock: -item.quantity } });
    }

    // Net effect this bill has had on the party's balance equals its current amountDue
    // (grandTotal minus everything paid against it so far) — see reasoning in docs.
    const netEffect = bill.payment.amountDue;

    if (netEffect !== 0) {
      const party = await Party.findById(bill.party);
      party.currentBalance -= netEffect;
      await party.save();

      await LedgerEntry.create({
        party: party._id,
        type: 'adjustment',
        refModel: 'PurchaseBill',
        refId: bill._id,
        description: `Purchase Bill ${bill.billNumber} deleted (reversed)`,
        credit: netEffect,
        balanceAfter: party.currentBalance,
        recordedBy: req.user._id
      });
    }

    bill.isDeleted = true;
    await bill.save();

    res.json({ message: `Purchase bill ${bill.billNumber} deleted and reversed` });
  } catch (err) {
    next(err);
  }
};

const formatAmount = (n) => `₹${n.toFixed(2)}`;

module.exports = {
  createPurchaseBill,
  getPurchaseBills,
  getPurchaseBillById,
  recordPurchasePayment,
  updatePurchaseBill,
  deletePurchaseBill
};
