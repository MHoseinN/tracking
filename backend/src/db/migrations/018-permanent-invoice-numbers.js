module.exports = {
  id: '018-permanent-invoice-numbers',
  up(db) {
    const duplicate = db.prepare(`
      SELECT invoice_number
      FROM invoices
      WHERE invoice_number IS NOT NULL
      GROUP BY invoice_number
      HAVING COUNT(*) > 1
      LIMIT 1
    `).get();
    if (duplicate) {
      throw new Error(`شماره فاکتور ${duplicate.invoice_number} تکراری است؛ پیش از فعال‌سازی یکتایی دائمی باید اصلاح شود.`);
    }
    db.exec(`
      DROP INDEX IF EXISTS ux_invoices_number;
      CREATE UNIQUE INDEX ux_invoices_number
        ON invoices(invoice_number)
        WHERE invoice_number IS NOT NULL;
    `);
  }
};
