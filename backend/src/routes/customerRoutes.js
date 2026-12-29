const express = require('express');
const { body } = require('express-validator');
const {
  getAllCustomers,
  getCustomersOverview,
  getCustomerWorkflow,
  createCustomer,
  updateCustomer,
  updateCustomerProfile,
  updateCustomerNotes,
  deleteCustomer
} = require('../controllers/customerController');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();
const db = require('../db/database');
const { createCustomerPaymentService } = require('../services/customerPaymentService');
const accountPayments = createCustomerPaymentService(db);
const requireRole = require('../middleware/requireRole');

// All customer routes require authentication
router.use(authMiddleware);

// GET /api/customers
router.get('/', getAllCustomers);

// GET /api/customers/overview
router.get('/overview', getCustomersOverview);

// GET /api/customers/:id/workflow
router.get('/:id/workflow', getCustomerWorkflow);
router.get('/:id/payments', (req, res) => {
  try { res.json(accountPayments.getAccount(Number(req.params.id))); }
  catch (error) { res.status(400).json({ message: error.message }); }
});
router.post('/:id/payments', [
  body('amount_toman').isInt({ min: 1 }),
  body('payment_method').isIn(['CASH', 'POS', 'CARD_TRANSFER', 'OTHER']),
  body('paid_at').isISO8601(),
  body('bank_account_id').optional({ nullable: true }).isInt({ min: 1 })
], (req, res) => {
  const { validationResult } = require('express-validator');
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  try { return res.status(201).json(accountPayments.record(Number(req.params.id), req.body, req.user.id)); }
  catch (error) { return res.status(400).json({ message: error.message }); }
});
router.post('/:id/payments/:paymentId/void', (req, res) => {
  try { res.json(accountPayments.voidPayment(Number(req.params.id), Number(req.params.paymentId), req.user.id)); }
  catch (error) { res.status(400).json({ message: error.message }); }
});
router.post('/payments/:paymentId/restore', requireRole('MANAGER'), (req, res) => {
  try { res.json(accountPayments.restorePayment(Number(req.params.paymentId), req.user.id)); }
  catch (error) { res.status(400).json({ message: error.message }); }
});

// POST /api/customers
router.post('/', [
  body().custom((_value, { req }) => {
    const hasLegacyName = String(req.body?.name || '').trim().length > 0;
    const hasFirstName = String(req.body?.first_name || '').trim().length > 0;
    const hasLastName = String(req.body?.last_name || '').trim().length > 0;

    if (hasLegacyName || (hasFirstName && hasLastName)) return true;
    throw new Error('Customer first_name and last_name are required');
  }),
  body('account_status').optional().isIn(['خوش حساب', 'پرداخت نقدی', 'بد حساب'])
], createCustomer);

// PUT /api/customers/:id
router.put('/:id', [
  body().custom((_value, { req }) => {
    const hasLegacyName = String(req.body?.name || '').trim().length > 0;
    const hasFirstName = String(req.body?.first_name || '').trim().length > 0;
    const hasLastName = String(req.body?.last_name || '').trim().length > 0;

    if (hasLegacyName || (hasFirstName && hasLastName)) return true;
    throw new Error('Customer first_name and last_name are required');
  }),
  body('account_status').optional().isIn(['خوش حساب', 'پرداخت نقدی', 'بد حساب'])
], updateCustomer);

// PATCH /api/customers/:id/profile
router.patch('/:id/profile', [
  body('first_name').optional().isString().isLength({ min: 1, max: 100 }),
  body('last_name').optional().isString().isLength({ min: 1, max: 100 }),
  body('phone').optional({ nullable: true }).isString().isLength({ max: 50 }),
  body('referrer').optional({ nullable: true }).isString().isLength({ max: 255 }),
  body('account_status').optional({ nullable: true }).isIn(['خوش حساب', 'پرداخت نقدی', 'بد حساب'])
], updateCustomerProfile);

// PATCH /api/customers/:id/notes
router.patch('/:id/notes', [
  body('notes').optional({ nullable: true }).isString().isLength({ max: 5000 })
], updateCustomerNotes);


// DELETE /api/customers/:id
router.delete('/:id', deleteCustomer);
router.post('/:id/restore', requireRole('MANAGER'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ message: 'شناسه مشتری نامعتبر است' });
  try {
    const restored = db.transaction(() => {
      const customer = db.prepare('SELECT id, name FROM customers WHERE id = ? AND deleted_at IS NOT NULL').get(id);
      if (!customer) return null;
      db.prepare('UPDATE customers SET deleted_at = NULL WHERE id = ?').run(id);
      db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, after_json)
        VALUES (?, 'CUSTOMER', ?, 'RESTORE_CUSTOMER', ?)`)
        .run(req.user.id, String(id), JSON.stringify({ name: customer.name, deleted: false }));
      return customer;
    })();
    if (!restored) return res.status(404).json({ message: 'مشتری حذف‌شده پیدا نشد' });
    return res.json({ restored: true, customer: restored });
  } catch (error) { return res.status(400).json({ message: error.message }); }
});

module.exports = router;
