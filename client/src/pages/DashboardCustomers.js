import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../utils/api';
import { formatCurrency, formatDate } from '../utils/format';
import StatCard from '../components/StatCard';
import './DashboardCustomers.css';
import {
  exportCustomersToExcel,
  exportCustomersToExcelGrouped,
  exportCustomersToPDF,
  exportCustomersToPDFGrouped
} from '../utils/exportData';
const emptyCustomerForm = { name: '', email: '', phone: '', password: '', street: '', city: '', state: '', pincode: '' };

const toFormShape = (customer) => ({
  name: customer.name || '',
  email: customer.email || '',
  phone: customer.phone || '',
  password: '',
  street: customer.address?.street || '',
  city: customer.address?.city || '',
  state: customer.address?.state || '',
  pincode: customer.address?.pincode || ''
});

const DashboardCustomers = () => {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
const [search, setSearch] = useState('');
const [sortBy, setSortBy] = useState('newest');
const [showExportModal, setShowExportModal] = useState(false);
const [exportMode, setExportMode] = useState('date_range'); // date_range | alphabetical | serial | city | street
const [exportFrom, setExportFrom] = useState('');
const [exportTo, setExportTo] = useState('');
const [exportFormat, setExportFormat] = useState('excel');
  const [showAddForm, setShowAddForm] = useState(false);
const [editingCustomerId, setEditingCustomerId] = useState(null);
const [form, setForm] = useState(emptyCustomerForm);
const [addError, setAddError] = useState('');
const [addSuccess, setAddSuccess] = useState('');
const [addLoading, setAddLoading] = useState(false);

 const fetchCustomers = useCallback(async (keyword = '', sort = 'newest') => {
  setLoading(true);
  try {
    const params = new URLSearchParams();
    if (keyword) params.set('keyword', keyword);
    if (sort) params.set('sort', sort);
    const { data } = await api.get(`/users/customers?${params.toString()}`);
    setCustomers(data);
  } finally {
    setLoading(false);
  }
}, []);

useEffect(() => {
  fetchCustomers(search, sortBy);
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [sortBy]);

 const handleSearch = (e) => {
  e.preventDefault();
  fetchCustomers(search, sortBy);
};
const getFilteredCustomersForExport = () => {
  if (!exportFrom && !exportTo) return customers;

  return customers.filter(c => {
    const joinDate = new Date(c.createdAt);
    if (exportFrom && joinDate < new Date(exportFrom)) return false;
    if (exportTo) {
      const endDate = new Date(exportTo);
      endDate.setHours(23, 59, 59, 999);
      if (joinDate > endDate) return false;
    }
    return true;
  });
};

const handleConfirmExport = () => {
  const filtered = getFilteredCustomersForExport();

  if (filtered.length === 0) {
    alert('No customers found matching the selected criteria.');
    return;
  }

  let sorted = [...filtered];

  if (exportMode === 'alphabetical') {
    sorted.sort((a, b) => a.name.localeCompare(b.name));
  } else if (exportMode === 'serial') {
    // Keep current list order (as-is, typically newest-first or whatever sort is active on screen)
  }
  // date_range mode keeps default order too; city/street modes handle their own grouping+sorting internally

  if (exportMode === 'city') {
    exportFormat === 'excel'
      ? exportCustomersToExcelGrouped(sorted, 'city')
      : exportCustomersToPDFGrouped(sorted, 'city');
  } else if (exportMode === 'street') {
    exportFormat === 'excel'
      ? exportCustomersToExcelGrouped(sorted, 'street')
      : exportCustomersToPDFGrouped(sorted, 'street');
  } else {
    const title =
      exportMode === 'alphabetical' ? 'Customer Directory — Alphabetical (A–Z)' :
      exportMode === 'serial' ? 'Customer Directory — Serial Order' :
      'Customer Directory Report';
    exportFormat === 'excel'
      ? exportCustomersToExcel(sorted)
      : exportCustomersToPDF(sorted, 'New Sona Enterprises', title);
  }

  setShowExportModal(false);
  setExportFrom('');
  setExportTo('');
};
  const handleChange = (e) => {
  const { name, value } = e.target;
  setForm(f => ({ ...f, [name]: value }));
};

const handleDeleteCustomer = async (customerId, customerName) => {
  if (!window.confirm(`Delete customer "${customerName}"? If they have order history, their account will be deactivated instead of fully removed.`)) {
    return;
  }
  try {
    const { data } = await api.delete(`/users/customers/${customerId}`);
    alert(data.message);
    fetchCustomers();
  } catch (err) {
    alert(err.response?.data?.message || 'Failed to delete customer');
  }
};

const openAddCustomer = () => {
  setForm(emptyCustomerForm);
  setEditingCustomerId(null);
  setShowAddForm(true);
  setAddError('');
  setAddSuccess('');
};

const openEditCustomer = (customer) => {
  setForm(toFormShape(customer));
  setEditingCustomerId(customer._id);
  setShowAddForm(true);
  setAddError('');
  setAddSuccess('');
};

const handleSaveCustomer = async (e) => {
  e.preventDefault();
  setAddError('');
  setAddSuccess('');

  if (!form.name.trim()) {
    setAddError('Name is required');
    return;
  }
  if (!form.email.trim() && !form.phone.trim()) {
    setAddError('Please provide either an email or a phone number');
    return;
  }

  setAddLoading(true);
  try {
    const address = {
      street: form.street,
      city: form.city,
      state: form.state,
      pincode: form.pincode
    };

    if (editingCustomerId) {
      // Edit existing customer
      await api.put(`/users/customers/${editingCustomerId}`, {
        name: form.name,
        email: form.email,
        phone: form.phone,
        address
      });
      setAddSuccess('Customer updated successfully');
      fetchCustomers();
      setTimeout(() => {
        setShowAddForm(false);
        setAddSuccess('');
        setEditingCustomerId(null);
      }, 1500);
    } else {
      // Create new customer
      const payload = {
        name: form.name,
        email: form.email,
        phone: form.phone,
        password: form.password || undefined,
        address
      };
      const { data } = await api.post('/users/customers', payload);
      setAddSuccess(
        data.temporaryPassword
          ? `Customer created. Temporary password: ${data.temporaryPassword}`
          : 'Customer created successfully'
      );
      setForm(emptyCustomerForm);
      fetchCustomers();
      setTimeout(() => {
        setShowAddForm(false);
        setAddSuccess('');
      }, 3000);
    }
  } catch (err) {
    setAddError(err.response?.data?.message || `Failed to ${editingCustomerId ? 'update' : 'create'} customer`);
  } finally {
    setAddLoading(false);
  }
};

  const totalCustomers = customers.length;
  const totalRevenue = customers.reduce((sum, c) => sum + c.totalSpent, 0);
  const totalCreditOutstanding = customers.reduce((sum, c) => sum + c.creditOutstanding, 0);

  return (
    <div>
<div className="dash-header">
  <div>
    <h1>Customers</h1>
    <p className="text-muted">{totalCustomers} registered customers</p>
  </div>
<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
  <button
    className="btn btn-ghost"
    onClick={() => setShowExportModal(true)}
    disabled={customers.length === 0}
  >
    ⬇ Export
  </button>
  <Link to="/dashboard/billing" className="btn btn-amber">+ New sale (bill customer)</Link>
  <button className="btn btn-primary" onClick={openAddCustomer}>
    + Add customer
  </button>
</div>

{showExportModal && (
  <div className="export-modal-overlay" onClick={() => setShowExportModal(false)}>
    <div className="export-modal card" onClick={e => e.stopPropagation()}>
      <h3>Export Customers</h3>
      <p className="text-muted" style={{ fontSize: 13, marginBottom: 16 }}>
        Choose how you'd like to organize the export.
      </p>

      <div className="field">
        <label className="label">Export by</label>
        <div className="export-mode-grid">
          <label className={`radio-card ${exportMode === 'date_range' ? 'radio-card--active' : ''}`}>
            <input type="radio" checked={exportMode === 'date_range'} onChange={() => setExportMode('date_range')} />
            <div className="radio-card__title">Date range</div>
          </label>
          <label className={`radio-card ${exportMode === 'alphabetical' ? 'radio-card--active' : ''}`}>
            <input type="radio" checked={exportMode === 'alphabetical'} onChange={() => setExportMode('alphabetical')} />
            <div className="radio-card__title">Alphabetical (A–Z)</div>
          </label>
          <label className={`radio-card ${exportMode === 'serial' ? 'radio-card--active' : ''}`}>
            <input type="radio" checked={exportMode === 'serial'} onChange={() => setExportMode('serial')} />
            <div className="radio-card__title">Serial number order</div>
          </label>
          <label className={`radio-card ${exportMode === 'city' ? 'radio-card--active' : ''}`}>
            <input type="radio" checked={exportMode === 'city'} onChange={() => setExportMode('city')} />
            <div className="radio-card__title">Grouped by city</div>
          </label>
          <label className={`radio-card ${exportMode === 'street' ? 'radio-card--active' : ''}`}>
            <input type="radio" checked={exportMode === 'street'} onChange={() => setExportMode('street')} />
            <div className="radio-card__title">Grouped by street</div>
          </label>
        </div>
      </div>

      {exportMode === 'date_range' && (
        <div className="field-grid">
          <div className="field">
            <label className="label">From date</label>
            <input
              type="date"
              className="input"
              value={exportFrom}
              onChange={e => setExportFrom(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label">To date</label>
            <input
              type="date"
              className="input"
              value={exportTo}
              onChange={e => setExportTo(e.target.value)}
            />
          </div>
        </div>
      )}

      {(exportMode === 'city' || exportMode === 'street') && (
        <p className="text-muted" style={{ fontSize: 12, marginBottom: 12 }}>
          Customers will be grouped into sections by {exportMode}, each section sorted alphabetically by name.
        </p>
      )}

      <div className="field">
        <label className="label">Format</label>
        <div className="radio-grid radio-grid--2col">
          <label className={`radio-card ${exportFormat === 'excel' ? 'radio-card--active' : ''}`}>
            <input type="radio" checked={exportFormat === 'excel'} onChange={() => setExportFormat('excel')} />
            <div className="radio-card__title">Excel (.xlsx)</div>
          </label>
          <label className={`radio-card ${exportFormat === 'pdf' ? 'radio-card--active' : ''}`}>
            <input type="radio" checked={exportFormat === 'pdf'} onChange={() => setExportFormat('pdf')} />
            <div className="radio-card__title">PDF</div>
          </label>
        </div>
      </div>

      <p className="text-muted mono" style={{ fontSize: 12, marginTop: 12 }}>
        {getFilteredCustomersForExport().length} customer(s) will be exported
      </p>

      <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
        <button className="btn btn-primary" onClick={handleConfirmExport}>
          Download
        </button>
        <button className="btn btn-ghost" onClick={() => setShowExportModal(false)}>
          Cancel
        </button>
      </div>
    </div>
  </div>
)}
</div>

{showAddForm && (
  <div className="card product-form">
    <h2>{editingCustomerId ? 'Edit customer' : 'Add new customer'}</h2>
    {addError && <div className="error-banner">{addError}</div>}
    {addSuccess && <div className="success-banner">{addSuccess}</div>}
    <form onSubmit={handleSaveCustomer}>
      <div className="field-grid">
        <div className="field">
          <label className="label">Full name</label>
          <input className="input" name="name" required value={form.name} onChange={handleChange} />
        </div>
       <div className="field">
  <label className="label">Email (optional)</label>
  <input
    className="input"
    type="email"
    name="email"
    placeholder="Leave blank if customer has no email"
    value={form.email}
    onChange={handleChange}
  />
</div>
<div className="field">
  <label className="label">Phone</label>
  <input
    className="input"
    name="phone"
    placeholder="Required if no email is provided"
    value={form.phone}
    onChange={handleChange}
  />
</div>
      {!editingCustomerId && (
  <div className="field">
    <label className="label">Password (optional)</label>
    <input className="input" type="text" name="password" placeholder="Leave blank to auto-generate" value={form.password} onChange={handleChange} />
  </div>
)}
        <div className="field">
          <label className="label">Street</label>
          <input className="input" name="street" value={form.street} onChange={handleChange} />
        </div>
        <div className="field">
          <label className="label">City</label>
          <input className="input" name="city" value={form.city} onChange={handleChange} />
        </div>
        <div className="field">
          <label className="label">State</label>
          <input className="input" name="state" value={form.state} onChange={handleChange} />
        </div>
        <div className="field">
          <label className="label">Pincode</label>
          <input className="input" name="pincode" value={form.pincode} onChange={handleChange} />
        </div>
      </div>
     <div style={{ display: 'flex', gap: 12 }}>
  <button className="btn btn-primary" type="submit" disabled={addLoading}>
    {addLoading
      ? (editingCustomerId ? 'Saving...' : 'Creating...')
      : (editingCustomerId ? 'Save changes' : 'Create customer')}
  </button>
  <button
    className="btn btn-ghost"
    type="button"
    onClick={() => { setShowAddForm(false); setEditingCustomerId(null); }}
  >
    Cancel
  </button>
</div>
    </form>
  </div>
)}

      <div className="stat-grid">
        <StatCard label="Total Customers" value={totalCustomers} tone="cyan" />
        <StatCard label="Total Revenue from Customers" value={formatCurrency(totalRevenue)} tone="green" />
        <StatCard label="Credit Outstanding" value={formatCurrency(totalCreditOutstanding)} tone="amber" />
      </div>
<form onSubmit={handleSearch} className="customer-search">
  <input
    className="input"
    placeholder="Search by name, email, phone, or address..."
    value={search}
    onChange={e => setSearch(e.target.value)}
  />
  <button className="btn btn-primary btn-sm" type="submit">Search</button>
  {search && (
    <button
      className="btn btn-ghost btn-sm"
      type="button"
      onClick={() => { setSearch(''); fetchCustomers('', sortBy); }}
    >
      Clear
    </button>
  )}
  <select className="select customer-sort-select" value={sortBy} onChange={e => setSortBy(e.target.value)}>
    <option value="newest">Newest first</option>
    <option value="oldest">Oldest first</option>
    <option value="name_asc">Name (A–Z)</option>
    <option value="name_desc">Name (Z–A)</option>
    <option value="street_asc">Street (A–Z)</option>
    <option value="street_desc">Street (Z–A)</option>
  </select>
</form>

{search && customers.length > 0 && customers[0]._matchedField && customers[0]._matchedField !== 'exact' && (
  <p className="text-muted" style={{ fontSize: 12, marginTop: -8, marginBottom: 16 }}>
    No exact matches for "{search}" — showing closest results (typo-tolerant search)
  </p>
)}

      <div className="card" style={{ overflowX: 'auto' }}>
        {loading ? (
          <div className="empty-state">Loading customers...</div>
        ) : customers.length === 0 ? (
          <div className="empty-state">No customers found.</div>
        ) : (
         <table>
  <thead>
    <tr>
      <th>Name</th>
      <th>Email</th>
      <th>Phone</th>
      <th>Orders</th>
      <th>Total Spent</th>
      <th>Credit Due</th>
      <th>Last Order</th>
      <th>Joined</th>
      <th></th>
    </tr>
  </thead>
  <tbody>
  {customers.map(c => (
    <tr key={c._id}>
      <td style={{ fontWeight: 600 }}>
        {c.name}
        {!c.isActive && <span className="tag tag-red" style={{ marginLeft: 8, fontSize: 10 }}>Inactive</span>}
        {c._matchedField && c._matchedField !== 'exact' && (
          <span className="tag tag-amber" style={{ marginLeft: 8, fontSize: 10 }} title={`Fuzzy match on ${c._matchedField} (${c._matchScore}% confidence)`}>
            ~match
          </span>
        )}
      </td>
      <td className="text-muted">{c.email || '—'}</td>
      <td className="text-muted">{c.phone || '-'}</td>
      <td className="mono">{c.totalOrders}</td>
      <td className="mono">{formatCurrency(c.totalSpent)}</td>
      <td className="mono" style={{ color: c.creditOutstanding > 0 ? 'var(--accent-amber)' : undefined }}>
        {formatCurrency(c.creditOutstanding)}
      </td>
      <td className="text-muted">{c.lastOrderDate ? formatDate(c.lastOrderDate) : '-'}</td>
      <td className="text-muted">{formatDate(c.createdAt)}</td>
      <td style={{ display: 'flex', gap: 6 }}>
        <Link to={`/dashboard/customers/${c._id}`} className="btn btn-ghost btn-sm">
          View
        </Link>
        <button className="btn btn-ghost btn-sm" onClick={() => openEditCustomer(c)}>
          Edit
        </button>
        <button className="btn btn-danger btn-sm" onClick={() => handleDeleteCustomer(c._id, c.name)}>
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

export default DashboardCustomers;