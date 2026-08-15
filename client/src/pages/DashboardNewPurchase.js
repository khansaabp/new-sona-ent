import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../utils/api';
import { formatCurrency } from '../utils/format';
import './DashboardParties.css';

const DashboardNewPurchase = () => {
  const navigate = useNavigate();

  const [partySearch, setPartySearch] = useState('');
  const [partyResults, setPartyResults] = useState([]);
  const [selectedParty, setSelectedParty] = useState(null);

  const [productSearch, setProductSearch] = useState('');
  const [productResults, setProductResults] = useState([]);
  const [items, setItems] = useState([]); // [{ product, name, sku, quantity, purchasePrice }]

  const [discount, setDiscount] = useState(0);
  const [method, setMethod] = useState('credit');
  const [amountPaid, setAmountPaid] = useState(0);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (partySearch.trim().length < 2) { setPartyResults([]); return; }
    const t = setTimeout(() => {
      api.get(`/parties?keyword=${encodeURIComponent(partySearch)}`).then((res) => setPartyResults(res.data));
    }, 250);
    return () => clearTimeout(t);
  }, [partySearch]);

  useEffect(() => {
    if (productSearch.trim().length < 2) { setProductResults([]); return; }
    const t = setTimeout(() => {
      api.get(`/products?keyword=${encodeURIComponent(productSearch)}&limit=8&showAll=true`).then((res) => setProductResults(res.data.products));
    }, 250);
    return () => clearTimeout(t);
  }, [productSearch]);

  const addItem = (product) => {
    setItems((prev) => {
      if (prev.find((i) => i.product === product._id)) return prev;
      return [...prev, { product: product._id, name: product.name, sku: product.sku, quantity: 1, purchasePrice: product.price }];
    });
    setProductSearch('');
    setProductResults([]);
  };

  const updateItem = (productId, field, value) => {
    setItems((prev) => prev.map((i) => (i.product === productId ? { ...i, [field]: value } : i)));
  };

  const removeItem = (productId) => {
    setItems((prev) => prev.filter((i) => i.product !== productId));
  };

  const subtotal = items.reduce((sum, i) => sum + Number(i.purchasePrice || 0) * Number(i.quantity || 0), 0);
  const grandTotal = Math.max(0, subtotal - Number(discount || 0));

  const handleSubmit = async () => {
    setError('');
    if (!selectedParty) { setError('Please select a party/supplier'); return; }
    if (items.length === 0) { setError('Please add at least one product'); return; }

    setLoading(true);
    try {
      const payload = {
        partyId: selectedParty._id,
        items: items.map((i) => ({ product: i.product, quantity: Number(i.quantity), purchasePrice: Number(i.purchasePrice) })),
        discount: Number(discount || 0),
        payment: { amountPaid: Number(amountPaid || 0), method },
        notes
      };
      const { data } = await api.post('/purchases', payload);
      navigate(`/dashboard/purchases/${data._id}`);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create purchase bill');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="dash-header">
        <div>
          <h1>New Purchase Bill</h1>
          <p className="text-muted">Buy stock from a supplier — increases inventory and updates their ledger</p>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="checkout-layout">
        <div className="checkout-main">
          <section className="card checkout-section">
            <h2>1. Select party / supplier</h2>
            {selectedParty ? (
              <div className="selected-customer">
                <div>
                  <div style={{ fontWeight: 700 }}>{selectedParty.name}</div>
                  <div className="text-muted" style={{ fontSize: 13 }}>{selectedParty.phone} {selectedParty.email && `· ${selectedParty.email}`}</div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => setSelectedParty(null)}>Change</button>
              </div>
            ) : (
              <div>
                <input className="input" placeholder="Search party by name, phone, email..." value={partySearch} onChange={(e) => setPartySearch(e.target.value)} />
                {partyResults.length > 0 && (
                  <div className="search-results">
                    {partyResults.map((p) => (
                      <button key={p._id} className="search-result-item" onClick={() => { setSelectedParty(p); setPartySearch(''); setPartyResults([]); }}>
                        <div style={{ fontWeight: 600 }}>{p.name}</div>
                        <div className="text-muted" style={{ fontSize: 12 }}>{p.phone} {p.email && `· ${p.email}`} · Balance: {formatCurrency(p.currentBalance)}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="card checkout-section">
            <h2>2. Add products</h2>
            <input className="input" placeholder="Search product by name, SKU, or brand..." value={productSearch} onChange={(e) => setProductSearch(e.target.value)} />
            {productResults.length > 0 && (
              <div className="search-results">
                {productResults.map((p) => (
                  <button key={p._id} className="search-result-item" onClick={() => addItem(p)}>
                    <div style={{ fontWeight: 600 }}>{p.name}</div>
                    <div className="text-muted" style={{ fontSize: 12 }}>{p.sku} · Current stock: {p.stock} · Selling price: {formatCurrency(p.price)}</div>
                  </button>
                ))}
              </div>
            )}

            {items.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <table>
                  <thead>
                    <tr><th>Product</th><th>Qty</th><th>Purchase price (₹)</th><th>Line total</th><th></th></tr>
                  </thead>
                  <tbody>
                    {items.map((i) => (
                      <tr key={i.product}>
                        <td>{i.name} <span className="text-muted mono" style={{ fontSize: 11 }}>({i.sku})</span></td>
                        <td>
                          <input
                            className="input" type="number" min="1" style={{ width: 70 }}
                            value={i.quantity} onChange={(e) => updateItem(i.product, 'quantity', e.target.value)}
                          />
                        </td>
                        <td>
                          <input
                            className="input" type="number" min="0" style={{ width: 110 }}
                            value={i.purchasePrice} onChange={(e) => updateItem(i.product, 'purchasePrice', e.target.value)}
                          />
                        </td>
                        <td className="mono">{formatCurrency(Number(i.purchasePrice || 0) * Number(i.quantity || 0))}</td>
                        <td><button className="btn btn-ghost btn-sm" onClick={() => removeItem(i.product)}>Remove</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card checkout-section">
            <h2>3. Payment</h2>
            <div className="field-grid">
              <div className="field">
                <label className="label">Payment method</label>
                <select className="select" value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="credit">Credit (pay later)</option>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="card">Card</option>
                </select>
              </div>
              <div className="field">
                <label className="label">Amount paid now (₹)</label>
                <input className="input" type="number" min="0" value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)} placeholder="0.00" />
              </div>
              <div className="field">
                <label className="label">Discount (₹)</label>
                <input className="input" type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0.00" />
              </div>
            </div>
            <div className="field">
              <label className="label">Notes</label>
              <textarea className="textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </section>
        </div>

        <div className="cart-summary card">
          <h2 className="cart-summary__title">Purchase Summary</h2>
          {items.map((i) => (
            <div className="cart-summary__row" key={i.product}>
              <span className="text-secondary" style={{ fontSize: 13 }}>{i.name} × {i.quantity}</span>
              <span className="mono" style={{ fontSize: 13 }}>{formatCurrency(Number(i.purchasePrice || 0) * Number(i.quantity || 0))}</span>
            </div>
          ))}
          <div className="cart-summary__divider"></div>
          <div className="cart-summary__row"><span className="text-secondary">Subtotal</span><span className="mono">{formatCurrency(subtotal)}</span></div>
          <div className="cart-summary__row"><span className="text-secondary">Discount</span><span className="mono">- {formatCurrency(discount || 0)}</span></div>
          <div className="cart-summary__divider"></div>
          <div className="cart-summary__row cart-summary__total"><span>Grand Total</span><span className="mono">{formatCurrency(grandTotal)}</span></div>
          <div className="cart-summary__row" style={{ marginTop: 8 }}>
            <span className="tag tag-amber">Owed after this bill</span>
            <span className="mono">{formatCurrency(grandTotal - Number(amountPaid || 0))}</span>
          </div>
          <button className="btn btn-primary" style={{ width: '100%', marginTop: 16 }} onClick={handleSubmit} disabled={loading}>
            {loading ? 'Creating...' : 'Create purchase bill'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DashboardNewPurchase;
