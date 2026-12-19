module.exports = {
  id: '014-eitaa-invoice-dispatches',
  up(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS eitaa_invoice_dispatches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
        format TEXT NOT NULL CHECK (format IN ('TEXT', 'IMAGE')),
        status TEXT NOT NULL CHECK (status IN ('SENDING', 'AWAITING_CONFIRMATION', 'UNCERTAIN', 'FAILED', 'CONFIRMED', 'NOT_DELIVERED')),
        provider_message_id TEXT,
        created_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        confirmed_at TEXT,
        confirmed_by_user_id INTEGER REFERENCES users(id) ON DELETE RESTRICT
      );
      CREATE INDEX IF NOT EXISTS ix_eitaa_invoice_dispatches_invoice
        ON eitaa_invoice_dispatches(invoice_id, id DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS ux_eitaa_invoice_dispatches_pending
        ON eitaa_invoice_dispatches(invoice_id)
        WHERE status IN ('SENDING', 'AWAITING_CONFIRMATION', 'UNCERTAIN');
    `);
  }
};
