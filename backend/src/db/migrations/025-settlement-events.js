module.exports = {
  id: '025-settlement-events',
  up(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS settlement_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        delivery_list_id INTEGER NOT NULL REFERENCES delivery_lists(id),
        settled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        invoice_count INTEGER NOT NULL CHECK(invoice_count > 0),
        invoice_ids_json TEXT NOT NULL,
        total_paid_toman INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS ix_settlement_events_settled_at ON settlement_events(settled_at);
      CREATE INDEX IF NOT EXISTS ix_settlement_events_list ON settlement_events(delivery_list_id);
    `);
  }
};
