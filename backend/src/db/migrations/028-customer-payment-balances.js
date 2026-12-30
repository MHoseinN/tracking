module.exports = {
  id: '028-customer-payment-balances',
  up(db) {
    db.exec(`
      ALTER TABLE customer_payments ADD COLUMN balance_after_toman INTEGER;
      ALTER TABLE customer_payments ADD COLUMN credit_after_toman INTEGER;
    `);
  }
};
