const db = require('../db/database');
const { validationResult } = require('express-validator');
const { estimateListTotal } = require('../services/deliveryListDraftService');

const ACCOUNT_STATUS_VALUES = ['خوش حساب', 'پرداخت نقدی', 'بد حساب'];

function getCustomerCredits() {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'customer_payments'").get()) return new Map();
  return new Map(db.prepare(`SELECT cp.customer_id,
    SUM(cp.amount_toman - COALESCE((SELECT SUM(a.amount_toman)
      FROM customer_payment_allocations a WHERE a.customer_payment_id = cp.id), 0)
      - COALESCE((SELECT SUM(a.amount_toman)
      FROM customer_invoice_allocations a WHERE a.customer_payment_id = cp.id), 0)) AS credit
    FROM customer_payments cp WHERE cp.voided_at IS NULL GROUP BY cp.customer_id`).all()
    .map((row) => [Number(row.customer_id), Number(row.credit) || 0]));
}

function getUninvoicedEstimateByCustomer() {
  const rows = db.prepare(`
    SELECT dl.customer_id, dl.delivered_at, dl.expected_return_at,
           dl.billing_cutoff_minutes_snapshot, dl.night_before,
           COALESCE(SUM(dli.daily_price_toman * dli.delivered_quantity), 0) AS daily_total_toman
    FROM delivery_lists dl
    LEFT JOIN delivery_list_items dli ON dli.delivery_list_id = dl.id AND dli.deleted_at IS NULL
    WHERE dl.archived_at IS NULL AND dl.status <> 'DRAFT'
      AND dl.invoice_status <> 'NO_INVOICE_NEEDED'
      AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.delivery_list_id = dl.id
        AND i.status = 'ISSUED' AND i.deleted_at IS NULL)
    GROUP BY dl.id
  `).all();
  const totals = new Map();
  for (const row of rows) {
    const customerId = Number(row.customer_id);
    if (!customerId) continue;
    totals.set(customerId, (totals.get(customerId) || 0) + estimateListTotal(row));
  }
  return totals;
}

function normalizeCustomerPayload(body = {}) {
  const legacyName = String(body.name || '').trim();
  let firstName = String(body.first_name || '').trim();
  let lastName = String(body.last_name || '').trim();

  if ((!firstName || !lastName) && legacyName) {
    const parts = legacyName.split(/\s+/).filter(Boolean);
    firstName = firstName || (parts.shift() || '');
    lastName = lastName || parts.join(' ');
  }

  const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || legacyName;

  const hasNotesField = Object.prototype.hasOwnProperty.call(body, 'notes');

  return {
    firstName,
    lastName,
    fullName,
    phone: body.phone ? String(body.phone).trim() : null,
    referrer: body.referrer ? String(body.referrer).trim() : null,
    notes: hasNotesField ? (body.notes ? String(body.notes).trim() : null) : undefined,
    accountStatus: ACCOUNT_STATUS_VALUES.includes(String(body.account_status || '').trim())
      ? String(body.account_status || '').trim()
      : null
  };
}

function mapCustomerRow(row) {
  if (!row) return row;
  const first = String(row.first_name || '').trim();
  const last = String(row.last_name || '').trim();
  const fullName = [first, last].filter(Boolean).join(' ').trim() || row.name;

  return {
    ...row,
    first_name: first,
    last_name: last,
    name: fullName,
    phone: row.phone || '',
    referrer: row.referrer || '',
    notes: row.notes || '',
    account_status: row.account_status || ''
  };
}

function normalizePhone(value) {
  const digits = String(value || '')
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');
  if (digits.startsWith('0098')) return `0${digits.slice(4)}`;
  if (digits.startsWith('98') && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith('9') && digits.length === 10) return `0${digits}`;
  return digits;
}

