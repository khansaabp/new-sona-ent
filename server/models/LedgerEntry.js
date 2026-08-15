const mongoose = require('mongoose');

const ledgerEntrySchema = new mongoose.Schema(
  {
    party: { type: mongoose.Schema.Types.ObjectId, ref: 'Party', required: true },
    type: {
      type: String,
      enum: ['opening_balance', 'purchase', 'payment', 'adjustment'],
      required: true
    },
    refModel: { type: String, enum: ['PurchaseBill', null], default: null },
    refId: { type: mongoose.Schema.Types.ObjectId, default: null },
    description: { type: String, required: true },
    // A purchase bill increases what we owe -> debit.
    // A payment we make to the party decreases what we owe -> credit.
    debit: { type: Number, default: 0 },
    credit: { type: Number, default: 0 },
    // Party's running balance immediately AFTER this entry was applied.
    balanceAfter: { type: Number, required: true },
    date: { type: Date, default: Date.now },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

ledgerEntrySchema.index({ party: 1, date: 1 });

module.exports = mongoose.model('LedgerEntry', ledgerEntrySchema);
