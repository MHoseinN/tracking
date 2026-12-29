require('dotenv').config();

const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const fs = require('fs');
const path = require('path');

const { initDatabase } = require('./db/init');
const authRoutes = require('./routes/authRoutes');
const invoiceRoutes = require('./routes/invoiceRoutes');
const customerRoutes = require('./routes/customerRoutes');
const backupRoutes = require('./routes/backupRoutes');
const adminRoutes = require('./routes/adminRoutes');
const productCatalogRoutes = require('./routes/productCatalogRoutes');
const deliveryListRoutes = require('./routes/deliveryListRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const reportRoutes = require('./routes/reportRoutes');
const damagedAssetRoutes = require('./routes/damagedAssetRoutes');
const authMiddleware = require('./middleware/authMiddleware');
const requireRole = require('./middleware/requireRole');
const db = require('./db/database');
const { scheduleDailyBackup } = require('./services/entityBackupService');

const app = express();
const PORT = process.env.PORT || 3000;

// CORS - restrict to configured frontend URL or localhost in development
const allowedOrigins = process.env.FRONTEND_URL
  ? [process.env.FRONTEND_URL]
  : ['http://localhost:5173', 'http://127.0.0.1:5173'];

function isLocalDevelopmentOrigin(origin) {
  if (process.env.NODE_ENV === 'production') return false;
  try {
    const url = new URL(origin);
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

app.use((req, res, next) => cors({
  origin: (origin, callback) => {
    const sameOrigin = origin === `${req.protocol}://${req.get('host')}`;
    if (!origin || sameOrigin || allowedOrigins.includes(origin) || isLocalDevelopmentOrigin(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  },
  credentials: true
})(req, res, next));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX || 30),
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'تعداد درخواست‌های ورود بیش از حد مجاز. لطفاً بعداً دوباره تلاش کنید.' }
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.API_RATE_LIMIT_MAX || 3000),
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'تعداد درخواست‌ها بیش از حد مجاز.' }
});

