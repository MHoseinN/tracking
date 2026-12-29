const express = require('express');
const { body } = require('express-validator');
const {
  getInvoicesByMonth,
  getCustomerInvoices,
  searchInvoices,
  createInvoice,
  updateInvoice,
  deleteInvoice,
  updateInvoiceStatus,
  getInvoiceStats
} = require('../controllers/invoiceController');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();

// All invoice routes require authentication
router.use(authMiddleware);

// GET /api/invoices/stats - aggregated statistics
router.get('/stats', getInvoiceStats);

// Backward-compatible aliases
router.get('/stats/monthly', (req, res) => {
  req.query.groupBy = 'month';
  return getInvoiceStats(req, res);
});

router.get('/stats/yearly', (req, res) => {
  req.query.groupBy = 'year';
  return getInvoiceStats(req, res);
});

// GET /api/invoices/search - must be before /:id routes
router.get('/search', searchInvoices);

// GET /api/invoices/customer/:customerId - must be before /:id routes
router.get('/customer/:customerId', getCustomerInvoices);

// GET /api/invoices?year=&month=
router.get('/', getInvoicesByMonth);

// POST /api/invoices
router.post('/', [
  body('customer_id').notEmpty().withMessage('Customer is required'),
  body('date').notEmpty().withMessage('Date is required'),
  body('price').isNumeric().withMessage('Price must be a number').custom(v => v > 0).withMessage('Price must be positive'),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 5000 })
], createInvoice);

// PUT /api/invoices/:id
router.put('/:id', [
  body('date').optional().notEmpty().withMessage('Date cannot be empty'),
  body('price').optional().isNumeric().withMessage('Price must be a number').custom(v => v > 0).withMessage('Price must be positive'),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 5000 })
], updateInvoice);

// DELETE /api/invoices/:id
router.delete('/:id', deleteInvoice);
router.post('/:id/restore', (req, res) => {
  const requireRole = require('../middleware/requireRole');
  return requireRole('MANAGER')(req, res, () => {
    const db = require('../db/database');
    const result = db.prepare(`UPDATE invoices SET deleted_at = NULL WHERE id = ?
      AND delivery_list_id IS NULL AND invoice_type = 'LEGACY' AND deleted_at IS NOT NULL`).run(Number(req.params.id));
    if (!result.changes) return res.status(404).json({ message: 'فاکتور حذف‌شده پیدا نشد' });
    db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, after_json)
      VALUES (?, 'INVOICE', ?, 'RESTORE_LEGACY_INVOICE', ?)`).run(req.user.id, String(req.params.id), JSON.stringify({ deleted: false }));
    return res.json({ restored: true });
  });
});

// PATCH /api/invoices/:id/status
router.patch('/:id/status', [
  body('field').isIn(['is_shipped', 'is_settled']).withMessage('Field must be is_shipped or is_settled'),
  body('value').isBoolean().withMessage('Value must be boolean')
], updateInvoiceStatus);

module.exports = router;
