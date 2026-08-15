import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../utils/api';
import { formatCurrency, formatDate } from '../utils/format';
import './DashboardParties.css';

const emptyForm = { name: '', phone: '', email: '', gstin: '', street: '', city: '', state: '', pincode: '', openingBalance: '' };

const DashboardParties = () => {
  const [parties, setParties] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');

  const fetchParties = useCallback(async (keyword = '') => {
    setLoading(true);
    try {
      const params = keyword ? `?keyword=${encodeURIComponent(keyword)}` : '';
      const { data } = await api.get(`/parties${params}`);
      setParties(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchParties();
  }, [fetchParties]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        name: form.name,
        phone: form.phone,
        email: form.email,
        gstin: form.gstin,
        address: { street: form.street, city: form.city, state: form.state, pincode: form.pincode },
        openingBalance: Number(form.openingBalance || 0)
      };
      await api.post('/parties', payload);
      setForm(emptyForm);
      setShowForm(false);
      fetchParties(search);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create party');
    }
  };

  const handleDeleteParty = async (partyId, partyName) => {
    if (!window.confirm(`Delete ${partyName}? This deactivates the party but preserves ledger/purchase history. Parties with a non-zero balance cannot be deleted.`)) {
      return;
    }
    try {
      await api.delete(`/parties/${partyId}`);
      fetchParties(search);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete party');
    }
  };

  const totalPayable = parties.reduce((sum, p) => sum + Math.max(0, p.currentBalance), 0);

  return (
    <div>
      <div className="dash-header">
        <div>
          <h1>Parties / Suppliers</h1>
          <p className="text-muted">{parties.length} parties &middot; Total payable: {formatCurrency(totalPayable)}</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Link to="/dashboard/purchases/new" className="btn btn-amber">+ New purchase bill</Link>
          <button className="btn btn-primary" onClick={() => setShowForm((v) => !v)}>+ Add party</button>
        </div>
      </div>

      {showForm && (
        <div className="card product-form">
          <h2>Add new party</h2>
          {error && <div className="error-banner">{error}</div>}
          <form onSubmit={handleCreate}>
            <div className="field-grid">
              <div className="field">
                <label className="label">Party name</label>
                <input className="input" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </div>
              <div className="field">
                <label className="label">Phone</label>
                <input className="input" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
              </div>
              <div className="field">
                <label className="label">Email</label>
                <input className="input" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
              </div>
              <div className="field">
                <label className="label">GSTIN</label>
                <input className="input" value={form.gstin} onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value }))} />
              </div>
              <div className="field">
                <label className="label">Street</label>
                <input className="input" value={form.street} onChange={(e) => setForm((f) => ({ ...f, street: e.target.value }))} />
              </div>
              <div className="field">
                <label className="label">City</label>
                <input className="input" value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} />
              </div>
              <div className="field">
                <label className="label">State</label>
                <input className="input" value={form.state} onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))} />
              </div>
              <div className="field">
                <label className="label">Pincode</label>
                <input className="input" value={form.pincode} onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))} />
              </div>
              <div className="field">
                <label className="label">Opening balance (₹, amount you owe them)</label>
                <input className="input" type="number" value={form.openingBalance} onChange={(e) => setForm((f) => ({ ...f, openingBalance: e.target.value }))} placeholder="0.00" />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 12 }}>
              <button className="btn btn-primary" type="submit">Create party</button>
              <button className="btn btn-ghost" type="button" onClick={() => setShowForm(false)}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      <input
        className="input"
        style={{ maxWidth: 340, marginBottom: 16 }}
        placeholder="Search parties by name, phone, email..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && fetchParties(search)}
      />

      <div className="card" style={{ overflowX: 'auto' }}>
        {loading ? (
          <div className="empty-state">Loading parties...</div>
        ) : parties.length === 0 ? (
          <div className="empty-state">No parties yet. Add your first supplier.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>GSTIN</th>
                <th>Balance (Payable)</th>
                <th>Added</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {parties.map((p) => (
                <tr key={p._id}>
                  <td style={{ fontWeight: 600 }}>{p.name}</td>
                  <td className="text-muted">{p.phone || '-'}</td>
                  <td className="mono text-muted">{p.gstin || '-'}</td>
                  <td className="mono" style={{ color: p.currentBalance > 0 ? 'var(--accent-amber)' : 'var(--accent-green)', fontWeight: 700 }}>
                    {formatCurrency(p.currentBalance)}
                  </td>
                  <td className="text-muted">{formatDate(p.createdAt)}</td>
                  <td>
                    <Link to={`/dashboard/parties/${p._id}`} className="btn btn-ghost btn-sm">View ledger</Link>
                    <button
                      className="btn btn-danger btn-sm"
                      style={{ marginLeft: 6 }}
                      onClick={() => handleDeleteParty(p._id, p.name)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default DashboardParties;
