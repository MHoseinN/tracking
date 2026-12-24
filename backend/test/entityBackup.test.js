const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');

test('daily files export separate entities and an import merges rows without losing existing data', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tracking-backup-'));
  const database = new Database(path.join(directory, 'tracking.db'));
  database.pragma('foreign_keys = ON');
  database.exec(`
    CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE invoices (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id), price INTEGER NOT NULL);
    CREATE TABLE legacy_archive_customer_account_status (customer_id INTEGER PRIMARY KEY, account_status TEXT NOT NULL);
    CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
    INSERT INTO customers VALUES (1, 'Old');
    INSERT INTO invoices VALUES (1, 1, 100);
    INSERT INTO legacy_archive_customer_account_status VALUES (1, 'Old status');
  `);
  const dbModule = require.resolve('../src/db/database');
  const pathsModule = require.resolve('../src/db/paths');
  const priorDb = require.cache[dbModule];
  const priorPaths = require.cache[pathsModule];
  require.cache[dbModule] = { id: dbModule, filename: dbModule, loaded: true, exports: database };
  require.cache[pathsModule] = { id: pathsModule, filename: pathsModule, loaded: true, exports: {
    getBackupDir: () => path.join(directory, 'backups'), getDatabasePath: () => path.join(directory, 'tracking.db')
  } };
  const serviceModule = require.resolve('../src/services/entityBackupService');
  delete require.cache[serviceModule];
  const service = require(serviceModule);
  try {
    const firstBackup = await service.createDailyBackup('test');
    const { day } = firstBackup;
    assert.match(firstBackup.fileName, /^\d{8}-\d{2}-\d{2}-full\.db$/);
    const firstPrefix = firstBackup.fileName.slice(0, -'full.db'.length);
    const customers = JSON.parse(fs.readFileSync(service.backupFile(day, `${firstPrefix}customers.json`), 'utf8'));
    const full = JSON.parse(fs.readFileSync(service.backupFile(day, `${firstPrefix}full.json`), 'utf8'));
    assert.ok(service.listDailyBackups()[0].files.includes(firstBackup.fileName));
    assert.equal(service.backupFile(day, '../full.db'), null);
    fs.copyFileSync(service.backupFile(day, firstBackup.fileName), path.join(firstBackup.directory, 'full.db'));
    assert.ok(service.backupFile(day, 'full.db'));
    assert.ok(service.listDailyBackups()[0].files.includes('full.db'));
    assert.deepEqual(Object.keys(customers.tables), ['customers']);
    assert.deepEqual(full.tables.invoices, [{ id: 1, customer_id: 1, price: 100 }]);
    assert.deepEqual(full.tables.legacy_archive_customer_account_status, [{ customer_id: 1, account_status: 'Old status' }]);
    database.exec("UPDATE customers SET name = 'Changed' WHERE id = 1; INSERT INTO customers VALUES (2, 'Keep');");
    const restored = await service.importDocument(customers);
    assert.equal(restored.group, 'customers');
    assert.deepEqual(database.prepare('SELECT name FROM customers ORDER BY id').all(), [{ name: 'Old' }, { name: 'Keep' }]);
    assert.ok(fs.existsSync(restored.safetyPath));
    await assert.rejects(service.importDocument({ ...customers, tables: { customers: [{ id: 1, name: 'Broken' }], invoices: [] } }), /خارج از بخش/);
    assert.equal(database.prepare('SELECT name FROM customers WHERE id = 1').get().name, 'Old');
    await assert.rejects(service.importDocument({
      ...customers, group: 'invoices', tables: { invoices: [{ id: 2, customer_id: 999, price: 50 }] }
    }), /اطلاعات وابسته/);
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM invoices').get().count, 1);
    const repeatBackup = await service.createDailyBackup('repeat');
    assert.notEqual(repeatBackup.fileName, firstBackup.fileName);
    assert.ok(fs.existsSync(service.backupFile(day, repeatBackup.fileName)));
    database.exec("UPDATE customers SET name = 'Changed again' WHERE id = 1; UPDATE legacy_archive_customer_account_status SET account_status = 'Changed status' WHERE customer_id = 1");
    database.exec("INSERT INTO customers VALUES (3, 'After backup')");
    await service.importBackupBuffer(fs.readFileSync(service.backupFile(day, repeatBackup.fileName)));
    assert.equal(database.prepare('SELECT name FROM customers WHERE id = 1').get().name, 'Old');
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM customers').get().count, 2);
    assert.equal(database.prepare('SELECT account_status FROM legacy_archive_customer_account_status WHERE customer_id = 1').get().account_status, 'Old status');

    database.exec(`
      CREATE TABLE delivery_lists (id INTEGER PRIMARY KEY, list_number TEXT, created_at TEXT NOT NULL);
      CREATE UNIQUE INDEX ux_delivery_lists_number ON delivery_lists(list_number) WHERE list_number IS NOT NULL;
      CREATE TABLE legacy_archive_inventory_categories (id INTEGER, name TEXT);
      INSERT INTO delivery_lists VALUES (2, '052486', '2026-12-22');
      INSERT INTO legacy_archive_inventory_categories VALUES (1, 'Archived');
    `);
    const divergentBackup = path.join(directory, 'divergent.db');
    await database.backup(divergentBackup);
    database.exec(`
      DELETE FROM delivery_lists WHERE id = 2;
      INSERT INTO delivery_lists VALUES (3, '052486', '2026-12-23');
      UPDATE legacy_archive_inventory_categories SET name = 'Changed';
    `);
    const backupBuffer = fs.readFileSync(divergentBackup);
    const restoredDatabase = await service.importBackupBuffer(backupBuffer);
    assert.equal(restoredDatabase.group, 'full');
    assert.ok(fs.existsSync(restoredDatabase.safetyPath));
    assert.deepEqual(database.prepare('SELECT id, list_number FROM delivery_lists ORDER BY id').all(), [
      { id: 2, list_number: '052486' }
    ]);
    assert.equal(database.prepare('SELECT name FROM legacy_archive_inventory_categories WHERE id = 1').get().name, 'Archived');
    await service.importBackupBuffer(backupBuffer);
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM legacy_archive_inventory_categories').get().count, 1);
    assert.equal(database.prepare('SELECT list_number FROM delivery_lists WHERE id = 2').get().list_number, '052486');
    const incompatible = new Database(divergentBackup);
    incompatible.exec('ALTER TABLE delivery_lists ADD COLUMN incompatible TEXT');
    incompatible.close();
    await assert.rejects(service.importBackupBuffer(fs.readFileSync(divergentBackup)), /ساختار جدول delivery_lists/);
    assert.equal(database.prepare('SELECT list_number FROM delivery_lists WHERE id = 2').get().list_number, '052486');

    const jsonBackup = await service.createDailyBackup('full-json');
    const jsonPrefix = jsonBackup.fileName.slice(0, -'full.db'.length);
    const fullDocument = JSON.parse(fs.readFileSync(service.backupFile(day, `${jsonPrefix}full.json`), 'utf8'));
    database.exec(`
      DELETE FROM delivery_lists WHERE id = 2;
      INSERT INTO delivery_lists VALUES (3, '052486', '2026-12-23');
      UPDATE legacy_archive_inventory_categories SET name = 'Changed again';
    `);
    const jsonRestored = await service.importDocument(fullDocument);
    assert.equal(jsonRestored.group, 'full');
    assert.ok(fs.existsSync(jsonRestored.safetyPath));
    assert.deepEqual(database.prepare('SELECT id, list_number FROM delivery_lists').all(), [{ id: 2, list_number: '052486' }]);
    assert.equal(database.prepare('SELECT name FROM legacy_archive_inventory_categories WHERE id = 1').get().name, 'Archived');
  } finally {
    database.close();
    if (priorDb) require.cache[dbModule] = priorDb; else delete require.cache[dbModule];
    if (priorPaths) require.cache[pathsModule] = priorPaths; else delete require.cache[pathsModule];
    delete require.cache[serviceModule];
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
