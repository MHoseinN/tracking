module.exports = {
  id: '024-customer-invoice-allocations',
  up(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS customer_invoice_allocations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_payment_id INTEGER NOT NULL REFERENCES customer_payments(id),
        invoice_id INTEGER NOT NULL REFERENCES invoices(id),
        amount_toman INTEGER NOT NULL CHECK(amount_toman > 0),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS ix_customer_invoice_allocations_payment
        ON customer_invoice_allocations(customer_payment_id);
      CREATE INDEX IF NOT EXISTS ix_customer_invoice_allocations_invoice
        ON customer_invoice_allocations(invoice_id);
    `);
  }
};
