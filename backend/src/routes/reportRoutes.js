const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { getOverview } = require('../controllers/reportController');
const db = require('../db/database');
const { periodKeys, normalizeJalaliDate } = require('../services/internalUserPerformanceService');

const router = express.Router();
router.use(authMiddleware);
router.get('/overview', getOverview);
router.get('/products', (req, res) => {
  const from = normalizeJalaliDate(req.query.from);
  const to = normalizeJalaliDate(req.query.to);
  if (!from || !to || from > to) return res.status(400).json({ message: 'بازه تاریخ نامعتبر است' });
  const deliveries = db.prepare(`
    SELECT dli.id, dli.product_id, dli.product_name_snapshot AS name, dli.daily_price_toman,
           dli.delivered_quantity AS quantity, COALESCE(dli.delivered_at, dl.delivered_at) AS delivered_at,
           dl.id AS list_id, dl.list_number
    FROM delivery_list_items dli JOIN delivery_lists dl ON dl.id = dli.delivery_list_id
    WHERE dli.deleted_at IS NULL AND dl.status <> 'DRAFT' AND dl.archived_at IS NULL
  `).all();
  const amounts = db.prepare(`
    SELECT il.delivery_list_item_id AS item_id, il.quantity, il.charged_days, il.line_total_toman
    FROM invoice_lines il JOIN invoices i ON i.id = il.invoice_id
    WHERE il.deleted_at IS NULL AND il.line_type = 'RENTAL'
      AND i.status = 'ISSUED' AND i.deleted_at IS NULL
  `).all();
  const completedUsage = db.prepare(`
    SELECT rei.delivery_list_item_id AS item_id,
           SUM((rei.healthy_quantity + rei.damaged_quantity) * rei.final_charged_days) AS afish_count,
           SUM(rei.healthy_quantity + rei.damaged_quantity) AS returned_quantity
    FROM return_event_items rei JOIN return_events re ON re.id = rei.return_event_id
    WHERE rei.deleted_at IS NULL AND re.deleted_at IS NULL
    GROUP BY rei.delivery_list_item_id
  `).all();
  const usageByItem = new Map(completedUsage.map((usage) => [usage.item_id, usage]));
  const billingByItem = new Map();
  for (const amount of amounts) {
    const billed = billingByItem.get(amount.item_id) || { afish_count: 0, revenue_toman: 0, billed_quantity: 0 };
    billed.afish_count += Number(amount.quantity || 0) * Number(amount.charged_days || 0);
    billed.billed_quantity += Number(amount.quantity || 0);
    billed.revenue_toman += Number(amount.line_total_toman || 0);
    billingByItem.set(amount.item_id, billed);
  }
  const products = new Map();
  for (const item of deliveries) {
    const day = periodKeys(item.delivered_at)?.day;
    if (!day || day < from || day > to) continue;
    const key = item.product_id || `item:${item.id}`;
    const row = products.get(key) || { product_id: item.product_id, name: item.name, delivered_quantity: 0,
      afish_count: 0, returned_quantity: 0, billed_quantity: 0, revenue_toman: 0,
      invoiced_revenue_toman: 0, lists: [] };
    const billed = billingByItem.get(item.id) || { afish_count: 0, billed_quantity: 0, revenue_toman: 0 };
    const usage = usageByItem.get(item.id) || { afish_count: 0, returned_quantity: 0 };
    const afish = Number(usage.afish_count) || 0;
    const revenue = afish * (Number(item.daily_price_toman) || 0);
    row.delivered_quantity += Number(item.quantity) || 0;
    row.afish_count += afish;
    row.returned_quantity += Number(usage.returned_quantity) || 0;
    row.billed_quantity += billed.billed_quantity;
    row.revenue_toman += revenue;
    row.invoiced_revenue_toman += billed.revenue_toman;
    let listSummary = row.lists.find((entry) => entry.list_id === item.list_id);
    if (!listSummary) {
      listSummary = { list_id: item.list_id, list_number: item.list_number, delivered_at: item.delivered_at,
        delivered_quantity: 0, returned_quantity: 0, afish_count: 0, revenue_toman: 0, invoiced_revenue_toman: 0 };
      row.lists.push(listSummary);
    }
    listSummary.delivered_quantity += Number(item.quantity) || 0;
    listSummary.returned_quantity += Number(usage.returned_quantity) || 0;
    listSummary.afish_count += afish;
    listSummary.revenue_toman += revenue;
    listSummary.invoiced_revenue_toman += billed.revenue_toman;
    products.set(key, row);
  }
  return res.json({ rows: [...products.values()].sort((a, b) => b.afish_count - a.afish_count || b.revenue_toman - a.revenue_toman) });
});
router.get('/daily-finance', (req, res) => {
  const day = normalizeJalaliDate(req.query.day);
  if (!day) return res.status(400).json({ message: 'تاریخ نامعتبر است' });
  const allInvoices = db.prepare(`SELECT i.id, i.invoice_number, i.final_amount_toman, i.issued_at,
    i.eitaa_issued_at,
    i.settlement_status,
    COALESCE(c.name, dl.customer_name_snapshot) AS customer_name,
    COALESCE(u.display_name, u.username) AS issued_by_name
    FROM invoices i JOIN delivery_lists dl ON dl.id = i.delivery_list_id
    LEFT JOIN customers c ON c.id = dl.customer_id
    LEFT JOIN users u ON u.id = i.issued_by_user_id
    WHERE i.status = 'ISSUED' AND i.deleted_at IS NULL`).all();
  const createdInvoices = allInvoices.filter((row) => periodKeys(row.issued_at)?.day === day);
  const invoices = allInvoices.filter((row) => periodKeys(row.eitaa_issued_at)?.day === day);
  const listPayments = db.prepare(`SELECT p.id, p.amount_toman, p.paid_at,
    COALESCE(c.name, dl.customer_name_snapshot) AS customer_name,
    COALESCE(u.display_name, u.username) AS received_by_name,
    ba.label AS bank_account_name, p.payment_method,
    dl.list_number
    FROM payments p JOIN delivery_lists dl ON dl.id = p.delivery_list_id
    LEFT JOIN customers c ON c.id = dl.customer_id
    LEFT JOIN users u ON u.id = p.received_by_user_id
    LEFT JOIN bank_accounts ba ON ba.id = p.bank_account_id
    WHERE p.voided_at IS NULL AND NOT EXISTS
      (SELECT 1 FROM customer_payment_allocations a WHERE a.payment_id = p.id)`).all();
  const accountPayments = db.prepare(`SELECT cp.id, cp.amount_toman, cp.paid_at,
    c.name AS customer_name, COALESCE(u.display_name, u.username) AS received_by_name,
    ba.label AS bank_account_name, cp.payment_method,
    NULL AS list_number
    FROM customer_payments cp JOIN customers c ON c.id = cp.customer_id
    LEFT JOIN users u ON u.id = cp.received_by_user_id
    LEFT JOIN bank_accounts ba ON ba.id = cp.bank_account_id
    WHERE cp.voided_at IS NULL`).all();
  const payments = [...listPayments, ...accountPayments]
    .filter((row) => periodKeys(row.paid_at)?.day === day)
    .sort((a, b) => String(b.paid_at).localeCompare(String(a.paid_at)));
  const settlements = db.prepare(`SELECT se.id, se.settled_at, se.invoice_count,
    se.total_paid_toman, dl.list_number,
    COALESCE(c.name, dl.customer_name_snapshot) AS customer_name
    FROM settlement_events se JOIN delivery_lists dl ON dl.id = se.delivery_list_id
    LEFT JOIN customers c ON c.id = dl.customer_id
    ORDER BY se.settled_at DESC, se.id DESC`).all()
    .filter((row) => periodKeys(row.settled_at)?.day === day);
  return res.json({ day, created_invoice_count: createdInvoices.length, invoice_count: invoices.length,
    settled_issued_invoice_count: invoices.filter((invoice) => invoice.settlement_status === 'PAID').length,
    settled_today_invoice_count: settlements.reduce((sum, row) => sum + Number(row.invoice_count), 0),
    settlement_count: settlements.length,
    invoiced_toman: invoices.reduce((sum, row) => sum + Number(row.final_amount_toman), 0),
    payment_count: payments.length,
    received_toman: payments.reduce((sum, row) => sum + Number(row.amount_toman), 0),
    invoices, payments, settlements });
});

module.exports = router;
