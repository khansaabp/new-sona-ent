import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrency, formatDate } from './format';

// Adds a serial number field and returns rows ready for export
const addSerialNumbers = (customers) => {
  return customers.map((c, index) => ({ ...c, serialNo: index + 1 }));
};

// Groups customers by a given field (city or street), each group internally sorted by name
const groupByField = (customers, fieldPath) => {
  const groups = {};
  customers.forEach(c => {
    const raw = fieldPath.split('.').reduce((obj, key) => obj?.[key], c);
    const key = raw && raw.trim() ? raw.trim() : 'Not specified';
    if (!groups[key]) groups[key] = [];
    groups[key].push(c);
  });

  // Sort group keys alphabetically, and sort customers within each group by name
  return Object.keys(groups)
    .sort((a, b) => a.localeCompare(b))
    .map(key => ({
      groupName: key,
      customers: groups[key].sort((a, b) => a.name.localeCompare(b.name))
    }));
};

// ============ EXCEL EXPORTS ============

// Flat export — plain list with serial numbers (used for date range, alphabetical, serial number modes)
export const exportCustomersToExcel = (customers, shopName = 'New Sona Enterprises') => {
  const numbered = addSerialNumbers(customers);

  const rows = numbered.map(c => ({
    'S.No': c.serialNo,
    'Name': c.name,
    'Email': c.email || '-',
    'Phone': c.phone || '-',
    'Street': c.address?.street || '-',
    'City': c.address?.city || '-',
    'State': c.address?.state || '-',
    'Total Orders': c.totalOrders,
    'Total Spent (₹)': c.totalSpent,
    'Credit Outstanding (₹)': c.creditOutstanding,
    'Last Order Date': c.lastOrderDate ? formatDate(c.lastOrderDate) : '-',
    'Joined On': formatDate(c.createdAt),
    'Status': c.isActive ? 'Active' : 'Inactive'
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 6 }, { wch: 22 }, { wch: 26 }, { wch: 14 }, { wch: 20 }, { wch: 16 },
    { wch: 14 }, { wch: 12 }, { wch: 16 }, { wch: 20 }, { wch: 16 }, { wch: 14 }, { wch: 10 }
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Customers');

  const fileName = `${shopName.replace(/\s+/g, '-')}-Customers-${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(workbook, fileName);
};

// Grouped Excel export — one sheet with grouped sections (city-wise or street-wise), each group as its own block
export const exportCustomersToExcelGrouped = (customers, groupBy, shopName = 'New Sona Enterprises') => {
  const fieldPath = groupBy === 'city' ? 'address.city' : 'address.street';
  const groups = groupByField(customers, fieldPath);

  const rows = [];
  let serialCounter = 1;

  groups.forEach(group => {
    // Group header row
    rows.push({
      'S.No': '',
      'Name': `▸ ${group.groupName.toUpperCase()} (${group.customers.length})`,
      'Email': '', 'Phone': '', 'Street': '', 'City': '', 'State': '',
      'Total Orders': '', 'Total Spent (₹)': '', 'Credit Outstanding (₹)': '',
      'Last Order Date': '', 'Joined On': '', 'Status': ''
    });

    group.customers.forEach(c => {
      rows.push({
        'S.No': serialCounter++,
        'Name': c.name,
        'Email': c.email || '-',
        'Phone': c.phone || '-',
        'Street': c.address?.street || '-',
        'City': c.address?.city || '-',
        'State': c.address?.state || '-',
        'Total Orders': c.totalOrders,
        'Total Spent (₹)': c.totalSpent,
        'Credit Outstanding (₹)': c.creditOutstanding,
        'Last Order Date': c.lastOrderDate ? formatDate(c.lastOrderDate) : '-',
        'Joined On': formatDate(c.createdAt),
        'Status': c.isActive ? 'Active' : 'Inactive'
      });
    });
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 6 }, { wch: 26 }, { wch: 26 }, { wch: 14 }, { wch: 20 }, { wch: 16 },
    { wch: 14 }, { wch: 12 }, { wch: 16 }, { wch: 20 }, { wch: 16 }, { wch: 14 }, { wch: 10 }
  ];

  const workbook = XLSX.utils.book_new();
  const sheetName = groupBy === 'city' ? 'By City' : 'By Street';
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

  const fileName = `${shopName.replace(/\s+/g, '-')}-Customers-By${groupBy === 'city' ? 'City' : 'Street'}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(workbook, fileName);
};

// ============ PDF EXPORTS ============

// Flat PDF export with serial numbers (date range, alphabetical, serial number modes)
export const exportCustomersToPDF = (customers, shopName = 'New Sona Enterprises', title = 'Customer Directory Report') => {
  const doc = new jsPDF({ orientation: 'landscape' });
  const numbered = addSerialNumbers(customers);

  doc.setFontSize(16);
  doc.setFont(undefined, 'bold');
  doc.text(shopName, 14, 16);

  doc.setFontSize(10);
  doc.setFont(undefined, 'normal');
  doc.text(title, 14, 23);
  doc.text(`Generated on: ${new Date().toLocaleString('en-IN')}`, 14, 29);
  doc.text(`Total Customers: ${customers.length}`, 14, 34);

  const totalRevenue = customers.reduce((sum, c) => sum + c.totalSpent, 0);
  const totalCredit = customers.reduce((sum, c) => sum + c.creditOutstanding, 0);
  doc.text(`Total Revenue: ${formatCurrency(totalRevenue)}   |   Total Credit Outstanding: ${formatCurrency(totalCredit)}`, 14, 39);

  autoTable(doc, {
    startY: 45,
    head: [['#', 'Name', 'Email', 'Phone', 'Street', 'City', 'Orders', 'Total Spent', 'Credit Due', 'Joined']],
    body: numbered.map(c => [
      c.serialNo,
      c.name,
      c.email || '-',
      c.phone || '-',
      c.address?.street || '-',
      c.address?.city || '-',
      c.totalOrders,
      formatCurrency(c.totalSpent),
      formatCurrency(c.creditOutstanding),
      formatDate(c.createdAt)
    ]),
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [0, 148, 133], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 247, 248] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      7: { halign: 'right' },
      8: { halign: 'right' },
      6: { halign: 'center' }
    }
  });

  const fileName = `${shopName.replace(/\s+/g, '-')}-Customers-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
};

// Grouped PDF export — separate table section per city/street group
export const exportCustomersToPDFGrouped = (customers, groupBy, shopName = 'New Sona Enterprises') => {
  const doc = new jsPDF({ orientation: 'landscape' });
  const fieldPath = groupBy === 'city' ? 'address.city' : 'address.street';
  const groups = groupByField(customers, fieldPath);
  const groupLabel = groupBy === 'city' ? 'City' : 'Street';

  doc.setFontSize(16);
  doc.setFont(undefined, 'bold');
  doc.text(shopName, 14, 16);

  doc.setFontSize(10);
  doc.setFont(undefined, 'normal');
  doc.text(`Customer Directory — Grouped by ${groupLabel}`, 14, 23);
  doc.text(`Generated on: ${new Date().toLocaleString('en-IN')}`, 14, 29);
  doc.text(`Total Customers: ${customers.length}   |   Total Groups: ${groups.length}`, 14, 34);

  let currentY = 42;
  let serialCounter = 1;

  groups.forEach((group, groupIndex) => {
    // Check if we need a new page before starting a group header
    if (currentY > 180) {
      doc.addPage();
      currentY = 20;
    }

    doc.setFontSize(11);
    doc.setFont(undefined, 'bold');
    doc.setTextColor(0, 148, 133);
    doc.text(`${group.groupName} (${group.customers.length} customer${group.customers.length !== 1 ? 's' : ''})`, 14, currentY);
    doc.setTextColor(0, 0, 0);
    currentY += 4;

    autoTable(doc, {
      startY: currentY,
      head: [['#', 'Name', 'Email', 'Phone', 'Orders', 'Total Spent', 'Credit Due', 'Joined']],
      body: group.customers.map(c => [
        serialCounter++,
        c.name,
        c.email || '-',
        c.phone || '-',
        c.totalOrders,
        formatCurrency(c.totalSpent),
        formatCurrency(c.creditOutstanding),
        formatDate(c.createdAt)
      ]),
      styles: { fontSize: 8, cellPadding: 2.5 },
      headStyles: { fillColor: [26, 34, 43], textColor: 255, fontStyle: 'bold', fontSize: 8 },
      alternateRowStyles: { fillColor: [245, 247, 248] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        5: { halign: 'right' },
        6: { halign: 'right' },
        4: { halign: 'center' }
      },
      margin: { left: 14, right: 14 }
    });

    currentY = doc.lastAutoTable.finalY + 10;
  });

  const fileName = `${shopName.replace(/\s+/g, '-')}-Customers-By${groupLabel}-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
};

