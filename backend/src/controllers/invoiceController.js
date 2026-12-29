const db = require('../db/database');
const { validationResult } = require('express-validator');

function normalizeInvoiceNotesValue(invoice) {
  if (!invoice) return invoice;
  const normalizedNotes = invoice.notes || invoice.description || null;
  return {
    ...invoice,
    description: normalizedNotes,
    notes: normalizedNotes
  };
}

// Helper: join invoices with customer name
const invoiceQuery = `
  SELECT i.*, c.name as customer_name
  FROM invoices i
  JOIN customers c ON i.customer_id = c.id
`;
const legacyInvoiceCondition = `
  i.delivery_list_id IS NULL
  AND i.invoice_type = 'LEGACY'
  AND i.deleted_at IS NULL
`;

// GET /api/invoices?year=&month=
function getInvoicesByMonth(req, res) {
  const { year, month } = req.query;

  try {
    let query, rows;

    if (year && month) {
      // Filter by Gregorian year/month
      const paddedMonth = String(month).padStart(2, '0');
      const datePrefix = `${year}-${paddedMonth}`;
      query = `${invoiceQuery} WHERE ${legacyInvoiceCondition} AND i.date LIKE ? ORDER BY i.date DESC, i.id DESC`;
      rows = db.prepare(query).all(`${datePrefix}%`);
    } else {
      // Return all invoices if no filter provided
      query = `${invoiceQuery} WHERE ${legacyInvoiceCondition} ORDER BY i.date DESC, i.id DESC`;
      rows = db.prepare(query).all();
    }

    res.json(rows.map(normalizeInvoiceNotesValue));
  } catch (err) {
    console.error('Get invoices error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// GET /api/invoices/customer/:customerId
function getCustomerInvoices(req, res) {
  const { customerId } = req.params;

  try {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const rows = db.prepare(`${invoiceQuery} WHERE ${legacyInvoiceCondition} AND i.customer_id = ? ORDER BY i.date DESC, i.id DESC`).all(customerId);
    res.json({ customer, invoices: rows.map(normalizeInvoiceNotesValue) });
  } catch (err) {
    console.error('Get customer invoices error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// GET /api/invoices/search?q=&start_date=&end_date=&customer_id=
function searchInvoices(req, res) {
  const { q, start_date, end_date, customer_id } = req.query;

  try {
    let conditions = [legacyInvoiceCondition];
    let params = [];

    if (customer_id) {
      conditions.push('i.customer_id = ?');
      params.push(customer_id);
    }

    if (q) {
      conditions.push('(i.description LIKE ? OR i.notes LIKE ? OR c.name LIKE ?)');
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }

    if (start_date) {
      conditions.push('i.date >= ?');
      params.push(start_date);
    }

    if (end_date) {
      conditions.push('i.date <= ?');
      params.push(end_date);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `${invoiceQuery} ${whereClause} ORDER BY i.date DESC, i.id DESC`;

    const rows = db.prepare(query).all(...params);
    res.json(rows.map(normalizeInvoiceNotesValue));
  } catch (err) {
    console.error('Search invoices error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// POST /api/invoices
function createInvoice(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { customer_id, date, price, description, notes } = req.body;
  const normalizedNotes = notes !== undefined
    ? (notes ? String(notes).trim() : null)
    : (description ? String(description).trim() : null);
  const normalizedDescription = normalizedNotes;

  try {
    // Verify customer exists
    const customer = db.prepare('SELECT id FROM customers WHERE id = ?').get(customer_id);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const result = db.transaction(() => {
      const inserted = db.prepare(
        'INSERT INTO invoices (customer_id, date, price, description, notes) VALUES (?, ?, ?, ?, ?)'
      ).run(customer_id, date, price, normalizedDescription, normalizedNotes);
      db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, after_json)
        VALUES (?, 'INVOICE', ?, 'CREATE_LEGACY_INVOICE', ?)`)
        .run(req.user.id, String(inserted.lastInsertRowid), JSON.stringify({ customer_id, date, price }));
      require('../services/customerPaymentService').createCustomerPaymentService(db).allocateCredit(Number(customer_id));
      return inserted;
    })();

    const invoice = db.prepare(`${invoiceQuery} WHERE i.id = ?`).get(result.lastInsertRowid);
    res.status(201).json(normalizeInvoiceNotesValue(invoice));
  } catch (err) {
    console.error('Create invoice error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// PUT /api/invoices/:id
function updateInvoice(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { id } = req.params;
  const { customer_id, date, price, description, notes } = req.body;

  try {
    const invoice = db.prepare(`
      SELECT * FROM invoices
      WHERE id = ? AND delivery_list_id IS NULL
        AND invoice_type = 'LEGACY' AND deleted_at IS NULL
    `).get(id);
    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    if (db.prepare('SELECT 1 FROM damaged_assets WHERE invoice_id = ? LIMIT 1').get(id)) {
      return res.status(409).json({ message: 'این فاکتور دارای خسارت ثبت‌شده است و ویرایش مستقیم آن مجاز نیست' });
    }
    const allocated = Number(db.prepare(`SELECT COALESCE(SUM(a.amount_toman), 0) AS total
      FROM customer_invoice_allocations a JOIN customer_payments cp ON cp.id = a.customer_payment_id
      WHERE a.invoice_id = ? AND cp.voided_at IS NULL`).get(id).total);
    if (allocated > 0 && ((customer_id && Number(customer_id) !== Number(invoice.customer_id))
      || (price !== undefined && Number(price) < allocated))) {
      return res.status(409).json({ message: 'ابتدا پرداخت تخصیص‌یافته را باطل کنید' });
    }

    // Verify customer exists if being changed
    if (customer_id) {
      const customer = db.prepare('SELECT id FROM customers WHERE id = ?').get(customer_id);
      if (!customer) {
        return res.status(404).json({ message: 'Customer not found' });
      }
    }

    const nextNotes = notes !== undefined
      ? (notes ? String(notes).trim() : null)
      : description !== undefined
        ? (description ? String(description).trim() : null)
        : (invoice.notes || invoice.description || null);
    const nextDescription = nextNotes;

    db.transaction(() => {
      db.prepare(
        'UPDATE invoices SET customer_id = ?, date = ?, price = ?, description = ?, notes = ? WHERE id = ?'
      ).run(
        customer_id || invoice.customer_id,
        date || invoice.date,
        price !== undefined ? price : invoice.price,
        nextDescription,
        nextNotes,
        id
      );
      db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, before_json, after_json)
        VALUES (?, 'INVOICE', ?, 'UPDATE_LEGACY_INVOICE', ?, ?)`)
        .run(req.user.id, String(id), JSON.stringify({ customer_id: invoice.customer_id,
          date: invoice.date, price: invoice.price }), JSON.stringify({ customer_id: customer_id || invoice.customer_id,
          date: date || invoice.date, price: price !== undefined ? price : invoice.price }));
      const payments = require('../services/customerPaymentService').createCustomerPaymentService(db);
      if (allocated > 0) payments.recalculateStandaloneInvoice(Number(id));
      payments.allocateCredit(Number(customer_id || invoice.customer_id));
    })();

    const updated = db.prepare(`${invoiceQuery} WHERE ${legacyInvoiceCondition} AND i.id = ?`).get(id);
    res.json(normalizeInvoiceNotesValue(updated));
  } catch (err) {
    console.error('Update invoice error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// DELETE /api/invoices/:id
function deleteInvoice(req, res) {
  const { id } = req.params;

  try {
    const invoice = db.prepare(`
      SELECT * FROM invoices
      WHERE id = ? AND delivery_list_id IS NULL
        AND invoice_type = 'LEGACY' AND deleted_at IS NULL
    `).get(id);
    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    if (db.prepare('SELECT 1 FROM damaged_assets WHERE invoice_id = ? OR related_invoice_id = ? LIMIT 1').get(id, id)) {
      return res.status(409).json({ message: 'این فاکتور به پرونده اموال خسارتی متصل است و قابل حذف نیست' });
    }
    if (db.prepare(`SELECT 1 FROM customer_invoice_allocations a
      JOIN customer_payments cp ON cp.id = a.customer_payment_id
      WHERE a.invoice_id = ? AND cp.voided_at IS NULL LIMIT 1`).get(id)) {
      return res.status(409).json({ message: 'این فاکتور پرداخت تخصیص‌یافته دارد؛ ابتدا پرداخت را باطل کنید' });
    }

    db.prepare('UPDATE invoices SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?').run(id);
    db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      VALUES (?, 'INVOICE', ?, 'DELETE_LEGACY_INVOICE', ?, ?)`)
      .run(req.user.id, String(id), JSON.stringify({ customer_id: invoice.customer_id, price: invoice.price }), JSON.stringify({ deleted: true }));
    res.json({ message: 'Invoice deleted successfully' });
  } catch (err) {
    console.error('Delete invoice error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// PATCH /api/invoices/:id/status
function updateInvoiceStatus(req, res) {
  const { id } = req.params;
  const { field, value } = req.body;
  const enabled = value === true || value === 'true' || value === 1 || value === '1';

  // Validate field
  if (!['is_shipped', 'is_settled'].includes(field)) {
    return res.status(400).json({ message: 'Invalid field. Must be is_shipped or is_settled' });
  }

  try {
    const invoice = db.prepare(`
      SELECT * FROM invoices
      WHERE id = ? AND delivery_list_id IS NULL
        AND invoice_type = 'LEGACY' AND deleted_at IS NULL
    `).get(id);
    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    if (field === 'is_settled'
      && db.prepare(`SELECT 1 FROM customer_invoice_allocations a
        JOIN customer_payments cp ON cp.id = a.customer_payment_id
        WHERE a.invoice_id = ? AND cp.voided_at IS NULL LIMIT 1`).get(id)) {
      return res.status(409).json({ message: 'وضعیت این فاکتور از پرداخت‌های تخصیص‌یافته محاسبه می‌شود' });
    }

    db.prepare(`UPDATE invoices SET ${field} = ? WHERE id = ?`).run(enabled ? 1 : 0, id);
    if (field === 'is_shipped') {
      db.prepare(`UPDATE invoices SET send_status = ? WHERE id = ?`).run(enabled ? 'SENT' : 'NOT_SENT', id);
      require('../routes/damagedAssetRoutes').syncInvoiceAssets(Number(id));
    }
    if (field === 'is_settled') {
      db.prepare(`UPDATE invoices SET settlement_status = ? WHERE id = ?`).run(enabled ? 'PAID' : 'UNPAID', id);
    }
    db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, before_json, after_json)
      VALUES (?, 'INVOICE', ?, 'UPDATE_LEGACY_INVOICE_STATUS', ?, ?)`)
      .run(req.user.id, String(id), JSON.stringify({ field, value: Boolean(invoice[field]) }),
        JSON.stringify({ field, value: enabled }));

    const updated = db.prepare(`${invoiceQuery} WHERE ${legacyInvoiceCondition} AND i.id = ?`).get(id);
    res.json(normalizeInvoiceNotesValue(updated));
  } catch (err) {
    console.error('Update invoice status error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// GET /api/invoices/stats?groupBy=month|year&year=YYYY&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
// Get aggregated statistics. Supports optional start_date/end_date for date range filtering
function getInvoiceStats(req, res) {
  const groupBy = req.query.groupBy === 'year' ? 'year' : 'month';
  const year = String(req.query.year || '').trim();
  const startDate = String(req.query.start_date || '').trim();
  const endDate = String(req.query.end_date || '').trim();
  const periodExpression = groupBy === 'year' ? 'SUBSTR(i.date, 1, 4)' : 'SUBSTR(i.date, 1, 7)';

  try {
    const conditions = [];
    const params = [];

    // If explicit date range provided, use it (preferred for Persian-year support)
    if (startDate && endDate) {
      conditions.push('i.date >= ?');
      conditions.push('i.date <= ?');
      params.push(startDate, endDate);
    } else if (groupBy === 'month' && year) {
      // Backwards-compatible: if year provided (Gregorian), filter by that year
      conditions.push('SUBSTR(i.date, 1, 4) = ?');
      params.push(year);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `
      SELECT 
        ${periodExpression} as period,
        COUNT(*) as invoice_count,
        COALESCE(SUM(i.price), 0) as total_income
      FROM invoices i
      ${whereClause}
      GROUP BY ${periodExpression}
      ORDER BY period ASC
    `;

    const rows = db.prepare(query).all(...params);
    res.json({ groupBy, rows });
  } catch (err) {
    console.error('Get invoice stats error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

module.exports = {
  getInvoicesByMonth,
  getCustomerInvoices,
  searchInvoices,
  createInvoice,
  updateInvoice,
  deleteInvoice,
  updateInvoiceStatus,
  getInvoiceStats
};
