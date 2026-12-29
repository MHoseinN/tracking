const express = require('express');
const { body, param, query } = require('express-validator');
const authMiddleware = require('../middleware/authMiddleware');
const {
  listDeliveryLists,
  subscribeDeliveryListEvents,
  listDrafts,
  getList,
  createDraft,
  saveDraft,
  archiveList,
  finalizeDraft,
  prepareProforma,
  recordReturn,
  updateReturnEvent,
  getInvoicePreview,
  excludeInvoiceItems,
  issueInvoice,
  getIssuedInvoice,
  updateIssuedInvoice,
  deleteIssuedInvoice,
  restoreIssuedInvoice,
  updateInvoiceSendStatus,
  previewEitaaInvoice,
  sendEitaaInvoice,
  confirmEitaaInvoice,
  confirmManualEitaaInvoice,
  getSettlement,
  recordPayment,
  voidPayment,
  restorePayment,
  downloadProformaPdf,
  downloadInvoicePdf
} = require('../controllers/deliveryListController');

const router = express.Router();
const requireRole = require('../middleware/requireRole');
router.use(authMiddleware);

const idValidation = param('id').isInt({ min: 1 });

router.get('/drafts', listDrafts);
router.post('/drafts', createDraft);
router.get('/events', subscribeDeliveryListEvents);
router.get('/', listDeliveryLists);
router.get('/:id', [idValidation], getList);
router.put('/:id/draft', [
  idValidation,
  body('version').isInt({ min: 1 }),
  body('total_price_toman').optional().isInt({ min: 0 }),
  body('customer_id').optional({ nullable: true }).isInt({ min: 1 }),
  body('customer_name_snapshot').optional({ nullable: true }).isString().isLength({ max: 255 }),
  body('recipient_name').optional({ nullable: true }).isString().isLength({ max: 255 }),
  body('delivered_at').optional({ nullable: true }).isISO8601(),
  body('expected_return_at').optional({ nullable: true }).isISO8601(),
  body('night_before').optional().isBoolean(),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 5000 }),
  body('items').isArray({ max: 500 }),
  body('items.*.id').optional({ nullable: true }).isInt({ min: 1 }),
  body('items.*.product_id').optional({ nullable: true }).isInt({ min: 1 }),
  body('items.*.daily_price_toman').isInt({ min: 0 }),
  body('items.*.delivered_quantity').isInt({ min: 1 }),
  body('items.*.notes').optional({ nullable: true }).isString().isLength({ max: 1000 })
], saveDraft);
router.put('/:id/changes', [
  idValidation,
  body('version').isInt({ min: 1 }),
  body('draft').optional({ nullable: true }).isObject(),
  body('return_edits').optional().isArray({ max: 100 }),
  body('return_edits.*.id').isInt({ min: 1 }),
  body('return_edits.*.payload').isObject(),
  body('return_edits.*.payload.returned_at').isISO8601(),
  body('return_edits.*.payload.items').isArray({ min: 1, max: 500 })
], (req, res) => {
  const { validationResult } = require('express-validator');
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  if (!req.body.draft && !req.body.return_edits?.length) {
    return res.status(400).json({ message: 'هیچ تغییری برای ذخیره ارسال نشده است' });
  }
  if (req.body.draft && (!Array.isArray(req.body.draft.items)
    || !Number.isInteger(Number(req.body.draft.version)))) {
    return res.status(400).json({ message: 'اطلاعات لیست برای ذخیره معتبر نیست' });
  }
  const db = require('../db/database');
  const { createDeliveryListDraftService, DeliveryListDraftError } = require('../services/deliveryListDraftService');
  const service = createDeliveryListDraftService(db);
  try {
    const result = service.saveChanges(req.params.id, req.body, req.user.id);
    require('../services/deliveryListEventService').publish({
      action: 'LIST_UPDATED', list_id: Number(req.params.id)
    });
    return res.json(result);
  } catch (error) {
    return res.status(error instanceof DeliveryListDraftError ? error.statusCode : 500)
      .json({ message: error instanceof DeliveryListDraftError ? error.message : 'ذخیره تغییرات انجام نشد' });
  }
});
// Keep the original delete URL as a backwards-compatible alias for safe list archiving.
router.delete('/:id/draft', [idValidation], archiveList);
router.delete('/:id', [idValidation], archiveList);
router.post('/:id/restore', requireRole('MANAGER'), [idValidation], (req, res) => {
  const db = require('../db/database');
  const result = db.prepare('UPDATE delivery_lists SET archived_at = NULL, updated_at = CURRENT_TIMESTAMP, version = version + 1 WHERE id = ? AND archived_at IS NOT NULL').run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ message: 'لیست آرشیوشده پیدا نشد' });
  db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, after_json)
    VALUES (?, 'DELIVERY_LIST', ?, 'RESTORE_DELIVERY_LIST', ?)`).run(req.user.id, String(req.params.id), JSON.stringify({ archived: false }));
  return res.json({ restored: true });
});
router.post('/:id/finalize', [
  idValidation,
  body('version').isInt({ min: 1 })
], finalizeDraft);
router.post('/:id/proforma', [idValidation], prepareProforma);
router.post('/:id/returns', [
  idValidation,
  body('returned_at').isISO8601(),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 5000 }),
  body('items').isArray({ min: 1, max: 500 }),
  body('items.*.delivery_list_item_id').isInt({ min: 1 }),
  body('items.*.healthy_quantity').optional().isInt({ min: 0 }),
  body('items.*.damaged_quantity').optional().isInt({ min: 0 }),
  body('items.*.remaining_expected_return_at').optional({ nullable: true }).isISO8601(),
  body('items.*.final_charged_days').optional({ nullable: true }).isInt({ min: 1 }),
  body('items.*.day_override_reason').optional({ nullable: true }).isString().isLength({ max: 1000 }),
  body('items.*.damage_notes').optional({ nullable: true }).isString().isLength({ max: 2000 })
], recordReturn);
router.put('/:id/returns/:returnEventId', [
  idValidation,
  param('returnEventId').isInt({ min: 1 }),
  body('returned_at').isISO8601(),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 5000 }),
  body('items').isArray({ min: 1, max: 500 }),
  body('items.*.id').isInt({ min: 1 }),
  body('items.*.healthy_quantity').isInt({ min: 0 }),
  body('items.*.damaged_quantity').isInt({ min: 0 }),
  body('items.*.damage_notes').optional({ nullable: true }).isString().isLength({ max: 2000 })
], updateReturnEvent);
router.get('/:id/invoice-preview', [idValidation], getInvoicePreview);
router.post('/:id/invoice-exclusions', [
  idValidation,
  body('return_event_item_ids').isArray({ min: 1, max: 500 }),
  body('return_event_item_ids.*').isInt({ min: 1 })
], excludeInvoiceItems);
router.post('/:id/invoices', [
  idValidation,
  body('issued_at').optional().isISO8601(),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 5000 }),
  body('lines').optional().isArray({ min: 1, max: 500 }),
  body('lines.*.return_event_item_id').optional().isInt({ min: 1 }),
  body('lines.*.charged_days').optional().isInt({ min: 1 }),
  body('lines.*.unit_price_toman').optional().isInt({ min: 0 }),
  body('excluded_return_event_item_ids').optional().isArray({ max: 500 }),
  body('excluded_return_event_item_ids.*').optional().isInt({ min: 1 }),
  body('extras').optional().isArray({ max: 100 }),
  body('extras.*.type').optional().isIn(['DAMAGE', 'TRANSPORT', 'OTHER']),
  body('extras.*.description').optional().isString().isLength({ min: 1, max: 1000 }),
  body('extras.*.amount_toman').optional().isInt({ min: 1 }),
  body('discount_percent_basis_points').optional().isInt({ min: 0, max: 10000 }),
  body('discount_amount_toman').optional().isInt({ min: 0 }),
  body('rounding_adjustment_toman').optional().isInt({ max: 0 })
], issueInvoice);
router.get('/:id/invoices/:invoiceId', [
  idValidation,
  param('invoiceId').isInt({ min: 1 })
], getIssuedInvoice);
router.put('/:id/invoices/:invoiceId', [
  idValidation,
  param('invoiceId').isInt({ min: 1 }),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 5000 }),
  body('lines').isArray({ max: 500 }),
  body('lines.*.id').optional({ nullable: true }).isInt({ min: 1 }),
  body('lines.*.return_event_item_id').optional().isInt({ min: 1 }),
  body('lines.*.charged_days').isInt({ min: 1 }),
  body('lines.*.unit_price_toman').isInt({ min: 0 }),
  body('extras').optional().isArray({ max: 100 }),
  body('extras.*.type').optional().isIn(['DAMAGE', 'TRANSPORT', 'OTHER']),
  body('extras.*.description').optional().isString().isLength({ min: 1, max: 1000 }),
  body('extras.*.amount_toman').optional().isInt({ min: 1 }),
  body('discount_percent_basis_points').optional().isInt({ min: 0, max: 10000 }),
  body('discount_amount_toman').optional().isInt({ min: 0 }),
  body('rounding_adjustment_toman').optional().isInt({ max: 0 })
], updateIssuedInvoice);
router.delete('/:id/invoices/:invoiceId', [
  idValidation, param('invoiceId').isInt({ min: 1 })
], deleteIssuedInvoice);
router.post('/:id/invoices/:invoiceId/restore', requireRole('MANAGER'), [
  idValidation, param('invoiceId').isInt({ min: 1 })
], restoreIssuedInvoice);
router.patch('/:id/invoices/:invoiceId/send-status', [
  idValidation,
  param('invoiceId').isInt({ min: 1 }),
  body('send_status').isIn(['SENT', 'NOT_SENT']),
  body('channel').optional().isIn(['EITA', 'BALE', 'WHATSAPP', 'TELEGRAM', 'PRINT', 'MANUAL', 'OTHER']),
  body('recipient').optional({ nullable: true }).isString().isLength({ max: 255 }),
  body('sent_at').optional().isISO8601(),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 2000 })
], updateInvoiceSendStatus);
router.get('/:id/invoices/:invoiceId/eitaa-preview', [
  idValidation, param('invoiceId').isInt({ min: 1 }),
  query('format').optional().isIn(['TEXT', 'IMAGE']),
  query('file_format').optional().isIn(['PDF', 'PNG', 'JPEG']),
  query('salutation').optional().isIn(['MR', 'MS'])
], previewEitaaInvoice);
router.post('/:id/invoices/:invoiceId/eitaa-send', [
  idValidation, param('invoiceId').isInt({ min: 1 }), body('format').isIn(['TEXT', 'IMAGE']),
  body('file_format').optional().isIn(['PDF', 'PNG', 'JPEG']),
  body('salutation').optional().isIn(['MR', 'MS']),
  body('text').optional().isString().isLength({ min: 1, max: 3900 })
], sendEitaaInvoice);
router.post('/:id/invoices/:invoiceId/eitaa-confirm', [
  idValidation, param('invoiceId').isInt({ min: 1 }), body('delivered').isBoolean()
], confirmEitaaInvoice);
router.post('/:id/invoices/:invoiceId/eitaa-manual-confirm', [
  idValidation, param('invoiceId').isInt({ min: 1 })
], confirmManualEitaaInvoice);
router.get('/:id/settlement', [idValidation], getSettlement);
router.post('/:id/payments', [
  idValidation,
  body('invoice_id').optional({ nullable: true }).isInt({ min: 1 }),
  body('bank_account_id').optional({ nullable: true }).isInt({ min: 1 }),
  body('amount_toman').isInt({ min: 1 }),
  body('payment_method').isIn(['CASH', 'POS', 'CARD_TRANSFER', 'OTHER']),
  body('reference_number').optional({ nullable: true }).isString().isLength({ max: 255 }),
  body('paid_at').isISO8601(),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 2000 })
], recordPayment);
router.post('/:id/payments/:paymentId/void', [
  idValidation,
  param('paymentId').isInt({ min: 1 })
], voidPayment);
router.post('/:id/payments/:paymentId/restore', requireRole('MANAGER'), [
  idValidation,
  param('paymentId').isInt({ min: 1 })
], restorePayment);
router.get('/:id/proforma/pdf', [idValidation], downloadProformaPdf);
router.get('/:id/invoices/:invoiceId/pdf', [
  idValidation,
  param('invoiceId').isInt({ min: 1 })
], downloadInvoicePdf);

module.exports = router;
