module.exports = {
  id: '026-item-delivered-at',
  up(db) {
    db.exec(`ALTER TABLE delivery_list_items ADD COLUMN delivered_at TEXT`);
    db.exec(`CREATE INDEX IF NOT EXISTS ix_delivery_list_items_delivered_at
      ON delivery_list_items(delivered_at, product_id) WHERE deleted_at IS NULL`);
  }
};
