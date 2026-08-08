const express = require('express');
const User = require('../models/User');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

// @desc Get all users (admin)
router.get('/', protect, authorize('admin'), async (req, res, next) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    res.json(users);
  } catch (err) {
    next(err);
  }
});
// @desc Get all customers with order stats (admin)
// @route GET /api/users/customers

// @desc Admin manually creates a customer
// @route POST /api/users/customers
// @desc Admin manually creates a customer
// @route POST /api/users/customers
router.post('/customers', protect, authorize('admin'), async (req, res, next) => {
  try {
    const { name, email, phone, password, address } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Name is required' });
    }

    if (!email && !phone) {
      return res.status(400).json({ message: 'Either email or phone number is required' });
    }

    // Only check for duplicates if an email was actually provided
    if (email && email.trim()) {
      const existing = await User.findOne({ email: email.toLowerCase().trim() });
      if (existing) {
        return res.status(400).json({ message: 'A user with this email already exists' });
      }
    }
   if (phone && phone.trim()) {
      const existingPhone = await User.findOne({ phone: phone.trim() });
      if (existingPhone) {
        return res.status(400).json({ message: 'A customer with this phone number already exists' });
      }
    }
    // If admin doesn't set a password, generate a random one
    const finalPassword = password && password.length >= 6
      ? password
      : Math.random().toString(36).slice(-8);

    const customer = await User.create({
      name: name.trim(),
      email: email && email.trim() ? email.toLowerCase().trim() : undefined,
      phone,
      address,
      password: finalPassword,
      role: 'customer'
    });

    res.status(201).json({
      customer: customer.toSafeObject(),
      temporaryPassword: password ? undefined : finalPassword
    });
  } catch (err) {
    next(err);
  }
});

// @desc Admin edits full customer profile
// @route PUT /api/users/customers/:id
router.put('/customers/:id', protect, authorize('admin'), async (req, res, next) => {
  try {
    const { name, email, phone, address, isActive } = req.body;

    const customer = await User.findOne({ _id: req.params.id, role: 'customer' });
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    if (name !== undefined) {
      if (!name.trim()) {
        return res.status(400).json({ message: 'Name cannot be empty' });
      }
      customer.name = name.trim();
    }

    // Handle email change with duplicate check (email is optional)
    if (email !== undefined) {
      const trimmedEmail = email && email.trim() ? email.toLowerCase().trim() : undefined;

      if (trimmedEmail && trimmedEmail !== customer.email) {
        const existing = await User.findOne({ email: trimmedEmail, _id: { $ne: customer._id } });
        if (existing) {
          return res.status(400).json({ message: 'A user with this email already exists' });
        }
      }
      customer.email = trimmedEmail;
    }

    // Handle phone change with duplicate check (phone is unique+sparse)
    if (phone !== undefined) {
      const trimmedPhone = phone && phone.trim() ? phone.trim() : undefined;

      if (trimmedPhone && trimmedPhone !== customer.phone) {
        const existing = await User.findOne({ phone: trimmedPhone, _id: { $ne: customer._id } });
        if (existing) {
          return res.status(400).json({ message: 'A user with this phone number already exists' });
        }
      }
      customer.phone = trimmedPhone;
    }

    // Must retain at least one contact method
    if (!customer.email && !customer.phone) {
      return res.status(400).json({ message: 'Customer must have either an email or a phone number' });
    }

    if (address !== undefined) {
      customer.address = { ...customer.address, ...address };
    }

    if (typeof isActive === 'boolean') {
      customer.isActive = isActive;
    }

    const updated = await customer.save();
    res.json(updated.toSafeObject());
  } catch (err) {
    next(err);
  }
});

// @desc Admin deletes a customer (soft delete — deactivates, preserves order history)
// @route DELETE /api/users/customers/:id
router.delete('/customers/:id', protect, authorize('admin'), async (req, res, next) => {
  try {
    const Order = require('../models/Order');

    const customer = await User.findOne({ _id: req.params.id, role: 'customer' });
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const orderCount = await Order.countDocuments({ customer: customer._id, isDeleted: { $ne: true } });

    if (orderCount > 0) {
      // Customer has order/invoice history — soft delete only, to preserve financial records
      customer.isActive = false;
      customer.email = customer.email ? `deleted_${Date.now()}_${customer.email}` : undefined;
      customer.phone = customer.phone ? `deleted_${Date.now()}_${customer.phone}` : undefined;
      customer.adminNotes = `${customer.adminNotes ? customer.adminNotes + '\n\n' : ''}[Deleted on ${new Date().toLocaleString('en-IN')} by admin]`;
      await customer.save();

      return res.json({
        message: `Customer deactivated. ${orderCount} order(s) on record were preserved for accounting purposes.`,
        softDeleted: true
      });
    }

    // No orders at all — safe to fully remove
    await customer.deleteOne();
    res.json({ message: 'Customer permanently deleted (no order history existed)', softDeleted: false });
  } catch (err) {
    next(err);
  }
});

