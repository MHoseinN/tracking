const express = require('express');
const { body } = require('express-validator');
const authMiddleware = require('../middleware/authMiddleware');
const requireRole = require('../middleware/requireRole');
const { recordAudit } = require('../services/auditTrailService');
const {
  getSettings,
  updateBillingCutoff,
  updateGeneralSettings
} = require('../controllers/settingsController');

const router = express.Router();
router.use(authMiddleware);
router.get('/', getSettings);
router.get('/bank-accounts', (_req, res) => {
  const db = require('../db/database');
  res.json(db.prepare('SELECT * FROM bank_accounts ORDER BY is_active DESC, label').all());
});
router.post('/bank-accounts', requireRole('MANAGER'), [
  body('label').trim().isLength({ min: 2, max: 100 }),
  body('details').optional({ nullable: true }).isString().isLength({ max: 255 })
], (req, res) => {
  const { validationResult } = require('express-validator');
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  try {
    const db = require('../db/database');
    const account = db.transaction(() => {
      const result = db.prepare('INSERT INTO bank_accounts (label, details) VALUES (?, ?)')
        .run(req.body.label.trim(), req.body.details?.trim() || null);
      const created = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(result.lastInsertRowid);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'BANK_ACCOUNT', entityId: created.id,
        action: 'CREATE_BANK_ACCOUNT', after: created });
      return created;
    })();
    res.status(201).json(account);
  } catch (error) { res.status(409).json({ message: 'این حساب قبلاً ثبت شده است' }); }
});
router.patch('/bank-accounts/:id', requireRole('MANAGER'), (req, res) => {
  const db = require('../db/database');
  if (typeof req.body.is_active !== 'boolean') return res.status(400).json({ message: 'Invalid account status' });
  const account = db.transaction(() => {
    const before = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(Number(req.params.id));
    if (!before) return null;
    db.prepare('UPDATE bank_accounts SET is_active = ? WHERE id = ?')
      .run(req.body.is_active ? 1 : 0, Number(req.params.id));
    const after = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(Number(req.params.id));
    recordAudit(db, { actorUserId: req.user.id, entityType: 'BANK_ACCOUNT', entityId: after.id,
      action: 'UPDATE_BANK_ACCOUNT', before, after });
    return after;
  })();
  if (!account) return res.status(404).json({ message: 'حساب پیدا نشد' });
  return res.json(account);
});
router.put('/', [
  requireRole('MANAGER'),
  body('collection_name').trim().isLength({ min: 2, max: 120 }),
  body('billing_cutoff_time').matches(/^([01]\d|2[0-3]):[0-5]\d$/)
], updateGeneralSettings);
router.put('/billing-cutoff', [
  requireRole('MANAGER'),
  body('billing_cutoff_time').matches(/^([01]\d|2[0-3]):[0-5]\d$/)
], updateBillingCutoff);

module.exports = router;
