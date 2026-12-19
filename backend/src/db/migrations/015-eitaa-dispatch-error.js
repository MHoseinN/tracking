module.exports = {
  id: '015-eitaa-dispatch-error',
  up(db) {
    db.exec('ALTER TABLE eitaa_invoice_dispatches ADD COLUMN error_message TEXT');
  }
};