router.get('/customers', protect, authorize('admin'), async (req, res, next) => {
  try {
    const Order = require('../models/Order');
    const nlpService = require('../utils/nlpService');
    const { keyword, sort, dateFrom, dateTo } = req.query;

    // Build sort option
    let sortOption = { createdAt: -1 }; // default: newest first
    if (sort === 'name_asc') sortOption = { name: 1 };
    if (sort === 'name_desc') sortOption = { name: -1 };
    if (sort === 'street_asc') sortOption = { 'address.street': 1 };
    if (sort === 'street_desc') sortOption = { 'address.street': -1 };
    if (sort === 'oldest') sortOption = { createdAt: 1 };
    if (sort === 'newest') sortOption = { createdAt: -1 };

    // Build date range filter for "joined on" date
    const dateFilter = {};
    if (dateFrom) dateFilter.$gte = new Date(dateFrom);
    if (dateTo) {
      const endDate = new Date(dateTo);
      endDate.setHours(23, 59, 59, 999);
      dateFilter.$lte = endDate;
    }

   let customers;

    const baseFilter = { role: 'customer' };
    if (Object.keys(dateFilter).length > 0) {
      baseFilter.createdAt = dateFilter;
    }

    if (keyword && keyword.trim()) {
      // 1. Try exact substring match first (fast, precise)
      const exactQuery = {
        ...baseFilter,
        $or: [
          { name: { $regex: keyword, $options: 'i' } },
          { email: { $regex: keyword, $options: 'i' } },
          { phone: { $regex: keyword, $options: 'i' } },
          { 'address.street': { $regex: keyword, $options: 'i' } },
          { 'address.city': { $regex: keyword, $options: 'i' } },
          { 'address.state': { $regex: keyword, $options: 'i' } },
          { 'address.pincode': { $regex: keyword, $options: 'i' } }
        ]
      };

      const exactMatches = await User.find(exactQuery).select('-password').sort(sortOption);

      if (exactMatches.length > 0) {
        // Exact matches found — no need for fuzzy fallback
        customers = exactMatches.map(c => ({ ...c.toObject(), _matchedField: 'exact' }));
      } else {
        // 2. No exact matches — likely a typo. Fall back to fuzzy search across all customers.
        const allCustomers = await User.find(baseFilter).select('-password');
        customers = nlpService.fuzzySearchCustomers(keyword, allCustomers.map(c => c.toObject()));
      }
    } else {
      customers = (await User.find(baseFilter).select('-password').sort(sortOption))
        .map(c => c.toObject());
    }

// Get order stats for each customer in one aggregation
    const stats = await Order.aggregate([
      { $match: { orderStatus: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: '$customer',
          totalOrders: { $sum: 1 },
          totalSpent: { $sum: '$grandTotal' },
          creditOutstanding: {
            $sum: {
              $cond: [
                { $in: ['$payment.status', ['unpaid', 'partial', 'overdue']] },
                '$payment.amountDue',
                0
              ]
            }
          },
          lastOrderDate: { $max: '$createdAt' }
        }
      }
    ]);

    const statsMap = {};
    stats.forEach(s => {
      statsMap[s._id.toString()] = s;
    });

    const enriched = customers.map(c => {
      const s = statsMap[c._id.toString()];
      return {
        ...c,
        totalOrders: s?.totalOrders || 0,
        totalSpent: s?.totalSpent || 0,
        creditOutstanding: s?.creditOutstanding || 0,
        lastOrderDate: s?.lastOrderDate || null
      };
    });

    res.json(enriched);
  } catch (err) {
    next(err);
  }
});

// @desc Get single customer with full order history (admin)
// @route GET /api/users/customers/:id
router.get('/customers/:id', protect, authorize('admin'), async (req, res, next) => {
  try {
    const Order = require('../models/Order');

    const customer = await User.findOne({ _id: req.params.id, role: 'customer' }).select('-password');
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const orders = await Order.find({ customer: req.params.id }).sort({ createdAt: -1 });

    const totalSpent = orders
      .filter(o => o.orderStatus !== 'cancelled')
      .reduce((sum, o) => sum + o.grandTotal, 0);

    const creditOutstanding = orders
      .filter(o => ['unpaid', 'partial', 'overdue'].includes(o.payment.status))
      .reduce((sum, o) => sum + o.payment.amountDue, 0);

    res.json({
      customer,
      orders,
      stats: {
        totalOrders: orders.length,
        totalSpent,
        creditOutstanding
      }
    });
  } catch (err) {
    next(err);
  }
});
// @desc Update user role/status (admin)
router.put('/:id', protect, authorize('admin'), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const { role, isActive } = req.body;
    if (role) user.role = role;
    if (typeof isActive === 'boolean') user.isActive = isActive;

    const updated = await user.save();
    res.json(updated.toSafeObject());
  } catch (err) {
    next(err);
  }
});

// @desc Update admin notes for a customer (admin only)
// @route PUT /api/users/customers/:id/notes
router.put('/customers/:id/notes', protect, authorize('admin'), async (req, res, next) => {
  try {
    const { adminNotes } = req.body;

    const customer = await User.findOne({ _id: req.params.id, role: 'customer' });
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    customer.adminNotes = adminNotes || '';
    await customer.save();

    res.json({ message: 'Notes updated', adminNotes: customer.adminNotes });
  } catch (err) {
    next(err);
  }
});
module.exports = router;
