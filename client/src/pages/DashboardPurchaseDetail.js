import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../utils/api';
import { formatCurrency, formatDateTime } from '../utils/format';

const DashboardPurchaseDetail = () => {
  const { id } = useParams();
  const [bill, setBill] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [paying, setPaying] = useState(false);

  const fetchBill = () => api.get(`/purchases/${id}`).then((res) => setBill(res.data));

  useEffect(() => {
    fetchBill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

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
            <div className="text-muted">{formatDateTime(bill.billDate)}</div>
            <span className={`tag ${bill.payment.status === 'paid' ? 'tag-green' : bill.payment.status === 'partial' ? 'tag-amber' : 'tag-muted'}`}>
              {bill.payment.status.toUpperCase()}
            </span>
          </div>
        </div>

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

        {bill.payment.amountDue > 0 && (
          <div className="invoice__pay-section">
            <h3>Record a payment against this bill</h3>
            <div className="invoice__pay-row">
              <input type="number" min="0" max={bill.payment.amountDue} className="input" placeholder={`Up to ${formatCurrency(bill.payment.amountDue)}`} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
              <button className="btn btn-primary" onClick={handlePay} disabled={paying}>{paying ? 'Recording...' : 'Record payment'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DashboardPurchaseDetail;