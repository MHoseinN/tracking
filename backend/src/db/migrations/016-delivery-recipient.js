module.exports = {
  id: '016-delivery-recipient',
  up(db) {
    db.exec('ALTER TABLE delivery_lists ADD COLUMN recipient_name TEXT');
  }
};
