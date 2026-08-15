const mongoose = require('mongoose');

const purchaseItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    sku: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    purchasePrice: { type: Number, required: true, min: 0 }, // cost price per unit, GST-inclusive
    taxRate: { type: Number, default: 0 },
    lineTotal: { type: Number, required: true } // quantity * purchasePrice
  },
  { _id: false }
);

const purchaseBillSchema = new mongoose.Schema(
  {
    billNumber: { type: String, required: true, unique: true },
    party: { type: mongoose.Schema.Types.ObjectId, ref: 'Party', required: true },
    partyName: { type: String, required: true },
    items: { type: [purchaseItemSchema], required: true, validate: (v) => v.length > 0 },
    subtotal: { type: Number, required: true },
    discount: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true },
    payment: {
      amountPaid: { type: Number, default: 0 },
      amountDue: { type: Number, default: 0 },
      status: { type: String, enum: ['paid', 'partial', 'unpaid'], default: 'unpaid' },
      method: { type: String, enum: ['cash', 'upi', 'card', 'bank_transfer', 'credit'], default: 'credit' }
    },
    billDate: { type: Date, default: Date.now },
    notes: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    isDeleted: { type: Boolean, default: false }
  },
  { timestamps: true }
);

purchaseBillSchema.pre('save', function (next) {
  this.payment.amountDue = Math.max(0, this.grandTotal - this.payment.amountPaid);
  if (this.payment.amountDue <= 0) this.payment.status = 'paid';
  else if (this.payment.amountPaid > 0) this.payment.status = 'partial';
  else this.payment.status = 'unpaid';
  next();
});

module.exports = mongoose.model('PurchaseBill', purchaseBillSchema);