// Individual customer profile PDF (unchanged from before)
export const exportCustomerProfileToPDF = (customer, orders, stats, shopName = 'New Sona Enterprises') => {
  const doc = new jsPDF();

  doc.setFontSize(16);
  doc.setFont(undefined, 'bold');
  doc.text(shopName, 14, 16);

  doc.setFontSize(12);
  doc.text('Customer Profile', 14, 24);

  doc.setFontSize(10);
  doc.setFont(undefined, 'normal');
  let y = 34;
  doc.text(`Name: ${customer.name}`, 14, y); y += 6;
  doc.text(`Email: ${customer.email || 'Not provided'}`, 14, y); y += 6;
  doc.text(`Phone: ${customer.phone || 'Not provided'}`, 14, y); y += 6;
  if (customer.address?.street) {
    doc.text(
      `Address: ${customer.address.street}, ${customer.address.city}, ${customer.address.state} ${customer.address.pincode}`,
      14, y
    );
    y += 6;
  }
  doc.text(`Customer since: ${formatDate(customer.createdAt)}`, 14, y); y += 10;

  doc.setFont(undefined, 'bold');
  doc.text(
    `Total Orders: ${stats.totalOrders}   |   Total Spent: ${formatCurrency(stats.totalSpent)}   |   Credit Due: ${formatCurrency(stats.creditOutstanding)}`,
    14, y
  );
  y += 6;

  autoTable(doc, {
    startY: y + 4,
    head: [['Invoice', 'Date', 'Items', 'Method', 'Payment Status', 'Order Status', 'Total']],
    body: orders.map(o => [
      o.invoiceNumber,
      formatDate(o.createdAt),
      o.items.length,
      o.payment.method.toUpperCase(),
      o.payment.status,
      o.orderStatus,
      formatCurrency(o.grandTotal)
    ]),
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [0, 148, 133], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 247, 248] },
    columnStyles: { 6: { halign: 'right' } }
  });

  const fileName = `${customer.name.replace(/\s+/g, '-')}-Profile-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
};