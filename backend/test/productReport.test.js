const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Database = require('better-sqlite3');

test('product report counts returned units times charged days and exact rental value', async () => {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE delivery_lists (id INTEGER PRIMARY KEY, list_number TEXT, status TEXT, archived_at TEXT, delivered_at TEXT);
    CREATE TABLE delivery_list_items (id INTEGER PRIMARY KEY, delivery_list_id INTEGER, product_id INTEGER,
      product_name_snapshot TEXT, daily_price_toman INTEGER, delivered_quantity INTEGER, delivered_at TEXT, deleted_at TEXT);
    CREATE TABLE return_events (id INTEGER PRIMARY KEY, deleted_at TEXT);
    CREATE TABLE return_event_items (id INTEGER PRIMARY KEY, return_event_id INTEGER, delivery_list_item_id INTEGER,
      healthy_quantity INTEGER, damaged_quantity INTEGER, final_charged_days INTEGER, deleted_at TEXT);
    CREATE TABLE invoices (id INTEGER PRIMARY KEY, status TEXT, deleted_at TEXT);
    CREATE TABLE invoice_lines (id INTEGER PRIMARY KEY, invoice_id INTEGER, delivery_list_item_id INTEGER,
      line_type TEXT, deleted_at TEXT, quantity INTEGER, charged_days INTEGER, line_total_toman INTEGER);
    INSERT INTO delivery_lists VALUES (1, '051000', 'COMPLETED', NULL, '2026-08-01T10:00:00+03:30');
    INSERT INTO delivery_list_items VALUES (1, 1, 7, 'پایه نور', 50000, 2, NULL, NULL);
    INSERT INTO return_events VALUES (1, NULL);
    INSERT INTO return_event_items VALUES (1, 1, 1, 2, 0, 4, NULL);
    INSERT INTO invoices VALUES (1, 'ISSUED', NULL);
    INSERT INTO invoice_lines VALUES (1, 1, 1, 'RENTAL', NULL, 2, 4, 400000);
  `);
  const databasePath = require.resolve('../src/db/database');
  const authPath = require.resolve('../src/middleware/authMiddleware');
  const routePath = require.resolve('../src/routes/reportRoutes');
  const previous = [databasePath, authPath, routePath].map((path) => require.cache[path]);
  require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: db };
  require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: (_req, _res, next) => next() };
  delete require.cache[routePath];
  const app = express();
  app.use('/reports', require(routePath));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/reports/products?from=1405/01/01&to=1405/12/29`);
    assert.equal(response.status, 200);
    const { rows } = await response.json();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].delivered_quantity, 2);
    assert.equal(rows[0].afish_count, 8);
    assert.equal(rows[0].revenue_toman, 400000);
    assert.equal(rows[0].invoiced_revenue_toman, 400000);
    assert.equal(rows[0].lists[0].returned_quantity, 2);
    db.exec(`
      INSERT INTO delivery_list_items VALUES (2, 1, 7, 'پایه نور', 50000, 1, '2026-08-03T10:00:00+03:30', NULL);
      INSERT INTO return_event_items VALUES (2, 1, 2, 1, 0, 2, NULL);
    `);
    const repeatResponse = await fetch(`http://127.0.0.1:${server.address().port}/reports/products?from=1405/01/01&to=1405/12/29`);
    const repeated = (await repeatResponse.json()).rows[0];
    assert.equal(repeated.afish_count, 10);
    assert.equal(repeated.revenue_toman, 500000);
    assert.equal(repeated.lists.length, 1);
    assert.equal(repeated.lists[0].delivered_quantity, 3);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    [databasePath, authPath, routePath].forEach((path, index) => {
      if (previous[index]) require.cache[path] = previous[index];
      else delete require.cache[path];
    });
    db.close();
  }
});
