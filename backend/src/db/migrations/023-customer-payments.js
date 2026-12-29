module.exports = {
  id: '023-customer-payments',
  up(db) {
    db.exec('ALTER TABLE payments ADD COLUMN bank_account_id INTEGER REFERENCES bank_accounts(id)');
    db.exec(`
      CREATE TABLE IF NOT EXISTS bank_accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        label TEXT NOT NULL UNIQUE,
        details TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS customer_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL REFERENCES customers(id),
        bank_account_id INTEGER REFERENCES bank_accounts(id),
        amount_toman INTEGER NOT NULL CHECK(amount_toman > 0),
        payment_method TEXT NOT NULL CHECK(payment_method IN ('CASH','POS','CARD_TRANSFER','OTHER')),
        reference_number TEXT,
        paid_at TEXT NOT NULL,
        received_by_user_id INTEGER NOT NULL REFERENCES users(id),
        notes TEXT,
        voided_at TEXT,
        voided_by_user_id INTEGER REFERENCES users(id)
      );
      CREATE INDEX IF NOT EXISTS ix_customer_payments_customer ON customer_payments(customer_id, paid_at, id);
      CREATE TABLE IF NOT EXISTS customer_payment_allocations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_payment_id INTEGER NOT NULL REFERENCES customer_payments(id),
        delivery_list_id INTEGER NOT NULL REFERENCES delivery_lists(id),
        amount_toman INTEGER NOT NULL CHECK(amount_toman > 0),
        payment_id INTEGER UNIQUE REFERENCES payments(id),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS ix_customer_payment_allocations_customer_payment
        ON customer_payment_allocations(customer_payment_id);
    `);
  }
};
