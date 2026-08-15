const mongoose = require('mongoose');

const partySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    gstin: { type: String, trim: true, uppercase: true },
    address: {
      street: String,
      city: String,
      state: String,
      pincode: String,
      country: { type: String, default: 'India' }
    },
    // Positive currentBalance = amount WE OWE this party (accounts payable).
    // Negative would mean the party owes us (e.g. we overpaid / they owe a refund).
    currentBalance: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    notes: { type: String, default: '' }
  },
  { timestamps: true }
);

partySchema.index({ name: 'text', phone: 'text', email: 'text' });

module.exports = mongoose.model('Party', partySchema);
