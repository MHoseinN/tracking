const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const {
  ProductCatalogError,
  createProductCatalogService
} = require('../src/services/productCatalogService');
const {
  formatMixedDirectionText,
  formatMoney,
  renderPriceVersionPdf
} = require('../src/services/productPriceVersionPdfService');

function createDatabase() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      username TEXT,
      display_name TEXT
    );
    INSERT INTO users (id, username, display_name) VALUES (1, 'manager', 'مدیر');

    CREATE TABLE product_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      parent_id INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TEXT,
      FOREIGN KEY (parent_id) REFERENCES product_categories(id)
    );

    CREATE TABLE products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      tag TEXT,
      category_id INTEGER,
      daily_price_toman INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TEXT,
      FOREIGN KEY (category_id) REFERENCES product_categories(id)
    );

    CREATE TABLE product_price_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version_number INTEGER NOT NULL UNIQUE,
      name TEXT NOT NULL,
      effective_from TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      notes TEXT,
      created_by_user_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (created_by_user_id) REFERENCES users(id)
    );

    CREATE TABLE product_price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      daily_price_toman INTEGER NOT NULL,
      effective_from TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      changed_by_user_id INTEGER,
      price_version_id INTEGER,
      reason TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (product_id) REFERENCES products(id),
      FOREIGN KEY (changed_by_user_id) REFERENCES users(id),
      FOREIGN KEY (price_version_id) REFERENCES product_price_versions(id)
    );

    CREATE TABLE product_price_version_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      price_version_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      product_name_snapshot TEXT NOT NULL,
      category_name_snapshot TEXT,
      previous_price_toman INTEGER NOT NULL,
      new_price_toman INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (price_version_id) REFERENCES product_price_versions(id),
      FOREIGN KEY (product_id) REFERENCES products(id),
      UNIQUE (price_version_id, product_id)
    );
  `);
  return db;
}

test('products have a daily price but no inventory quantity and price changes are tracked', () => {
  const db = createDatabase();
  try {
    const service = createProductCatalogService(db);
    const category = service.createCategory({ name: 'دوربین', parent_id: null });
    const product = service.createProduct({
      name: 'Sony A7 IV',
      category_id: category.id,
      daily_price_toman: 1500000,
      notes: null
    }, 1);

    assert.equal(product.daily_price_toman, 1500000);
    assert.equal(Object.hasOwn(product, 'total_quantity'), false);
    assert.equal(service.getPriceHistory(product.id).length, 1);

    service.updateProduct(product.id, {
      daily_price_toman: 1800000,
      price_change_reason: 'قیمت جدید سال'
    }, 1);
    const history = service.getPriceHistory(product.id);
    assert.equal(history.length, 2);
    assert.equal(history[0].daily_price_toman, 1800000);
    assert.equal(history[0].reason, 'قیمت جدید سال');

    service.updateProduct(product.id, { name: 'Sony Alpha 7 IV' }, 1);
    assert.equal(service.getPriceHistory(product.id).length, 2);
  } finally {
    db.close();
  }
});

test('product tags are saved, edited, and limited to Latin letters and numbers', () => {
  const db = createDatabase();
  try {
    const service = createProductCatalogService(db);
    const product = service.createProduct({ name: 'دوربین آلفا ۷ مارک ۴', tag: 'a7iv', daily_price_toman: 100 }, 1);
    assert.equal(product.tag, 'a7iv');
    assert.equal(service.getCatalog().products[0].tag, 'a7iv');
    assert.equal(service.updateProduct(product.id, { tag: 'A7 IV' }, 1).tag, 'A7 IV');
    assert.throws(() => service.updateProduct(product.id, { tag: 'فارسی' }, 1), ProductCatalogError);
    assert.equal(service.listProducts()[0].tag, 'A7 IV');
  } finally {
    db.close();
  }
});

test('bulk product edits save together and roll back on an invalid row', () => {
  const db = createDatabase();
  try {
    const service = createProductCatalogService(db);
    const first = service.createProduct({ name: 'دوربین', tag: 'a7iv', daily_price_toman: 100 }, 1);
    const second = service.createProduct({ name: 'لنز', tag: 'lens', daily_price_toman: 200 }, 1);
    assert.throws(() => service.updateProducts([
      { id: first.id, name: 'دوربین جدید', tag: 'a7v', daily_price_toman: 150 },
      { id: second.id, name: 'لنز جدید', tag: 'فارسی', daily_price_toman: 250 }
    ], 1), ProductCatalogError);
    assert.equal(service.listProducts().find((item) => item.id === first.id).name, 'دوربین');
    const result = service.updateProducts([
      { id: first.id, name: 'دوربین جدید', tag: 'a7v', daily_price_toman: 150 },
      { id: second.id, name: 'لنز جدید', tag: 'lens', daily_price_toman: 250 }
    ], 1);
    assert.equal(result.products.length, 2);
    assert.equal(service.getPriceHistory(first.id).length, 2);
    assert.equal(service.getPriceHistory(second.id).length, 2);
  } finally {
    db.close();
  }
});

test('price versions snapshot the complete catalog and update changed prices atomically', () => {
  const db = createDatabase();
  try {
    const service = createProductCatalogService(db);
    const category = service.createCategory({ name: 'دوربین', parent_id: null });
    const camera = service.createProduct({
      name: 'Sony A7 IV', category_id: category.id, daily_price_toman: 1500000
    }, 1);
    const lens = service.createProduct({
      name: 'Sony 24-70', category_id: category.id, daily_price_toman: 700000
    }, 1);

    const version = service.createPriceVersion({
      name: 'نسخه ۱ قیمت تجهیزات ۱۴۰۵',
      items: [
        { product_id: camera.id, new_price_toman: 1800000 },
        { product_id: lens.id, new_price_toman: 700000 }
      ]
    }, 1);

    assert.equal(version.version_number, 1);
    assert.equal(version.product_count, 2);
    assert.equal(version.changed_product_count, 1);
    assert.equal(version.items.length, 2);
    assert.equal(version.items.find((item) => item.product_id === camera.id).previous_price_toman, 1500000);
    assert.equal(version.items.find((item) => item.product_id === camera.id).new_price_toman, 1800000);
    assert.equal(service.listProducts().find((item) => item.id === camera.id).daily_price_toman, 1800000);
    assert.equal(service.getPriceHistory(camera.id)[0].price_version_id, version.id);
    assert.equal(service.listPriceVersions()[0].changed_product_count, 1);
  } finally {
    db.close();
  }
});

test('price version PDF contains a valid multi-product document', async () => {
  const buffer = await renderPriceVersionPdf({
    id: 1,
    version_number: 1,
    name: 'نسخه ۱ قیمت تجهیزات ۱۴۰۵',
    effective_from: '2026-08-28T10:00:00.000Z',
    items: Array.from({ length: 30 }, (_, index) => ({
      id: index + 1,
      product_id: index + 1,
      product_name_snapshot: `محصول ${index + 1}`,
      category_name_snapshot: 'دوربین',
      previous_price_toman: 500000,
      new_price_toman: 600000,
      price_changed: true
    }))
  }, 'مجموعه آزمایشی');

  assert.ok(buffer.length > 5000);
  assert.equal(buffer.subarray(0, 4).toString(), '%PDF');
  assert.match(buffer.toString('latin1'), /%%EOF/);
  assert.equal((buffer.toString('latin1').match(/\/Type \/Page\b/g) || []).length, 2);
});

test('price version PDF compensates for PDFKit reversing Persian number runs', () => {
  assert.equal(formatMoney(1234567890), '۰۹۸٬۷۶۵٬۴۳۲٬۱');
  assert.equal(formatMoney(0), '۰');
});

test('price version PDF preserves mixed Persian, Latin and numeric product names', () => {
  assert.equal(formatMixedDirectionText('رم 160 CF'), 'رم 061 FC');
  assert.equal(formatMixedDirectionText('دوربین NX5'), 'دوربین 5XN');
  assert.equal(formatMixedDirectionText('Sony A7 IV'), 'Sony A7 IV');
});

test('product and category deletion are soft and protected by catalog relations', () => {
  const db = createDatabase();
  try {
    const service = createProductCatalogService(db);
    const category = service.createCategory({ name: 'نور', parent_id: null });
    const product = service.createProduct({
      name: 'Aputure 300D',
      category_id: category.id,
      daily_price_toman: 900000
    }, 1);

    assert.throws(
      () => service.deleteCategory(category.id),
      (error) => error instanceof ProductCatalogError && error.statusCode === 409
    );

    service.deleteProduct(product.id);
    assert.equal(service.listProducts().length, 0);
    service.deleteCategory(category.id);
    assert.equal(service.listCategories().length, 0);
  } finally {
    db.close();
  }
});

test('category hierarchy rejects cycles and returns a tree', () => {
  const db = createDatabase();
  try {
    const service = createProductCatalogService(db);
    const root = service.createCategory({ name: 'تجهیزات', parent_id: null });
    const child = service.createCategory({ name: 'صدا', parent_id: root.id });

    assert.equal(service.getCatalog().category_tree[0].children[0].id, child.id);
    assert.throws(
      () => service.updateCategory(root.id, { parent_id: child.id }),
      (error) => error instanceof ProductCatalogError
    );
  } finally {
    db.close();
  }
});

test('deleted products and categories restore their former active state', () => {
  const db = createDatabase();
  try {
    const service = createProductCatalogService(db);
    const category = service.createCategory({ name: 'Lighting' });
    const product = service.createProduct({ name: 'Lamp', category_id: category.id, daily_price_toman: 2000, is_active: false }, 1);
    service.deleteProduct(product.id);
    service.deleteCategory(category.id);
    assert.throws(() => service.restoreProduct(product.id, false),
      (error) => error instanceof ProductCatalogError);
    service.restoreCategory(category.id, true);
    const restored = service.restoreProduct(product.id, false);
    assert.equal(restored.is_active, false);
    assert.equal(db.prepare('SELECT deleted_at FROM products WHERE id = ?').get(product.id).deleted_at, null);
  } finally { db.close(); }
});
