import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import api from '../utils/api';
import { formatCurrency, formatDate, formatDateTime } from '../utils/format';
import StatCard from '../components/StatCard';
import './DashboardParties.css';

const DashboardPartyDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [editingEntry, setEditingEntry] = useState(null);
  const [editForm, setEditForm] = useState({ description: '', debit: '', credit: '', date: '' });
  const [editError, setEditError] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);

  const fetchData = () => {
    api.get(`/parties/${id}`).then((res) => setData(res.data));
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handlePay = async (e) => {
    e.preventDefault();
    setError('');
    if (!payAmount || Number(payAmount) <= 0) return;
    setPaying(true);
    try {
      await api.put(`/parties/${id}/pay`, { amount: Number(payAmount), method: payMethod });
      setPayAmount('');
      fetchData();
    } catch (err) {
      setError(err.response?.data?.message || 'Payment failed');
    } finally {
      setPaying(false);
    }
  };

  const handleDownloadLedgerPDF = () => {
    const { party, ledger } = data;
    const doc = new jsPDF({ orientation: 'landscape' });

    doc.setFontSize(16);
    doc.setFont(undefined, 'bold');
    doc.text('New Sona Enterprises', 14, 16);

    doc.setFontSize(11);
    doc.setFont(undefined, 'normal');
    doc.text(`Party Ledger — ${party.name}`, 14, 24);

    doc.setFontSize(9);
    doc.text(`${party.phone || ''} ${party.email ? '· ' + party.email : ''}`.trim(), 14, 30);
    if (party.gstin) doc.text(`GSTIN: ${party.gstin}`, 14, 35);
    doc.text(`Generated: ${new Date().toLocaleString('en-IN')}`, 14, 40);

    doc.setFont(undefined, 'bold');
    doc.text(`Current Balance (Payable): ${formatCurrency(party.currentBalance)}`, 14, 47);

    autoTable(doc, {
      startY: 53,
      head: [['Date', 'Description', 'Type', 'Debit', 'Credit', 'Balance']],
      body: ledger.map((entry) => [
        formatDateTime(entry.date),
        entry.description,
        entry.type.replace('_', ' '),
        entry.debit > 0 ? formatCurrency(entry.debit) : '-',
        entry.credit > 0 ? formatCurrency(entry.credit) : '-',
        formatCurrency(entry.balanceAfter)
      ]),
      styles: { fontSize: 8, cellPadding: 3 },
      headStyles: { fillColor: [0, 148, 133], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 247, 248] },
      columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } }
    });

    doc.save(`${party.name.replace(/\s+/g, '-')}-Ledger-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handleDeleteParty = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete(`/parties/${id}`);
      navigate('/dashboard/parties');
    } catch (err) {
      setDeleteError(err.response?.data?.message || 'Failed to delete party');
    } finally {
      setDeleting(false);
    }
  };

  const openEditEntry = (entry) => {
    setEditForm({
      description: entry.description,
      debit: entry.debit > 0 ? String(entry.debit) : '',
      credit: entry.credit > 0 ? String(entry.credit) : '',
      date: new Date(entry.date).toISOString().slice(0, 10)
    });
    setEditError('');
    setEditingEntry(entry);
  };

  const handleSaveEntry = async (e) => {
    e.preventDefault();
    setEditError('');
    setSavingEntry(true);
    try {
      await api.put(`/parties/${id}/ledger/${editingEntry._id}`, {
        description: editForm.description,
        debit: Number(editForm.debit || 0),
        credit: Number(editForm.credit || 0),
        date: editForm.date
      });
      setEditingEntry(null);
      fetchData();
    } catch (err) {
      setEditError(err.response?.data?.message || 'Failed to update entry');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteEntry = async (entry) => {
    if (!window.confirm(`Delete this ledger entry ("${entry.description}")? The party's balance will be recalculated.`)) {
      return;
    }
    try {
      await api.delete(`/parties/${id}/ledger/${entry._id}`);
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete entry');
    }
  };

  if (!data) return <div className="empty-state">Loading party...</div>;

  const { party, ledger } = data;

  return (
    <div>
      <Link to="/dashboard/parties" className="text-muted" style={{ fontSize: 13 }}>&larr; All parties</Link>

      <div className="dash-header" style={{ marginTop: 12 }}>
        <div>
          <h1>{party.name}</h1>
          <p className="text-muted">{party.phone} {party.email && `· ${party.email}`}</p>
        </div>
        <button className="btn btn-ghost" onClick={handleDownloadLedgerPDF} disabled={ledger.length === 0}>
          ⬇ Download Ledger PDF
        </button>
        <button className="btn btn-danger" onClick={() => setShowDeleteConfirm(true)} style={{ marginLeft: 8 }}>
          Delete party
        </button>
      </div>

      <div className="stat-grid">
        <StatCard label="Current Balance (Payable)" value={formatCurrency(party.currentBalance)} tone={party.currentBalance > 0 ? 'amber' : 'green'} />
        <StatCard label="Total Ledger Entries" value={ledger.length} tone="cyan" />
      </div>

      <div className="card" style={{ padding: 20, marginBottom: 20, maxWidth: 420 }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Record a payment</h2>
        {error && <div className="error-banner">{error}</div>}
        <form onSubmit={handlePay} style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div className="field" style={{ marginBottom: 0, flex: 1, minWidth: 120 }}>
            <label className="label">Amount</label>
            <input className="input" type="number" min="0" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="0.00" />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label className="label">Method</label>
            <select className="select" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="card">Card</option>
            </select>
          </div>
          <button className="btn btn-primary" type="submit" disabled={paying}>{paying ? 'Recording...' : 'Record payment'}</button>
        </form>
      </div>

      <div className="card" style={{ overflowX: 'auto' }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, padding: '16px 16px 0' }}>Ledger</h2>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th>Type</th>
              <th>Debit</th>
              <th>Credit</th>
              <th>Balance</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {ledger.map((entry) => (
              <tr key={entry._id}>
                <td className="text-muted">{formatDateTime(entry.date)}</td>
                <td>{entry.description}</td>
                <td><span className="tag tag-muted">{entry.type.replace('_', ' ')}</span></td>
                <td className="mono">{entry.debit > 0 ? formatCurrency(entry.debit) : '-'}</td>
                <td className="mono">{entry.credit > 0 ? formatCurrency(entry.credit) : '-'}</td>
                <td className="mono" style={{ fontWeight: 700 }}>{formatCurrency(entry.balanceAfter)}</td>
                <td>
                  {entry.refModel === 'PurchaseBill' ? (
                    <span className="text-muted" style={{ fontSize: 11 }}>Via bill</span>
                  ) : (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => openEditEntry(entry)}>Edit</button>
                      <button className="btn btn-danger btn-sm" onClick={() => handleDeleteEntry(entry)}>Delete</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editingEntry && (
        <div className="delete-modal-overlay" onClick={() => setEditingEntry(null)}>
          <div className="delete-modal card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ color: 'var(--text-primary)' }}>Edit ledger entry</h3>
            {editError && <div className="error-banner">{editError}</div>}
            <form onSubmit={handleSaveEntry}>
              <div className="field">
                <label className="label">Description</label>
                <input className="input" value={editForm.description} onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))} />
              </div>
              <div className="field-grid">
                <div className="field">
                  <label className="label">Debit (increases balance owed)</label>
                  <input
                    className="input" type="number" min="0" value={editForm.debit}
                    onChange={(e) => setEditForm((f) => ({ ...f, debit: e.target.value, credit: e.target.value ? '' : f.credit }))}
                    placeholder="0.00"
                  />
                </div>
                <div className="field">
                  <label className="label">Credit (reduces balance owed)</label>
                  <input
                    className="input" type="number" min="0" value={editForm.credit}
                    onChange={(e) => setEditForm((f) => ({ ...f, credit: e.target.value, debit: e.target.value ? '' : f.debit }))}
                    placeholder="0.00"
                  />
                </div>
              </div>
              <div className="field">
                <label className="label">Date</label>
                <input className="input" type="date" value={editForm.date} onChange={(e) => setEditForm((f) => ({ ...f, date: e.target.value }))} />
              </div>
              <p className="text-muted" style={{ fontSize: 12, marginBottom: 12 }}>
                Saving recalculates this party's balance and every ledger entry after this one.
              </p>
              <div style={{ display: 'flex', gap: 12 }}>
                <button className="btn btn-primary" type="submit" disabled={savingEntry}>
                  {savingEntry ? 'Saving...' : 'Save changes'}
                </button>
                <button className="btn btn-ghost" type="button" onClick={() => setEditingEntry(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDeleteConfirm && (
        <div className="delete-modal-overlay" onClick={() => setShowDeleteConfirm(false)}>
          <div className="delete-modal card" onClick={(e) => e.stopPropagation()}>
            <h3>Delete {party.name}?</h3>
            {deleteError && <div className="error-banner">{deleteError}</div>}
            <p className="text-secondary" style={{ marginBottom: 16 }}>
              This deactivates the party — their ledger and purchase bill history are preserved, not erased.
              {party.currentBalance !== 0 && (
                <> Note: parties with a non-zero balance cannot be deleted until settled.</>
              )}
            </p>
            <div style={{ display: 'flex', gap: 12 }}>
              <button className="btn btn-danger" onClick={handleDeleteParty} disabled={deleting}>
                {deleting ? 'Deleting...' : 'Yes, delete party'}
              </button>
              <button className="btn btn-ghost" onClick={() => setShowDeleteConfirm(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardPartyDetail;
