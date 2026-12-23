const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const db = require('../db/database');
const { getBackupDir } = require('../db/paths');

const GROUPS = {
  products: { label: 'محصولات', tables: ['product_categories', 'products', 'product_price_history', 'product_price_versions', 'product_price_version_items'] },
  customers: { label: 'مشتریان', tables: ['customers'] },
  lists: { label: 'لیست‌ها', tables: ['delivery_lists', 'delivery_list_items', 'return_events', 'return_event_items'] },
  invoices: { label: 'فاکتورها', tables: ['invoices', 'invoice_lines', 'invoice_adjustments', 'payments', 'invoice_send_logs', 'eitaa_invoice_dispatches'] },
  damages: { label: 'لیست خسارت‌ها', tables: ['damaged_assets'] },
  repairers: { label: 'تعمیرکننده‌ها', tables: ['repairers', 'repairer_payments'] },
  admins: { label: 'ادمین‌ها', tables: ['users'], role: 'ADMIN' },
  manager: { label: 'مدیر و اطلاعات مدیر', tables: ['users', 'app_settings'], role: 'MANAGER' }
};
const FULL = 'full';
const BACKUP_TIME_ZONE = process.env.BACKUP_TIME_ZONE || 'Asia/Tehran';
let timer;
let busy = false;

