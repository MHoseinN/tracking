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
