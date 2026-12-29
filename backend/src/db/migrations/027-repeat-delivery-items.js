module.exports = {
  id: '027-repeat-delivery-items',
  up(db) {
    db.exec(`
      DROP INDEX IF EXISTS ux_delivery_list_items_active_product;
      CREATE INDEX IF NOT EXISTS ix_delivery_list_items_active_product
        ON delivery_list_items(delivery_list_id, product_id)
        WHERE deleted_at IS NULL;
    `);
  }
};
