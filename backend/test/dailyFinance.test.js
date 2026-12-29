const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Database = require('better-sqlite3');
const { periodKeys } = require('../src/services/internalUserPerformanceService');

test('daily finance separates invoice creation from confirmed issuance and avoids double-counting allocated payments', async () => {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, display_name TEXT);
    CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE delivery_lists (id INTEGER PRIMARY KEY, customer_id INTEGER, customer_name_snapshot TEXT, list_number TEXT);
    CREATE TABLE invoices (id INTEGER PRIMARY KEY, delivery_list_id INTEGER, invoice_number TEXT,
      final_amount_toman INTEGER, issued_at TEXT, eitaa_issued_at TEXT,
      settlement_status TEXT, status TEXT, deleted_at TEXT, issued_by_user_id INTEGER);
    CREATE TABLE bank_accounts (id INTEGER PRIMARY KEY, label TEXT);
    CREATE TABLE payments (id INTEGER PRIMARY KEY, delivery_list_id INTEGER, amount_toman INTEGER,
      paid_at TEXT, received_by_user_id INTEGER, bank_account_id INTEGER, payment_method TEXT, voided_at TEXT);
    CREATE TABLE customer_payments (id INTEGER PRIMARY KEY, customer_id INTEGER, amount_toman INTEGER,
      paid_at TEXT, received_by_user_id INTEGER, bank_account_id INTEGER, payment_method TEXT, voided_at TEXT);
    CREATE TABLE customer_payment_allocations (id INTEGER PRIMARY KEY, customer_payment_id INTEGER, payment_id INTEGER);
    CREATE TABLE settlement_events (id INTEGER PRIMARY KEY, delivery_list_id INTEGER, settled_at TEXT,
      invoice_count INTEGER, total_paid_toman INTEGER);
    INSERT INTO users VALUES (1, 'admin', 'Admin');
    INSERT INTO customers VALUES (1, 'Customer');
    INSERT INTO delivery_lists VALUES (1, 1, 'Customer', 'L-1');
    INSERT INTO bank_accounts VALUES (1, 'Owner account');
    INSERT INTO invoices VALUES (1, 1, 'INV-1', 100, '2026-12-28T10:00:00Z',
      '2026-12-29T10:00:00Z', 'PAID', 'ISSUED', NULL, 1);
    INSERT INTO payments VALUES (1, 1, 30, '2026-12-29T11:00:00Z', 1, 1, 'CARD_TRANSFER', NULL);
    INSERT INTO payments VALUES (2, 1, 50, '2026-12-29T11:30:00Z', 1, 1, 'CARD_TRANSFER', NULL);
    INSERT INTO customer_payments VALUES (1, 1, 50, '2026-12-29T11:30:00Z', 1, 1, 'CARD_TRANSFER', NULL);
    INSERT INTO customer_payment_allocations VALUES (1, 1, 2);
    INSERT INTO settlement_events VALUES (1, 1, '2026-12-29T12:00:00Z', 1, 100);
  `);
  const databasePath = require.resolve('../src/db/database');
  const authPath = require.resolve('../src/middleware/authMiddleware');
  const routePath = require.resolve('../src/routes/reportRoutes');
  const old = [databasePath, authPath, routePath].map((path) => require.cache[path]);
  require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: db };
  require.cache[authPath] = { id: authPath, filename: authPath, loaded: true,
    exports: (req, _res, next) => { req.user = { id: 1, role: 'MANAGER' }; next(); } };
  delete require.cache[routePath];
  const app = express();
  app.use('/api/reports', require(routePath));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  try {
    const day = periodKeys('2026-12-29T10:00:00Z').day;
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/reports/daily-finance?day=${day}`);
    assert.equal(response.status, 200);
    const report = await response.json();
    assert.equal(report.created_invoice_count, 0);
    assert.equal(report.invoice_count, 1);
    assert.equal(report.settled_issued_invoice_count, 1);
    assert.equal(report.settled_today_invoice_count, 1);
    assert.equal(report.payment_count, 2);
    assert.equal(report.received_toman, 80);
    assert.equal(report.payments.find((payment) => payment.list_number === 'L-1').bank_account_name, 'Owner account');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    [databasePath, authPath, routePath].forEach((path, index) => {
      if (old[index]) require.cache[path] = old[index];
      else delete require.cache[path];
    });
    db.close();
  }
});
