const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const migration = require('../src/db/migrations/021-invoice-send-channels');

test('preserves old send history and accepts every new customer channel', () => {
  const db = new Database(':memory:');
  try {
    db.pragma('foreign_keys = ON');
    db.exec(`
      CREATE TABLE invoices (id INTEGER PRIMARY KEY);
      CREATE TABLE users (id INTEGER PRIMARY KEY);
      INSERT INTO invoices (id) VALUES (1);
      INSERT INTO users (id) VALUES (1);
      CREATE TABLE invoice_send_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
        channel TEXT NOT NULL DEFAULT 'MANUAL'
          CHECK (channel IN ('EITA', 'PRINT', 'MANUAL', 'OTHER')),
        recipient TEXT,
        status TEXT NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'FAILED')),
        sent_at TEXT NOT NULL,
        sent_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX ix_invoice_send_logs_invoice
        ON invoice_send_logs(invoice_id, sent_at DESC, id DESC);
      INSERT INTO invoice_send_logs (invoice_id, channel, recipient, sent_at, sent_by_user_id)
      VALUES (1, 'EITA', 'old recipient', '2026-01-01T00:00:00Z', 1);
    `);

    migration.up(db);

    const old = db.prepare('SELECT channel, recipient FROM invoice_send_logs WHERE id = 1').get();
    assert.deepEqual(old, { channel: 'EITA', recipient: 'old recipient' });
    for (const channel of ['BALE', 'WHATSAPP', 'TELEGRAM', 'PRINT', 'OTHER']) {
      db.prepare(`INSERT INTO invoice_send_logs (invoice_id, channel, sent_at, sent_by_user_id)
        VALUES (1, ?, '2026-01-02T00:00:00Z', 1)`).run(channel);
    }
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM invoice_send_logs').get().count, 6);
  } finally {
    db.close();
  }
});