function findCustomerByPhone(phone, excludedId = null) {
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) return null;

  const customers = db.prepare('SELECT id, phone FROM customers WHERE phone IS NOT NULL AND TRIM(phone) <> ?').all('');
  return customers.find((customer) => {
    if (excludedId && String(customer.id) === String(excludedId)) return false;
    return normalizePhone(customer.phone) === normalizedPhone;
  }) || null;
}

// GET /api/customers
function getAllCustomers(req, res) {
  try {
    const accountCredits = getCustomerCredits();
    const uninvoicedEstimates = getUninvoicedEstimateByCustomer();
    const customers = db.prepare(`
      SELECT c.*,
             COALESCE(workflow.invoiced_total_toman, 0) AS workflow_invoiced_toman,
             COALESCE(paid.paid_total_toman, 0) AS paid_total_toman,
             COALESCE(legacy.legacy_balance_toman, 0) AS legacy_balance_toman,
             COALESCE(standalone.standalone_balance_toman, 0) AS standalone_balance_toman,
             MAX(0, COALESCE(workflow.invoiced_total_toman, 0) - COALESCE(paid.paid_total_toman, 0))
               + COALESCE(legacy.legacy_balance_toman, 0) AS balance_toman,
             MAX(0, COALESCE(paid.paid_total_toman, 0) - COALESCE(workflow.invoiced_total_toman, 0))
               AS credit_toman,
             COALESCE(open_lists.open_list_count, 0) AS open_list_count
      FROM customers c
      LEFT JOIN (
        SELECT dl.customer_id, SUM(i.final_amount_toman) AS invoiced_total_toman
        FROM invoices i
        JOIN delivery_lists dl ON dl.id = i.delivery_list_id
        WHERE dl.archived_at IS NULL AND i.status = 'ISSUED' AND i.deleted_at IS NULL
        GROUP BY dl.customer_id
      ) workflow ON workflow.customer_id = c.id
      LEFT JOIN (
        SELECT dl.customer_id, SUM(p.amount_toman) AS paid_total_toman
        FROM payments p
        JOIN delivery_lists dl ON dl.id = p.delivery_list_id
        WHERE p.voided_at IS NULL AND dl.archived_at IS NULL
        GROUP BY dl.customer_id
      ) paid ON paid.customer_id = c.id
      LEFT JOIN (
        SELECT i.customer_id, SUM(MAX(0, i.price - COALESCE((SELECT SUM(a.amount_toman)
          FROM customer_invoice_allocations a JOIN customer_payments cp ON cp.id = a.customer_payment_id
          WHERE a.invoice_id = i.id AND cp.voided_at IS NULL), 0))) AS legacy_balance_toman
        FROM invoices i WHERE i.delivery_list_id IS NULL AND i.invoice_type = 'LEGACY'
          AND i.deleted_at IS NULL AND COALESCE(i.is_settled, 0) = 0
        GROUP BY i.customer_id
      ) legacy ON legacy.customer_id = c.id
      LEFT JOIN (
        SELECT i.customer_id, SUM(MAX(0, i.final_amount_toman - COALESCE((SELECT SUM(a.amount_toman)
          FROM customer_invoice_allocations a JOIN customer_payments cp ON cp.id = a.customer_payment_id
          WHERE a.invoice_id = i.id AND cp.voided_at IS NULL), 0))) AS standalone_balance_toman
        FROM invoices i WHERE i.delivery_list_id IS NULL AND i.invoice_type <> 'LEGACY'
          AND i.status = 'ISSUED' AND i.deleted_at IS NULL AND i.settlement_status <> 'PAID'
        GROUP BY i.customer_id
      ) standalone ON standalone.customer_id = c.id
      LEFT JOIN (
        SELECT customer_id, COUNT(*) AS open_list_count
        FROM delivery_lists
        WHERE archived_at IS NULL AND status <> 'COMPLETED'
        GROUP BY customer_id
      ) open_lists ON open_lists.customer_id = c.id
      WHERE c.deleted_at IS NULL
      ORDER BY c.name ASC
    `).all().map((row) => ({
      ...mapCustomerRow(row),
      workflow_invoiced_toman: Number(row.workflow_invoiced_toman) || 0,
      uninvoiced_estimate_toman: uninvoicedEstimates.get(Number(row.id)) || 0,
      paid_total_toman: Number(row.paid_total_toman) || 0,
      legacy_balance_toman: Number(row.legacy_balance_toman) || 0,
      standalone_balance_toman: Number(row.standalone_balance_toman) || 0,
      balance_toman: Math.max(0, Number(row.workflow_invoiced_toman || 0)
        + (uninvoicedEstimates.get(Number(row.id)) || 0) - Number(row.paid_total_toman || 0))
        + Number(row.legacy_balance_toman || 0) + Number(row.standalone_balance_toman || 0)
        - (accountCredits.get(Number(row.id)) || 0),
      credit_toman: Math.max(0, Number(row.paid_total_toman || 0)
        - Number(row.workflow_invoiced_toman || 0)
        - (uninvoicedEstimates.get(Number(row.id)) || 0)) + (accountCredits.get(Number(row.id)) || 0),
      open_list_count: Number(row.open_list_count) || 0
    }));
    res.json(customers);
  } catch (err) {
    console.error('Get customers error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// GET /api/customers/overview
function getCustomersOverview(req, res) {
  try {
    const accountCredits = getCustomerCredits();
    const uninvoicedEstimates = getUninvoicedEstimateByCustomer();
    const rows = db.prepare(`
      SELECT
        c.id,
        c.name,
        c.first_name,
        c.last_name,
        c.phone,
        c.referrer,
        c.account_status,
        c.created_at,
        (SELECT COUNT(*)
           FROM delivery_lists dl
          WHERE dl.customer_id = c.id AND dl.archived_at IS NULL
        ) AS list_count,
        (SELECT COUNT(*)
           FROM invoices i JOIN delivery_lists dl ON dl.id = i.delivery_list_id
          WHERE dl.customer_id = c.id AND dl.archived_at IS NULL
            AND i.status = 'ISSUED'
            AND i.deleted_at IS NULL
        ) AS invoice_count,
        (SELECT COALESCE(SUM(i.final_amount_toman), 0)
           FROM invoices i JOIN delivery_lists dl ON dl.id = i.delivery_list_id
          WHERE dl.customer_id = c.id AND dl.archived_at IS NULL
            AND i.status = 'ISSUED'
            AND i.deleted_at IS NULL
        ) AS total_invoices_amount,
        (SELECT COALESCE(SUM(MAX(0, i.final_amount_toman - COALESCE((SELECT SUM(a.amount_toman)
             FROM customer_invoice_allocations a JOIN customer_payments cp ON cp.id = a.customer_payment_id
             WHERE a.invoice_id = i.id AND cp.voided_at IS NULL), 0))), 0)
           FROM invoices i
          WHERE i.customer_id = c.id AND i.delivery_list_id IS NULL
            AND i.invoice_type <> 'LEGACY' AND i.status = 'ISSUED' AND i.deleted_at IS NULL
            AND i.settlement_status <> 'PAID'
        ) AS standalone_invoices_amount,
        (SELECT COALESCE(SUM(MAX(0, i.price - COALESCE((SELECT SUM(a.amount_toman)
             FROM customer_invoice_allocations a JOIN customer_payments cp ON cp.id = a.customer_payment_id
             WHERE a.invoice_id = i.id AND cp.voided_at IS NULL), 0))), 0)
           FROM invoices i
          WHERE i.customer_id = c.id AND i.delivery_list_id IS NULL
            AND i.invoice_type = 'LEGACY' AND i.deleted_at IS NULL AND COALESCE(i.is_settled, 0) = 0
        ) AS legacy_balance_toman,
        (SELECT COALESCE(SUM(p.amount_toman), 0)
           FROM payments p JOIN delivery_lists dl ON dl.id = p.delivery_list_id
          WHERE dl.customer_id = c.id AND p.voided_at IS NULL AND dl.archived_at IS NULL
        ) AS paid_total_toman
      FROM customers c
      WHERE c.deleted_at IS NULL
      ORDER BY total_invoices_amount DESC, invoice_count DESC, c.created_at DESC
    `).all();

    const normalized = rows.map((row) => ({
      ...mapCustomerRow(row),
      list_count: Number(row.list_count) || 0,
      invoice_count: Number(row.invoice_count) || 0,
      total_invoices_amount: Number(row.total_invoices_amount) || 0,
      net_balance_toman: Number(row.total_invoices_amount || 0)
        + (uninvoicedEstimates.get(Number(row.id)) || 0)
        + Number(row.standalone_invoices_amount || 0)
        + Number(row.legacy_balance_toman || 0)
        - Number(row.paid_total_toman || 0) - (accountCredits.get(Number(row.id)) || 0)
    }));

    res.json(normalized);
  } catch (err) {
    console.error('Get customers overview error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// GET /api/customers/:id/workflow
function getCustomerWorkflow(req, res) {
  const { id } = req.params;

  try {
    const accountCredits = getCustomerCredits();
    const customer = db.prepare('SELECT * FROM customers WHERE id = ? AND deleted_at IS NULL').get(id);
    if (!customer) return res.status(404).json({ message: 'Customer not found' });

    const lists = db.prepare(`
      SELECT
        dl.id, dl.list_number, dl.status, dl.invoice_status,
        dl.invoice_send_status, dl.settlement_status, dl.delivered_at,
        dl.expected_return_at, dl.completed_at, dl.created_at,
        dl.billing_cutoff_minutes_snapshot, dl.night_before,
        (SELECT COALESCE(SUM(dli.daily_price_toman * dli.delivered_quantity), 0)
           FROM delivery_list_items dli WHERE dli.delivery_list_id = dl.id
             AND dli.deleted_at IS NULL) AS daily_total_toman,
        (SELECT MAX(re.returned_at)
           FROM return_events re
          WHERE re.delivery_list_id = dl.id AND re.deleted_at IS NULL
        ) AS last_returned_at,
        (SELECT COUNT(*) FROM invoices i WHERE i.delivery_list_id = dl.id
          AND i.status = 'ISSUED' AND i.deleted_at IS NULL) AS issued_invoice_count,
        (SELECT COUNT(*) FROM invoices i WHERE i.delivery_list_id = dl.id
          AND i.status = 'ISSUED' AND i.eitaa_issued_at IS NOT NULL
          AND i.deleted_at IS NULL) AS eitaa_issued_invoice_count,
        COALESCE((SELECT SUM(dli.delivered_quantity - COALESCE((SELECT SUM(rei.healthy_quantity + rei.damaged_quantity)
          FROM return_event_items rei WHERE rei.delivery_list_item_id = dli.id AND rei.deleted_at IS NULL), 0))
          FROM delivery_list_items dli WHERE dli.delivery_list_id = dl.id AND dli.deleted_at IS NULL), 0) AS remaining_quantity,
        (SELECT COUNT(*) FROM return_event_items rei
          JOIN return_events re ON re.id = rei.return_event_id AND re.deleted_at IS NULL
          JOIN delivery_list_items dli ON dli.id = rei.delivery_list_item_id AND dli.deleted_at IS NULL
          WHERE dli.delivery_list_id = dl.id AND rei.deleted_at IS NULL
            AND rei.invoice_excluded_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM invoice_lines il WHERE il.return_event_item_id = rei.id
              AND il.line_type = 'RENTAL' AND il.deleted_at IS NULL)) AS pending_invoice_item_count,
        (SELECT COALESCE(SUM(i.final_amount_toman), 0)
           FROM invoices i
          WHERE i.delivery_list_id = dl.id
            AND i.status = 'ISSUED' AND i.deleted_at IS NULL
        ) AS invoice_total_toman,
        (SELECT COALESCE(SUM(p.amount_toman), 0)
           FROM payments p
          WHERE p.delivery_list_id = dl.id AND p.voided_at IS NULL
        ) AS paid_total_toman
      FROM delivery_lists dl
      WHERE dl.customer_id = ? AND dl.archived_at IS NULL
      ORDER BY COALESCE(dl.delivered_at, dl.created_at) DESC, dl.id DESC
    `).all(id).map((list) => {
      const estimatedTotal = list.status === 'DRAFT' ? 0 : estimateListTotal(list);
      const payableTotal = list.invoice_status === 'NO_INVOICE_NEEDED' ? 0
        : Number(list.issued_invoice_count) > 0
        ? Number(list.invoice_total_toman) || 0 : estimatedTotal;
      const paidTotal = Number(list.paid_total_toman) || 0;
      return {
        ...list,
        invoice_total_toman: Number(list.invoice_total_toman) || 0,
        estimated_total_toman: estimatedTotal,
        payable_total_toman: payableTotal,
        paid_total_toman: paidTotal,
        balance_toman: Math.max(0, payableTotal - paidTotal)
      };
    });

    const summary = lists.reduce((result, list) => {
      result.list_count += 1;
      if (list.invoice_status === 'ISSUED' || list.invoice_status === 'PARTIALLY_ISSUED') {
        result.invoice_count += 1;
      }
      result.invoiced_total_toman += list.invoice_total_toman;
      result.payable_total_toman += list.payable_total_toman;
      result.paid_total_toman += list.paid_total_toman;
      result.balance_toman += list.balance_toman;
      return result;
    }, {
      list_count: 0,
      invoice_count: 0,
      invoiced_total_toman: 0,
      payable_total_toman: 0,
      paid_total_toman: 0,
      balance_toman: 0
    });

    const legacy = db.prepare(`
      SELECT COUNT(*) AS invoice_count, COALESCE(SUM(MAX(0, i.price - COALESCE((SELECT SUM(a.amount_toman)
        FROM customer_invoice_allocations a JOIN customer_payments cp ON cp.id = a.customer_payment_id
        WHERE a.invoice_id = i.id AND cp.voided_at IS NULL), 0))), 0) AS balance_toman
      FROM invoices i
      WHERE i.customer_id = ? AND i.delivery_list_id IS NULL AND i.invoice_type = 'LEGACY'
        AND i.deleted_at IS NULL AND COALESCE(i.is_settled, 0) = 0
    `).get(id);
    summary.legacy_invoice_count = Number(legacy.invoice_count) || 0;
    summary.legacy_balance_toman = Number(legacy.balance_toman) || 0;
    summary.balance_toman += summary.legacy_balance_toman;
    summary.invoiced_total_toman += summary.legacy_balance_toman;
    summary.payable_total_toman += summary.legacy_balance_toman;
    const standalone = db.prepare(`SELECT COUNT(*) AS invoice_count,
      COALESCE(SUM(MAX(0, i.final_amount_toman - COALESCE((SELECT SUM(a.amount_toman)
        FROM customer_invoice_allocations a JOIN customer_payments cp ON cp.id = a.customer_payment_id
        WHERE a.invoice_id = i.id AND cp.voided_at IS NULL), 0))), 0) AS amount
      FROM invoices i WHERE i.customer_id = ? AND i.delivery_list_id IS NULL AND i.invoice_type <> 'LEGACY'
        AND i.status = 'ISSUED' AND i.deleted_at IS NULL AND i.settlement_status <> 'PAID'`).get(id);
    summary.invoice_count += Number(standalone.invoice_count) || 0;
    summary.invoiced_total_toman += Number(standalone.amount) || 0;
    summary.payable_total_toman += Number(standalone.amount) || 0;
    summary.balance_toman += Number(standalone.amount) || 0;
    summary.net_balance_toman = summary.payable_total_toman - summary.paid_total_toman;
    summary.credit_toman = Math.max(0, summary.paid_total_toman
      - (summary.payable_total_toman - summary.legacy_balance_toman)) + (accountCredits.get(Number(id)) || 0);
    summary.balance_toman = Math.max(0, summary.balance_toman - (accountCredits.get(Number(id)) || 0));
    summary.net_balance_toman -= accountCredits.get(Number(id)) || 0;
    summary.open_list_count = lists.filter((list) => list.status !== 'COMPLETED').length;

    res.json({ customer: mapCustomerRow(customer), lists, summary });
  } catch (err) {
    console.error('Get customer workflow error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// POST /api/customers
function createCustomer(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  const payload = normalizeCustomerPayload(req.body);
  if (!payload.fullName) {
    return res.status(400).json({ message: 'Customer name is required' });
  }

  try {
    const phoneDuplicate = findCustomerByPhone(payload.phone);
    if (phoneDuplicate) {
      return res.status(400).json({ message: 'Customer with this phone already exists', id: phoneDuplicate.id });
    }

    // Check if customer with same identity exists
    const existing = db
      .prepare('SELECT id FROM customers WHERE LOWER(TRIM(name)) = LOWER(?)')
      .get(payload.fullName);

    if (existing) {
      return res.status(400).json({ message: 'Customer with this name already exists', id: existing.id });
    }

    const result = db
      .prepare('INSERT INTO customers (name, first_name, last_name, phone, referrer, notes, account_status) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(payload.fullName, payload.firstName, payload.lastName, payload.phone, payload.referrer, payload.notes ?? null, payload.accountStatus);

    const customer = mapCustomerRow(db.prepare('SELECT * FROM customers WHERE id = ?').get(result.lastInsertRowid));
    res.status(201).json(customer);
  } catch (err) {
    console.error('Create customer error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// PUT /api/customers/:id
function updateCustomer(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  const { id } = req.params;
  const payload = normalizeCustomerPayload(req.body);
  if (!payload.fullName) {
    return res.status(400).json({ message: 'Customer name is required' });
  }

  try {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const phoneDuplicate = findCustomerByPhone(payload.phone, id);
    if (phoneDuplicate) {
      return res.status(400).json({ message: 'Customer with this phone already exists', id: phoneDuplicate.id });
    }

    const duplicate = db
      .prepare('SELECT id FROM customers WHERE id <> ? AND LOWER(TRIM(name)) = LOWER(?)')
      .get(id, payload.fullName);

    if (duplicate) {
      return res.status(400).json({ message: 'Customer with this name already exists', id: duplicate.id });
    }

    db.prepare('UPDATE customers SET name = ?, first_name = ?, last_name = ?, phone = ?, referrer = ?, notes = ?, account_status = ? WHERE id = ?').run(
      payload.fullName,
      payload.firstName,
      payload.lastName,
      payload.phone,
      payload.referrer,
      payload.notes !== undefined ? payload.notes : customer.notes,
      payload.accountStatus,
      id
    );

    const updated = mapCustomerRow(db.prepare('SELECT * FROM customers WHERE id = ?').get(id));
    res.json(updated);
  } catch (err) {
    console.error('Update customer error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// PATCH /api/customers/:id/notes
function updateCustomerNotes(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { id } = req.params;
  const rawNotes = req.body?.notes;
  const notes = rawNotes ? String(rawNotes).trim() : null;

  try {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    db.prepare('UPDATE customers SET notes = ? WHERE id = ?').run(notes, id);
    const updated = mapCustomerRow(db.prepare('SELECT * FROM customers WHERE id = ?').get(id));
    res.json(updated);
  } catch (err) {
    console.error('Update customer notes error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// PATCH /api/customers/:id/profile
function updateCustomerProfile(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { id } = req.params;
  const hasFirstName = Object.prototype.hasOwnProperty.call(req.body || {}, 'first_name');
  const hasLastName = Object.prototype.hasOwnProperty.call(req.body || {}, 'last_name');
  const hasPhone = Object.prototype.hasOwnProperty.call(req.body || {}, 'phone');
  const hasReferrer = Object.prototype.hasOwnProperty.call(req.body || {}, 'referrer');
  const hasAccountStatus = Object.prototype.hasOwnProperty.call(req.body || {}, 'account_status');

  try {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const nextFirstName = hasFirstName ? String(req.body.first_name || '').trim() : String(customer.first_name || '').trim();
    const nextLastName = hasLastName ? String(req.body.last_name || '').trim() : String(customer.last_name || '').trim();
    if (!nextFirstName || !nextLastName) {
      return res.status(400).json({ message: 'Customer first_name and last_name are required' });
    }

    const nextPhone = hasPhone ? (req.body.phone ? String(req.body.phone).trim() : null) : customer.phone;
    const nextReferrer = hasReferrer ? (req.body.referrer ? String(req.body.referrer).trim() : null) : customer.referrer;
    const nextAccountStatus = hasAccountStatus ? (req.body.account_status ? String(req.body.account_status).trim() : null) : customer.account_status;
    const nextName = `${nextFirstName} ${nextLastName}`.trim();

    const phoneDuplicate = findCustomerByPhone(nextPhone, id);
    if (phoneDuplicate) {
      return res.status(400).json({ message: 'Customer with this phone already exists', id: phoneDuplicate.id });
    }

    db.prepare('UPDATE customers SET name = ?, first_name = ?, last_name = ?, phone = ?, referrer = ?, account_status = ? WHERE id = ?').run(
      nextName,
      nextFirstName,
      nextLastName,
      nextPhone,
      nextReferrer,
      nextAccountStatus,
      id
    );

    const updated = mapCustomerRow(db.prepare('SELECT * FROM customers WHERE id = ?').get(id));
    res.json(updated);
  } catch (err) {
    console.error('Update customer profile error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

// DELETE /api/customers/:id
function deleteCustomer(req, res) {
  const { id } = req.params;

  try {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer || customer.deleted_at) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const linkedList = db.prepare(`
      SELECT id FROM delivery_lists
      WHERE customer_id = ? AND archived_at IS NULL
      LIMIT 1
    `).get(id);
    if (linkedList) {
      return res.status(409).json({
        message: 'این مشتری دارای لیست ثبت‌شده است و برای حفظ سابقه قابل حذف نیست'
      });
    }

    const linkedInvoice = db.prepare("SELECT id FROM invoices WHERE customer_id = ? AND deleted_at IS NULL LIMIT 1").get(id);
    const linkedPayment = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'customer_payments'").get()
      ? db.prepare('SELECT id FROM customer_payments WHERE customer_id = ? AND voided_at IS NULL LIMIT 1').get(id) : null;
    if (linkedInvoice || linkedPayment) {
      return res.status(409).json({ message: 'مشتری دارای فاکتور یا پرداخت است و قابل حذف نیست' });
    }
    db.transaction(() => {
      db.prepare('UPDATE customers SET deleted_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL').run(id);
      db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, before_json, after_json)
        VALUES (?, 'CUSTOMER', ?, 'DELETE_CUSTOMER', ?, ?)`)
        .run(req.user.id, String(id), JSON.stringify({ name: customer.name }), JSON.stringify({ deleted: true }));
    })();
    res.json({ message: 'مشتری حذف شد و از تاریخچه قابل بازیابی است' });
  } catch (err) {
    console.error('Delete customer error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}

module.exports = {
  getAllCustomers,
  getCustomersOverview,
  getCustomerWorkflow,
  createCustomer,
  updateCustomer,
  updateCustomerProfile,
  updateCustomerNotes,
  deleteCustomer
};
