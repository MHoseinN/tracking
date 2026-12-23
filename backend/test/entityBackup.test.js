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
    const { day } = await service.createDailyBackup('test');
    const customers = JSON.parse(fs.readFileSync(service.backupFile(day, 'customers.json'), 'utf8'));
    const full = JSON.parse(fs.readFileSync(service.backupFile(day, 'full.json'), 'utf8'));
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
    await service.createDailyBackup('repeat');
    assert.ok(fs.existsSync(service.backupFile(day, 'full.db')));
    database.exec("UPDATE customers SET name = 'Changed again' WHERE id = 1; UPDATE legacy_archive_customer_account_status SET account_status = 'Changed status' WHERE customer_id = 1");
    await service.importBackupBuffer(fs.readFileSync(service.backupFile(day, 'full.db')));
    assert.equal(database.prepare('SELECT name FROM customers WHERE id = 1').get().name, 'Old');
    assert.equal(database.prepare('SELECT account_status FROM legacy_archive_customer_account_status WHERE customer_id = 1').get().account_status, 'Old status');
  } finally {
    database.close();
    if (priorDb) require.cache[dbModule] = priorDb; else delete require.cache[dbModule];
    if (priorPaths) require.cache[pathsModule] = priorPaths; else delete require.cache[pathsModule];
    delete require.cache[serviceModule];
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
