module.exports = {
  id: '021-invoice-send-channels',
  up(db) {
    db.exec(`
      CREATE TABLE invoice_send_logs_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_id INTEGER NOT NULL,
        channel TEXT NOT NULL DEFAULT 'MANUAL'
          CHECK (channel IN ('EITA', 'BALE', 'WHATSAPP', 'TELEGRAM', 'PRINT', 'MANUAL', 'OTHER')),
        recipient TEXT,
        status TEXT NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'FAILED')),
        sent_at TEXT NOT NULL,
        sent_by_user_id INTEGER NOT NULL,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE RESTRICT,
        FOREIGN KEY (sent_by_user_id) REFERENCES users(id) ON DELETE RESTRICT
      );
      INSERT INTO invoice_send_logs_new
        (id, invoice_id, channel, recipient, status, sent_at, sent_by_user_id, notes, created_at)
      SELECT id, invoice_id, channel, recipient, status, sent_at, sent_by_user_id, notes, created_at
      FROM invoice_send_logs;
      DROP TABLE invoice_send_logs;
      ALTER TABLE invoice_send_logs_new RENAME TO invoice_send_logs;
      CREATE INDEX ix_invoice_send_logs_invoice
        ON invoice_send_logs(invoice_id, sent_at DESC, id DESC);
    `);
  }
};
