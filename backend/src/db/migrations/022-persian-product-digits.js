const { toPersianDigits } = require('../../utils/persianDigits');

module.exports = {
  id: '022-persian-product-digits',
  up(db) {
    const fields = [
      ['products', 'name'],
      ['delivery_list_items', 'product_name_snapshot'],
      ['invoice_lines', 'description', "line_type = 'RENTAL'"],
      ['product_price_version_items', 'product_name_snapshot'],
      ['damaged_assets', 'product_name_snapshot']
    ];
    for (const [table, column, filter] of fields) {
      const rows = db.prepare(`SELECT id, ${column} AS value FROM ${table}${filter ? ` WHERE ${filter}` : ''}`).all();
      const update = db.prepare(`UPDATE ${table} SET ${column} = ? WHERE id = ?`);
      for (const row of rows) {
        const name = toPersianDigits(row.value);
        if (name !== row.value) update.run(name, row.id);
      }
    }
  }
};
