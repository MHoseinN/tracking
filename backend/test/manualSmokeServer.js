// Disposable local server for checking real browser flows without opening the user's database.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tracking-ui-smoke-'));
const paths = require('../src/db/paths');
paths.getDataDir = () => dataDir;
paths.getDatabasePath = () => path.join(dataDir, 'tracking.db');
paths.getBackupDir = () => path.join(dataDir, 'backups');
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.PORT ||= '3000';
process.env.NODE_ENV = 'development';

// The legacy conversion migration needs an existing owner before it runs.
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const bootstrap = new Database(path.join(dataDir, 'tracking.db'));
bootstrap.exec(`CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
)`);
bootstrap.prepare('INSERT INTO users (username, password) VALUES (?, ?)').run(
  'smoke_manager', bcrypt.hashSync('smoke-pass-123', 10)
);
bootstrap.close();

require('../src/server');
const db = require('../src/db/database');
db.prepare(`UPDATE users SET display_name = ?, first_name = ?, last_name = ? WHERE username = ?`)
  .run('مدیر آزمایشی', 'مدیر', 'آزمایشی', 'smoke_manager');
db.prepare(`INSERT INTO customers (name, first_name, last_name, phone)
  VALUES (?, ?, ?, ?)`).run('مشتری آزمایشی', 'مشتری', 'آزمایشی', '00000000000');
db.prepare('INSERT INTO products (name, daily_price_toman) VALUES (?, ?)')
  .run('دوربین آزمایشی', 100000);
const lists = require('../src/services/deliveryListDraftService').createDeliveryListDraftService(db);
const draft = lists.createDraft(1);
const saved = lists.saveDraft(draft.id, {
  version: draft.version, customer_id: 1,
  delivered_at: '2026-12-27T12:00:00+03:30',
  expected_return_at: '2026-12-28T12:00:00+03:30',
  items: [{ product_id: 1, daily_price_toman: 100000, delivered_quantity: 1 }]
}, 1);
const delivered = lists.finalizeDraft(draft.id, saved.version, 1);
lists.recordReturn(draft.id, {
  returned_at: '2026-12-28T12:00:00+03:30',
  items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }]
}, 1);
console.log(`Smoke server uses disposable database: ${dataDir}`);
console.log(`Smoke list ID: ${draft.id}`);

function close() {
  try { db.close(); } catch { /* already closed */ }
  fs.rmSync(dataDir, { recursive: true, force: true });
  process.exit();
}
process.on('SIGINT', close);
process.on('SIGTERM', close);