// Routes
app.use('/api/auth/login', authLimiter);
app.use('/api/auth', apiLimiter, authRoutes);
app.use('/api/invoices', apiLimiter, invoiceRoutes);
app.use('/api/customers', apiLimiter, customerRoutes);
app.use('/api/backups', apiLimiter, backupRoutes);
app.use('/api/admins', apiLimiter, adminRoutes);
app.use('/api/products', apiLimiter, productCatalogRoutes);
app.use('/api/delivery-lists', apiLimiter, deliveryListRoutes);
app.use('/api/settings', apiLimiter, settingsRoutes);
app.use('/api/reports', apiLimiter, reportRoutes);
app.use('/api/damaged-assets', apiLimiter, damagedAssetRoutes);
app.get('/api/activity/shift', apiLimiter, authMiddleware, requireRole('MANAGER'), (req, res) => {
  const userId = Number(req.query.user_id);
  if (!Number.isInteger(userId) || userId < 1 || !db.prepare('SELECT 1 FROM users WHERE id = ?').get(userId)) {
    return res.status(400).json({ message: 'کاربر نامعتبر است' });
  }
  try {
    const { createInternalUserPerformanceService } = require('./services/internalUserPerformanceService');
    const rows = createInternalUserPerformanceService(db).getUserShiftDetails(userId, req.query.day);
    return res.json({ rows, delivered: rows.filter((row) => row.action === 'DELIVERY').length,
      received: rows.filter((row) => row.action === 'RETURN').length });
  } catch (error) { return res.status(400).json({ message: error.message }); }
});
app.get('/api/activity', apiLimiter, authMiddleware, requireRole('MANAGER'), (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const pageSize = 100;
  const deletedActions = [
    'ARCHIVE_DELIVERY_LIST', 'DELETE_LEGACY_INVOICE', 'DELETE_INVOICE',
    'DELETE_CUSTOMER', 'VOID_CUSTOMER_PAYMENT', 'VOID_PAYMENT',
    'DELETE_REPAIRER', 'DELETE_DAMAGED_ASSET', 'DELETE_PRODUCT',
    'DELETE_PRODUCT_CATEGORY', 'DELETE_ADMIN'
  ];
  const conditions = [];
  const filterParams = [];
  if (req.query.kind === 'deleted') {
    conditions.push(`a.action IN (${deletedActions.map(() => '?').join(',')})`);
    filterParams.push(...deletedActions);
  }
  if (req.query.day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(req.query.day)) return res.status(400).json({ message: 'تاریخ نامعتبر است' });
    conditions.push("date(datetime(a.created_at, '+03:30')) = ?");
    filterParams.push(req.query.day);
  }
  if (req.query.from || req.query.to) {
    for (const [key, operator] of [['from', '>='], ['to', '<=']]) {
      if (!req.query[key]) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(req.query[key])) return res.status(400).json({ message: 'تاریخ نامعتبر است' });
      conditions.push(`date(datetime(a.created_at, '+03:30')) ${operator} ?`);
      filterParams.push(req.query[key]);
    }
  }
  if (req.query.actor_id) {
    const actorId = Number(req.query.actor_id);
    if (!Number.isInteger(actorId) || actorId < 1) return res.status(400).json({ message: 'کاربر نامعتبر است' });
    conditions.push('a.actor_user_id = ?');
    filterParams.push(actorId);
  }
  if (req.query.entity_type) {
    const allowed = ['DELIVERY_LIST', 'INVOICE', 'CUSTOMER', 'PAYMENT', 'CUSTOMER_PAYMENT',
      'PRODUCT', 'PRODUCT_CATEGORY', 'ADMIN', 'BANK_ACCOUNT', 'DAMAGED_ASSET', 'REPAIRER'];
    if (!allowed.includes(req.query.entity_type)) return res.status(400).json({ message: 'نوع عملیات نامعتبر است' });
    conditions.push('a.entity_type = ?');
    filterParams.push(req.query.entity_type);
  }
  if (req.query.search) {
    const search = String(req.query.search).trim().slice(0, 100);
    if (search) {
      conditions.push(`(a.entity_id LIKE ? OR a.before_json LIKE ? OR a.after_json LIKE ? OR a.metadata_json LIKE ?
        OR u.display_name LIKE ? OR u.username LIKE ?
        OR EXISTS (SELECT 1 FROM delivery_lists dl LEFT JOIN customers c ON c.id = dl.customer_id
          WHERE dl.id = CASE WHEN a.entity_type = 'DELIVERY_LIST' THEN CAST(a.entity_id AS INTEGER)
            ELSE CAST(json_extract(CASE WHEN json_valid(a.metadata_json) THEN a.metadata_json ELSE '{}' END, '$.delivery_list_id') AS INTEGER) END
          AND (dl.list_number LIKE ? OR c.name LIKE ? OR dl.customer_name_snapshot LIKE ?))
        OR EXISTS (SELECT 1 FROM invoices i WHERE a.entity_type = 'INVOICE'
          AND i.id = CAST(a.entity_id AS INTEGER) AND i.invoice_number LIKE ?))`);
      filterParams.push(...Array(10).fill(`%${search}%`));
    }
  }
  const filter = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT a.id, a.entity_type, a.entity_id, a.action,
    a.before_json, a.after_json, a.metadata_json, a.created_at,
    COALESCE(u.display_name, u.username) AS actor_name,
    COALESCE(dl.list_number, il.list_number) AS list_number,
    COALESCE(dl.id, il.id) AS list_id,
    COALESCE(c.name, dl.customer_name_snapshot, ic.name) AS customer_name,
    i.invoice_number AS invoice_number,
    p.name AS product_name
    FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
    LEFT JOIN delivery_lists dl ON dl.id = CASE WHEN a.entity_type = 'DELIVERY_LIST' THEN CAST(a.entity_id AS INTEGER)
      ELSE CAST(json_extract(CASE WHEN json_valid(a.metadata_json) THEN a.metadata_json ELSE '{}' END, '$.delivery_list_id') AS INTEGER) END
    LEFT JOIN customers c ON c.id = dl.customer_id
    LEFT JOIN invoices i ON i.id = CASE WHEN a.entity_type = 'INVOICE' THEN CAST(a.entity_id AS INTEGER) END
    LEFT JOIN delivery_lists il ON il.id = i.delivery_list_id
    LEFT JOIN customers ic ON ic.id = CASE WHEN a.entity_type = 'CUSTOMER' THEN CAST(a.entity_id AS INTEGER) END
    LEFT JOIN products p ON p.id = CASE WHEN a.entity_type = 'PRODUCT' THEN CAST(a.entity_id AS INTEGER) END
    ${filter} ORDER BY a.id DESC LIMIT ? OFFSET ?`).all(...filterParams, pageSize, (page - 1) * pageSize);
  const isListArchived = db.prepare('SELECT 1 FROM delivery_lists WHERE id = ? AND archived_at IS NOT NULL');
  const isLegacyInvoiceDeleted = db.prepare("SELECT 1 FROM invoices WHERE id = ? AND invoice_type = 'LEGACY' AND delivery_list_id IS NULL AND deleted_at IS NOT NULL");
  const isWorkflowInvoiceDeleted = db.prepare(`SELECT i.delivery_list_id FROM invoices i
    JOIN delivery_lists dl ON dl.id = i.delivery_list_id
    WHERE i.id = ? AND i.deleted_at IS NOT NULL AND dl.archived_at IS NULL`);
  const isCustomerDeleted = db.prepare('SELECT 1 FROM customers WHERE id = ? AND deleted_at IS NOT NULL');
  const isCustomerPaymentVoided = db.prepare('SELECT 1 FROM customer_payments WHERE id = ? AND voided_at IS NOT NULL');
  const isDirectPaymentVoided = db.prepare(`SELECT p.delivery_list_id FROM payments p
    JOIN delivery_lists dl ON dl.id = p.delivery_list_id
    WHERE p.id = ? AND p.voided_at IS NOT NULL AND dl.archived_at IS NULL
      AND EXISTS (SELECT 1 FROM audit_logs a WHERE a.entity_type = 'PAYMENT'
        AND a.entity_id = CAST(p.id AS TEXT) AND a.action = 'RECORD_PAYMENT')
      AND (p.invoice_id IS NULL OR EXISTS (SELECT 1 FROM invoices i
        WHERE i.id = p.invoice_id AND i.status = 'ISSUED' AND i.deleted_at IS NULL))`);
  const isRepairerDeleted = db.prepare('SELECT 1 FROM repairers WHERE id = ? AND deleted_at IS NOT NULL');
  const isDamagedAssetDeleted = db.prepare('SELECT 1 FROM damaged_assets WHERE id = ? AND deleted_at IS NOT NULL');
  const isProductDeleted = db.prepare('SELECT 1 FROM products WHERE id = ? AND deleted_at IS NOT NULL');
  const isCategoryDeleted = db.prepare('SELECT 1 FROM product_categories WHERE id = ? AND deleted_at IS NOT NULL');
  const isAdminDeleted = db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'ADMIN' AND deleted_at IS NOT NULL");
  const withRestoreState = rows.map((row) => {
    const workflowInvoice = row.action === 'DELETE_INVOICE' ? isWorkflowInvoiceDeleted.get(Number(row.entity_id)) : null;
    let hasRestoreSnapshot = false;
    if (workflowInvoice) {
      try {
        const snapshot = JSON.parse(row.before_json || '{}');
        hasRestoreSnapshot = Array.isArray(snapshot.active_line_ids) && Array.isArray(snapshot.active_adjustment_ids);
      } catch { hasRestoreSnapshot = false; }
    }
    const checks = {
      ARCHIVE_DELIVERY_LIST: isListArchived,
      DELETE_LEGACY_INVOICE: isLegacyInvoiceDeleted,
      DELETE_CUSTOMER: isCustomerDeleted,
      VOID_CUSTOMER_PAYMENT: isCustomerPaymentVoided,
      VOID_PAYMENT: isDirectPaymentVoided,
      DELETE_REPAIRER: isRepairerDeleted,
      DELETE_DAMAGED_ASSET: isDamagedAssetDeleted,
      DELETE_PRODUCT: isProductDeleted,
      DELETE_PRODUCT_CATEGORY: isCategoryDeleted,
      DELETE_ADMIN: isAdminDeleted
    };
    const directPayment = row.action === 'VOID_PAYMENT' ? isDirectPaymentVoided.get(Number(row.entity_id)) : null;
    return { ...row, can_restore: Boolean(directPayment || (workflowInvoice && hasRestoreSnapshot)
      || (row.action !== 'VOID_PAYMENT' && checks[row.action]?.get(Number(row.entity_id)))),
      related_list_id: directPayment?.delivery_list_id || workflowInvoice?.delivery_list_id || row.list_id || null };
  });
  const summaryRows = db.prepare(`SELECT a.action, COUNT(*) AS count FROM audit_logs a
    LEFT JOIN users u ON u.id = a.actor_user_id ${filter} GROUP BY a.action`).all(...filterParams);
  res.json({ rows: withRestoreState, page, page_size: pageSize,
    users: db.prepare("SELECT id, COALESCE(display_name, username) AS name FROM users WHERE role IN ('MANAGER', 'ADMIN') ORDER BY name").all(),
    summary: Object.fromEntries(summaryRows.map((row) => [row.action, row.count])),
    total: db.prepare(`SELECT COUNT(*) AS count FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id ${filter}`).get(...filterParams).count });
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serve the built Vue app from the same origin as the API on the Surface.
const frontendDist = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(path.join(frontendDist, 'index.html'))) {
  app.use(express.static(frontendDist, {
    setHeaders(res, filePath) {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (path.basename(filePath) === 'index.html') {
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ message: 'Internal server error' });
});

function startServer() {
  initDatabase();
  scheduleDailyBackup();

  const server = app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log('Manual database backup endpoint is enabled.');
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use.`);
      console.error(`Close the process using port ${PORT}, or start the server with a different PORT value.`);
      console.error(`PowerShell: Get-NetTCPConnection -LocalPort ${PORT} | Select-Object LocalPort,OwningProcess,State`);
      process.exit(1);
    }

    console.error('Server failed to start:', error);
    process.exit(1);
  });
}

startServer();

module.exports = app;
