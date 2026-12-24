module.exports = {
  id: '019-recalculate-invoice-issue-status',
  up(db) {
    if (!db.prepare("SELECT 1 FROM pragma_table_info('invoices') WHERE name = 'eitaa_issued_at'").get()) {
      db.exec('ALTER TABLE invoices ADD COLUMN eitaa_issued_at TEXT');
    }
    const { recalculateInvoiceSendStatus } = require('../../services/deliveryInvoiceService');
    db.prepare('SELECT id FROM delivery_lists').all().forEach(({ id }) => {
      recalculateInvoiceSendStatus(db, id);
    });
  }
};
