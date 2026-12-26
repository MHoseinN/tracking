module.exports = {
  id: '020-separate-eitaa-issuance',
  up(db) {
    if (!db.prepare("SELECT 1 FROM pragma_table_info('invoices') WHERE name = 'eitaa_issued_at'").get()) {
      db.exec('ALTER TABLE invoices ADD COLUMN eitaa_issued_at TEXT');
    }
    // Both paths used by the former UI wrote a customer-send log. Recognize only
    // those logs and confirmed API dispatches; ordinary customer sends stay intact.
    db.exec(`UPDATE invoices SET eitaa_issued_at = COALESCE(
      (SELECT MAX(confirmed_at) FROM eitaa_invoice_dispatches
        WHERE invoice_id = invoices.id AND status = 'CONFIRMED'),
      (SELECT MAX(sent_at) FROM invoice_send_logs
        WHERE invoice_id = invoices.id AND status = 'SENT'
          AND notes = 'ارسال دستی در گروه ایتا تأیید شد'),
      CASE WHEN invoices.send_status = 'SENT' THEN COALESCE(
        (SELECT MAX(sent_at) FROM invoice_send_logs
          WHERE invoice_id = invoices.id AND status = 'SENT'),
        invoices.issued_at, invoices.created_at) END)
      WHERE delivery_list_id IS NOT NULL AND deleted_at IS NULL`);
    db.exec(`UPDATE invoices SET send_status = 'NOT_SENT'
      WHERE eitaa_issued_at IS NOT NULL AND send_status = 'SENT'
        AND NOT EXISTS (SELECT 1 FROM invoice_send_logs
          WHERE invoice_id = invoices.id AND status = 'SENT'
            AND (notes IS NULL OR (notes <> 'ارسال دستی در گروه ایتا تأیید شد'
              AND notes NOT LIKE 'تأیید دستی ارسال ایتا؛ شناسه تلاش %')))`);
    const { recalculateInvoiceSendStatus } = require('../../services/deliveryInvoiceService');
    db.prepare('SELECT id FROM delivery_lists').all().forEach(({ id }) => {
      recalculateInvoiceSendStatus(db, id);
    });
  }
};