function quote(identifier) { return `"${identifier.replace(/"/g, '""')}"`; }
function dateKey(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: BACKUP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function stamp() { return new Date().toISOString().replace(/[:.]/g, '-'); }
function dirForDay(day = dateKey()) { return path.join(getBackupDir(), 'daily', day); }
function tablesIn(database) {
  return database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations' ORDER BY name").all().map(row => row.name);
}
function primaryKeys(database, table) {
  return database.prepare(`PRAGMA table_info(${quote(table)})`).all()
    .filter(column => column.pk > 0)
    .sort((left, right) => left.pk - right.pk)
    .map(column => column.name);
}
function rowsFor(database, table, group) {
  if (table === 'users' && GROUPS[group]?.role) {
    return database.prepare('SELECT * FROM users WHERE role = ? ORDER BY id').all(GROUPS[group].role);
  }
  const keys = primaryKeys(database, table);
  return database.prepare(`SELECT * FROM ${quote(table)}${keys.length ? ` ORDER BY ${keys.map(quote).join(', ')}` : ''}`).all();
}
function makeDocument(database, group) {
  const available = tablesIn(database);
  const selected = group === FULL ? available : GROUPS[group].tables.filter(table => available.includes(table));
  return {
    format: 'tracking-entity-backup', version: 1, group,
    createdAt: new Date().toISOString(),
    tables: Object.fromEntries(selected.map(table => [table, rowsFor(database, table, group)]))
  };
}
function writeJson(file, document) {
  const temp = `${file}.tmp`;
  try { fs.writeFileSync(temp, JSON.stringify(document)); fs.renameSync(temp, file); }
  finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
}
async function createDailyBackup(reason = 'scheduled') {
  if (busy) throw new Error('عملیات پشتیبان‌گیری یا بازیابی دیگری در حال انجام است.');
  busy = true;
  const directory = dirForDay();
  fs.mkdirSync(directory, { recursive: true });
  const snapshot = path.join(directory, 'full.db');
  try {
    await db.backup(snapshot);
    const source = new Database(snapshot, { readonly: true });
    try {
      for (const group of [FULL, ...Object.keys(GROUPS)]) {
        writeJson(path.join(directory, `${group}.json`), makeDocument(source, group));
      }
    } finally { source.close(); }
    console.log(`[backup] ${reason}: ${directory}`);
    return { day: dateKey(), directory };
  } finally { busy = false; }
}
function listDailyBackups() {
  const root = path.join(getBackupDir(), 'daily');
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(entry.name))
    .map(entry => ({ day: entry.name, files: fs.readdirSync(path.join(root, entry.name)).filter(name => /^(full\.db|(?:full|products|customers|lists|invoices|damages|repairers|admins|manager)\.json)$/.test(name)) }))
    .sort((a, b) => b.day.localeCompare(a.day));
}
function backupFile(day, name) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^(full\.db|(?:full|products|customers|lists|invoices|damages|repairers|admins|manager)\.json)$/.test(name)) return null;
  const file = path.join(dirForDay(day), name);
  return fs.existsSync(file) ? file : null;
}
function validateDocument(document) {
  if (!document || document.format !== 'tracking-entity-backup' || document.version !== 1 || !document.tables || typeof document.tables !== 'object' || Array.isArray(document.tables)) throw new Error('فرمت فایل پشتیبان معتبر نیست.');
  const group = document.group;
  if (group !== FULL && !GROUPS[group]) throw new Error('نوع فایل پشتیبان شناخته نشد.');
  const allowed = group === FULL ? tablesIn(db) : GROUPS[group].tables;
  if (Object.keys(document.tables).some(table => !allowed.includes(table))) throw new Error('فایل شامل جدول خارج از بخش انتخابی است.');
  if (!Object.keys(document.tables).length) throw new Error('فایل پشتیبان خالی است.');
  for (const [table, rows] of Object.entries(document.tables)) {
    if (!Array.isArray(rows)) throw new Error(`داده جدول ${table} معتبر نیست.`);
    const columns = db.prepare(`PRAGMA table_info(${quote(table)})`).all().map(column => column.name);
    const keys = primaryKeys(db, table);
    if (!keys.length) throw new Error(`جدول ${table} کلید اصلی ندارد.`);
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row) || keys.some(key => row[key] == null) || (keys.includes('id') && (!Number.isInteger(row.id) || row.id < 1)) || Object.keys(row).some(column => !columns.includes(column))) throw new Error(`سطر نامعتبر در جدول ${table}.`);
      if (table === 'users' && GROUPS[group]?.role && row.role !== GROUPS[group].role) throw new Error('نقش کاربر با نوع فایل پشتیبان مطابقت ندارد.');
    }
  }
  return group;
}
async function importDocument(document) {
  const group = validateDocument(document);
  if (busy) throw new Error('عملیات پشتیبان‌گیری یا بازیابی دیگری در حال انجام است.');
  busy = true;
  const safetyDir = path.join(getBackupDir(), 'before-import');
  fs.mkdirSync(safetyDir, { recursive: true });
  const safetyPath = path.join(safetyDir, `${stamp()}.db`);
  try {
    // This snapshot stays available even if a later constraint aborts the import.
    await db.backup(safetyPath);
    const counts = {};
    db.transaction(() => {
      db.pragma('defer_foreign_keys = ON');
      for (const [table, rows] of Object.entries(document.tables)) {
        counts[table] = rows.length;
        const keys = primaryKeys(db, table);
        for (const row of rows) {
          const columns = Object.keys(row);
          const updates = columns.filter(column => !keys.includes(column)).map(column => `${quote(column)} = excluded.${quote(column)}`);
          const sql = `INSERT INTO ${quote(table)} (${columns.map(quote).join(', ')}) VALUES (${columns.map(() => '?').join(', ')}) ON CONFLICT(${keys.map(quote).join(', ')}) DO ${updates.length ? `UPDATE SET ${updates.join(', ')}` : 'NOTHING'}`;
          db.prepare(sql).run(...columns.map(column => row[column]));
        }
      }
      const failures = db.pragma('foreign_key_check');
      if (failures.length) throw new Error(`اطلاعات وابسته موجود نیست (${failures[0].table}). ابتدا بخش‌های مرتبط یا بک‌آپ کامل را بازیابی کنید.`);
    })();
    return { group, counts, safetyPath };
  } finally { busy = false; }
}
async function importBackupBuffer(buffer) {
  if (buffer.subarray(0, 16).toString('ascii') !== 'SQLite format 3\0') {
    return importDocument(JSON.parse(buffer.toString('utf8')));
  }
  const uploadDir = path.join(getBackupDir(), 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });
  const uploaded = path.join(uploadDir, `${stamp()}.db`);
  try {
    fs.writeFileSync(uploaded, buffer);
    const source = new Database(uploaded, { readonly: true, fileMustExist: true });
    try {
      if (source.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('فایل دیتابیس سالم نیست.');
      return await importDocument(makeDocument(source, FULL));
    } finally { source.close(); }
  } finally { if (fs.existsSync(uploaded)) fs.unlinkSync(uploaded); }
}
function scheduleDailyBackup() {
  if (timer) return;
  const tick = async () => {
    try {
      const day = dateKey();
      const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
        timeZone: BACKUP_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).formatToParts(new Date()).map(part => [part.type, part.value]));
      const marker = path.join(dirForDay(day), '.scheduled');
      if (Number(parts.hour) >= 12 && !fs.existsSync(marker)) {
        await createDailyBackup('daily-noon');
        fs.writeFileSync(marker, new Date().toISOString());
      }
    } catch (error) { console.error('[backup] Daily backup failed:', error); }
    timer = setTimeout(tick, 60 * 1000 - (Date.now() % (60 * 1000)));
    timer.unref?.();
  };
  // Catch up on startup, then check local noon each minute.
  tick();
}

module.exports = { GROUPS, createDailyBackup, listDailyBackups, backupFile, importDocument, importBackupBuffer, scheduleDailyBackup, dateKey };
