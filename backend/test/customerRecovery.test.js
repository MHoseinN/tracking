const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Database = require('better-sqlite3');

test('customer deletion preserves the record, can be restored, and rejects linked invoices', async () => {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT, deleted_at TEXT);
    CREATE TABLE delivery_lists (id INTEGER PRIMARY KEY, customer_id INTEGER, archived_at TEXT);
    CREATE TABLE invoices (id INTEGER PRIMARY KEY, customer_id INTEGER, deleted_at TEXT);
    CREATE TABLE customer_payments (id INTEGER PRIMARY KEY, customer_id INTEGER, voided_at TEXT);
    CREATE TABLE audit_logs (id INTEGER PRIMARY KEY, actor_user_id INTEGER, entity_type TEXT,
      entity_id TEXT, action TEXT, before_json TEXT, after_json TEXT);
    INSERT INTO customers (id, name) VALUES (1, 'Recoverable'), (2, 'Linked'), (3, 'Archived');
    INSERT INTO invoices (id, customer_id) VALUES (1, 2);
    INSERT INTO delivery_lists (id, customer_id, archived_at) VALUES (3, 3, '2026-01-01');
    INSERT INTO invoices (id, customer_id, deleted_at) VALUES (3, 3, '2026-01-01');
  `);
  const databasePath = require.resolve('../src/db/database');
  const authPath = require.resolve('../src/middleware/authMiddleware');
  const controllerPath = require.resolve('../src/controllers/customerController');
  const routePath = require.resolve('../src/routes/customerRoutes');
  const previous = [databasePath, authPath, controllerPath, routePath].map((path) => require.cache[path]);
  require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: db };
  require.cache[authPath] = { id: authPath, filename: authPath, loaded: true,
    exports: (req, _res, next) => { req.user = { id: 1, role: 'MANAGER' }; next(); } };
  delete require.cache[controllerPath];
  delete require.cache[routePath];
  const app = express();
  app.use(express.json());
  app.use('/api/customers', require(routePath));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const base = `http://127.0.0.1:${server.address().port}/api/customers`;
  try {
    const deleted = await fetch(`${base}/1`, { method: 'DELETE' });
    assert.equal(deleted.status, 200);
    assert.ok(db.prepare('SELECT deleted_at FROM customers WHERE id = 1').get().deleted_at);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'DELETE_CUSTOMER'").get().count, 1);
    const restored = await fetch(`${base}/1/restore`, { method: 'POST' });
    assert.equal(restored.status, 200);
    assert.equal(db.prepare('SELECT deleted_at FROM customers WHERE id = 1').get().deleted_at, null);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'RESTORE_CUSTOMER'").get().count, 1);
    const linked = await fetch(`${base}/2`, { method: 'DELETE' });
    assert.equal(linked.status, 409);
    assert.equal(db.prepare('SELECT deleted_at FROM customers WHERE id = 2').get().deleted_at, null);
    const archived = await fetch(`${base}/3`, { method: 'DELETE' });
    assert.equal(archived.status, 200);
    assert.ok(db.prepare('SELECT deleted_at FROM customers WHERE id = 3').get().deleted_at);
    const restoredArchived = await fetch(`${base}/3/restore`, { method: 'POST' });
    assert.equal(restoredArchived.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    [databasePath, authPath, controllerPath, routePath].forEach((path, index) => {
      if (previous[index]) require.cache[path] = previous[index];
      else delete require.cache[path];
    });
    db.close();
  }
});
