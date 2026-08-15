import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../utils/api';
import { formatCurrency, formatDateTime } from '../utils/format';

const statusTag = (status) => {
  const map = { paid: 'tag-green', partial: 'tag-amber', unpaid: 'tag-muted' };
  return map[status] || 'tag-muted';
};

const DashboardPurchases = () => {
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const fetchBills = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const { data } = await api.get(`/purchases?page=${p}&limit=15`);
      setBills(data.bills);
      setPage(data.page);
      setPages(data.pages);
      setTotal(data.total);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBills(1);
  }, [fetchBills]);

  return (
    <div>
      <div className="dash-header">
        <div>
          <h1>Purchase Bills</h1>
          <p className="text-muted">{total} bill{total !== 1 ? 's' : ''} recorded</p>
        </div>
        <Link to="/dashboard/purchases/new" className="btn btn-amber">+ New purchase bill</Link>
      </div>

      <div className="card" style={{ overflowX: 'auto' }}>
        {loading ? (
          <div className="empty-state">Loading purchase bills...</div>
        ) : bills.length === 0 ? (
          <div className="empty-state">No purchase bills yet.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Bill No.</th>
                <th>Party</th>
                <th>Date</th>
                <th>Items</th>
                <th>Status</th>
                <th>Total</th>
                <th>Due</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {bills.map((bill) => (
                <tr key={bill._id}>
                  <td className="mono">{bill.billNumber}</td>
                  <td>{bill.partyName}</td>
                  <td className="text-muted">{formatDateTime(bill.billDate)}</td>
                  <td>{bill.items.length} item{bill.items.length !== 1 ? 's' : ''}</td>
                  <td><span className={`tag ${statusTag(bill.payment.status)}`}>{bill.payment.status}</span></td>
                  <td className="mono">{formatCurrency(bill.grandTotal)}</td>
                  <td className="mono" style={{ color: bill.payment.amountDue > 0 ? 'var(--accent-amber)' : undefined }}>
                    {formatCurrency(bill.payment.amountDue)}
                  </td>
                  <td><Link to={`/dashboard/purchases/${bill._id}`} className="btn btn-ghost btn-sm">View</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {pages > 1 && (
        <div className="pagination">
          {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              className={`btn btn-sm ${p === page ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => fetchBills(p)}
            >
              {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default DashboardPurchases;
