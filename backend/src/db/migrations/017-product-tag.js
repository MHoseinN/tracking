module.exports = {
  id: '017-product-tag',
  up(db) {
    db.exec('ALTER TABLE products ADD COLUMN tag TEXT');
  }
};
