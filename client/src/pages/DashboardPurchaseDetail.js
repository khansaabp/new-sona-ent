import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../utils/api';
import { formatCurrency, formatDate, formatDateTime } from '../utils/format';

const DashboardPurchaseDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [bill, setBill] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');

  // Edit mode state
  const [editing, setEditing] = useState(false);
  const [editItems, setEditItems] = useState([]);
  const [editDiscount, setEditDiscount] = useState(0);
  const [editDate, setEditDate] = useState('');
  const [saving, setSaving] = useState(false);

  // Add-product-while-editing state
  const [productSearch, setProductSearch] = useState('');
  const [productResults, setProductResults] = useState([]);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchBill = () => api.get(`/purchases/${id}`).then((res) => setBill(res.data));

  useEffect(() => {
    fetchBill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (productSearch.trim().length < 2) { setProductResults([]); return; }
    const t = setTimeout(() => {
      api.get(`/products?keyword=${encodeURIComponent(productSearch)}&limit=8&showAll=true`).then((res) => setProductResults(res.data.products));
    }, 250);
    return () => clearTimeout(t);
  }, [productSearch]);

  const handlePay = async () => {
    if (!payAmount || Number(payAmount) <= 0) return;
    setPaying(true);
    try {
      await api.put(`/purchases/${id}/pay`, { amount: Number(payAmount) });
      setPayAmount('');
      fetchBill();
    } finally {
      setPaying(false);
    }
  };

  const startEdit = () => {
    setEditItems(bill.items.map((i) => ({ product: i.product, name: i.name, sku: i.sku, quantity: i.quantity, purchasePrice: i.purchasePrice })));
    setEditDiscount(bill.discount);
    setEditDate(new Date(bill.billDate).toISOString().slice(0, 10));
    setError('');
    setEditing(true);
  };

  const updateEditItem = (productId, field, value) => {
    setEditItems((prev) => prev.map((i) => (i.product === productId ? { ...i, [field]: value } : i)));
  };

  const removeEditItem = (productId) => {
    setEditItems((prev) => prev.filter((i) => i.product !== productId));
  };

  const addEditItem = (product) => {
    setEditItems((prev) => {
      if (prev.find((i) => i.product === product._id)) return prev;
      return [...prev, { product: product._id, name: product.name, sku: product.sku, quantity: 1, purchasePrice: product.price }];
    });
    setProductSearch('');
    setProductResults([]);
  };

  const editSubtotal = editItems.reduce((sum, i) => sum + Number(i.purchasePrice || 0) * Number(i.quantity || 0), 0);
  const editGrandTotal = Math.max(0, editSubtotal - Number(editDiscount || 0));

  const handleSaveEdit = async () => {
    setError('');
    if (editItems.length === 0) { setError('At least one product is required'); return; }
    setSaving(true);
    try {
      await api.put(`/purchases/${id}`, {
        items: editItems.map((i) => ({ product: i.product, quantity: Number(i.quantity), purchasePrice: Number(i.purchasePrice) })),
        discount: Number(editDiscount || 0),
        billDate: editDate
      });
      setEditing(false);
      fetchBill();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await api.delete(`/purchases/${id}`);
      navigate('/dashboard/parties');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete purchase bill');
      setShowDeleteConfirm(false);
    } finally {
      setDeleting(false);
    }
  };

  if (!bill) return <div className="empty-state">Loading purchase bill...</div>;

  return (
    <div className="page-container">
      <Link to="/dashboard/parties" className="text-muted" style={{ fontSize: 13 }}>&larr; All parties</Link>

      <div className="invoice card">
        <div className="invoice__header">
          <div>
            <h2 style={{ marginBottom: 4 }}>Purchase Bill</h2>
            <div className="text-muted">Supplier: {bill.partyName}</div>
          </div>
          <div className="invoice__meta">
            <h2 className="mono">{bill.billNumber}</h2>
            {editing ? (
              <input type="date" className="input" style={{ marginTop: 6 }} value={editDate} onChange={(e) => setEditDate(e.target.value)} />
            ) : (
              <div className="text-muted">{formatDateTime(bill.billDate)}</div>
            )}
            <span className={`tag ${bill.payment.status === 'paid' ? 'tag-green' : bill.payment.status === 'partial' ? 'tag-amber' : 'tag-muted'}`}>
              {bill.payment.status.toUpperCase()}
            </span>
            {bill.isDeleted && <span className="tag tag-red" style={{ marginLeft: 6 }}>DELETED</span>}
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}

        {!editing ? (
          <>
            <table className="invoice__table">
              <thead><tr><th>Item</th><th>SKU</th><th>Qty</th><th>Purchase Price</th><th>Line Total</th></tr></thead>
              <tbody>
                {bill.items.map((item) => (
                  <tr key={item.sku}>
                    <td>{item.name}</td>
                    <td className="mono text-muted">{item.sku}</td>
                    <td className="mono">{item.quantity}</td>
                    <td className="mono">{formatCurrency(item.purchasePrice)}</td>
                    <td className="mono">{formatCurrency(item.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="invoice__totals">
              <div className="invoice__totals-row"><span className="text-secondary">Subtotal</span><span className="mono">{formatCurrency(bill.subtotal)}</span></div>
              <div className="invoice__totals-row"><span className="text-secondary">Discount</span><span className="mono">- {formatCurrency(bill.discount)}</span></div>
              <div className="invoice__totals-divider"></div>
              <div className="invoice__totals-row invoice__totals-grand"><span>Grand Total</span><span className="mono">{formatCurrency(bill.grandTotal)}</span></div>
              <div className="invoice__totals-row"><span className="text-secondary">Paid</span><span className="mono">{formatCurrency(bill.payment.amountPaid)}</span></div>
              <div className="invoice__totals-row" style={{ fontWeight: 700, color: 'var(--accent-amber)' }}>
                <span>Balance due</span><span className="mono">{formatCurrency(bill.payment.amountDue)}</span>
              </div>
            </div>

            {!bill.isDeleted && bill.payment.amountDue > 0 && (
              <div className="invoice__pay-section">
                <h3>Record a payment against this bill</h3>
                <div className="invoice__pay-row">
                  <input type="number" min="0" max={bill.payment.amountDue} className="input" placeholder={`Up to ${formatCurrency(bill.payment.amountDue)}`} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
                  <button className="btn btn-primary" onClick={handlePay} disabled={paying}>{paying ? 'Recording...' : 'Record payment'}</button>
                </div>
              </div>
            )}

            {!bill.isDeleted && (
              <div className="invoice__actions">
                <button className="btn btn-danger" onClick={() => setShowDeleteConfirm(true)}>Delete bill</button>
                <button className="btn btn-ghost" onClick={startEdit}>Edit bill</button>
              </div>
            )}
          </>
        ) : (
          <>
            <div style={{ marginTop: 20 }}>
              <input className="input" placeholder="Search product to add..." value={productSearch} onChange={(e) => setProductSearch(e.target.value)} />
              {productResults.length > 0 && (
                <div className="search-results">
                  {productResults.map((p) => (
                    <button key={p._id} className="search-result-item" onClick={() => addEditItem(p)}>
                      <div style={{ fontWeight: 600 }}>{p.name}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{p.sku} · Stock: {p.stock}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <table className="invoice__table" style={{ marginTop: 16 }}>
              <thead><tr><th>Item</th><th>Qty</th><th>Purchase Price</th><th>Line Total</th><th></th></tr></thead>
              <tbody>
                {editItems.map((i) => (
                  <tr key={i.product}>
                    <td>{i.name} <span className="text-muted mono" style={{ fontSize: 11 }}>({i.sku})</span></td>
                    <td><input className="input" type="number" min="1" style={{ width: 70 }} value={i.quantity} onChange={(e) => updateEditItem(i.product, 'quantity', e.target.value)} /></td>
                    <td><input className="input" type="number" min="0" style={{ width: 110 }} value={i.purchasePrice} onChange={(e) => updateEditItem(i.product, 'purchasePrice', e.target.value)} /></td>
                    <td className="mono">{formatCurrency(Number(i.purchasePrice || 0) * Number(i.quantity || 0))}</td>
                    <td><button className="btn btn-ghost btn-sm" onClick={() => removeEditItem(i.product)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="field" style={{ maxWidth: 220, marginTop: 16 }}>
              <label className="label">Discount (₹)</label>
              <input className="input" type="number" min="0" value={editDiscount} onChange={(e) => setEditDiscount(e.target.value)} />
            </div>

            <div className="invoice__totals">
              <div className="invoice__totals-row"><span className="text-secondary">Subtotal</span><span className="mono">{formatCurrency(editSubtotal)}</span></div>
              <div className="invoice__totals-row invoice__totals-grand"><span>New Grand Total</span><span className="mono">{formatCurrency(editGrandTotal)}</span></div>
              <p className="text-muted" style={{ fontSize: 12, marginTop: 8 }}>
                Stock adjusts by the difference in quantities. The party's ledger records one adjustment entry for the change in total.
              </p>
            </div>

            <div className="invoice__actions">
              <button className="btn btn-primary" onClick={handleSaveEdit} disabled={saving}>{saving ? 'Saving...' : 'Save changes'}</button>
              <button className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </>
        )}
      </div>

      {showDeleteConfirm && (
        <div className="delete-modal-overlay" onClick={() => setShowDeleteConfirm(false)}>
          <div className="delete-modal card" onClick={(e) => e.stopPropagation()}>
            <h3>Delete Purchase Bill {bill.billNumber}?</h3>
            <p className="text-secondary" style={{ marginBottom: 16 }}>
              This reverses the stock this bill added and reverses its effect on {bill.partyName}'s ledger.
              A reversal entry is recorded — history is preserved, not erased.
            </p>
            <div style={{ display: 'flex', gap: 12 }}>
              <button className="btn btn-danger" onClick={handleDelete} disabled={deleting}>{deleting ? 'Deleting...' : 'Yes, delete bill'}</button>
              <button className="btn btn-ghost" onClick={() => setShowDeleteConfirm(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardPurchaseDetail;
