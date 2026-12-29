const { validationResult } = require('express-validator');
const crypto = require('crypto');
const db = require('../db/database');
const {
  DeliveryListDraftError,
  createDeliveryListDraftService
} = require('../services/deliveryListDraftService');
const { createDeliveryInvoiceService } = require('../services/deliveryInvoiceService');
const { createDeliverySettlementService } = require('../services/deliverySettlementService');
const { createInvoicePdfService } = require('../services/invoicePdfService');
const { createEitaaInvoiceService } = require('../services/eitaaInvoiceService');
const deliveryListEvents = require('../services/deliveryListEventService');

const draftService = createDeliveryListDraftService(db);
const invoiceService = createDeliveryInvoiceService(db);
const settlementService = createDeliverySettlementService(db);
const invoicePdfService = createInvoicePdfService(db);
const eitaaInvoiceService = createEitaaInvoiceService(db);

function hasValidationErrors(req, res) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return false;
  res.status(400).json({ errors: errors.array() });
  return true;
}

function handleError(error, res) {
  if (error instanceof DeliveryListDraftError) {
    return res.status(error.statusCode).json({ message: error.message });
  }
  console.error('Delivery list draft error:', error);
  return res.status(500).json({ message: 'Server error' });
}

function listDrafts(_req, res) {
  try { return res.json({ drafts: draftService.listDrafts() }); }
  catch (error) { return handleError(error, res); }
}

function listDeliveryLists(req, res) {
  try {
    const lists = draftService.listDeliveryLists();
    const etag = `"${crypto.createHash('sha1').update(JSON.stringify(lists)).digest('base64url')}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, no-cache');
    if (req.headers['if-none-match'] === etag) return res.status(304).end();
    return res.json({ lists });
  }
  catch (error) { return handleError(error, res); }
}

function subscribeDeliveryListEvents(req, res) {
  return deliveryListEvents.subscribe(req, res);
}

function getList(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try { return res.json(draftService.getList(req.params.id)); }
  catch (error) { return handleError(error, res); }
}

function finalizeDraft(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = draftService.finalizeDraft(req.params.id, req.body.version, req.user.id);
    deliveryListEvents.publish({ action: 'FINALIZED', list_id: Number(req.params.id) });
    return res.json(result);
  }
  catch (error) { return handleError(error, res); }
}

function prepareProforma(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = draftService.prepareProforma(req.params.id, req.user.id);
    deliveryListEvents.publish({ action: 'PROFORMA_PREPARED', list_id: Number(req.params.id) });
    return res.json(result);
  } catch (error) { return handleError(error, res); }
}

function recordReturn(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = draftService.recordReturn(req.params.id, req.body, req.user.id);
    deliveryListEvents.publish({ action: 'RETURN_RECORDED', list_id: Number(req.params.id) });
    return res.status(201).json(result);
  }
  catch (error) { return handleError(error, res); }
}

function updateReturnEvent(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = draftService.updateReturnEvent(req.params.id, req.params.returnEventId, req.body, req.user.id);
    deliveryListEvents.publish({ action: 'RETURN_UPDATED', list_id: Number(req.params.id) });
    return res.json(result);
  }
  catch (error) { return handleError(error, res); }
}

function getInvoicePreview(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try { return res.json(invoiceService.getPreview(req.params.id)); }
  catch (error) { return handleError(error, res); }
}

function excludeInvoiceItems(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = invoiceService.excludeReturnItems(req.params.id, req.body.return_event_item_ids, req.user.id);
    deliveryListEvents.publish({ action: 'INVOICE_ITEMS_EXCLUDED', list_id: Number(req.params.id) });
    return res.json({ ...result, list: draftService.getList(req.params.id) });
  } catch (error) { return handleError(error, res); }
}

function issueInvoice(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const invoice = invoiceService.issueInvoice(req.params.id, req.body, req.user.id);
    deliveryListEvents.publish({ action: 'INVOICE_ISSUED', list_id: Number(req.params.id) });
    return res.status(201).json({ invoice, list: draftService.getList(req.params.id) });
  } catch (error) { return handleError(error, res); }
}

function getIssuedInvoice(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try { return res.json(invoiceService.getInvoice(req.params.id, req.params.invoiceId)); }
  catch (error) { return handleError(error, res); }
}

function updateIssuedInvoice(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const invoice = invoiceService.updateInvoice(
      req.params.id,
      req.params.invoiceId,
      req.body,
      req.user.id
    );
    deliveryListEvents.publish({ action: 'INVOICE_UPDATED', list_id: Number(req.params.id) });
    return res.json({ invoice, list: draftService.getList(req.params.id) });
  } catch (error) { return handleError(error, res); }
}

function deleteIssuedInvoice(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = invoiceService.deleteInvoice(req.params.id, req.params.invoiceId, req.user.id);
    deliveryListEvents.publish({ action: 'INVOICE_DELETED', list_id: Number(req.params.id) });
    return res.json({ ...result, list: draftService.getList(req.params.id) });
  } catch (error) { return handleError(error, res); }
}

function restoreIssuedInvoice(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = invoiceService.restoreInvoice(req.params.id, req.params.invoiceId, req.user.id);
    deliveryListEvents.publish({ action: 'INVOICE_RESTORED', list_id: Number(req.params.id) });
    return res.json(result);
  } catch (error) { return handleError(error, res); }
}

function updateInvoiceSendStatus(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const invoice = invoiceService.updateSendStatus(
      req.params.id,
      req.params.invoiceId,
      req.body,
      req.user.id
    );
    require('../routes/damagedAssetRoutes').syncInvoiceAssets(Number(req.params.invoiceId));
    deliveryListEvents.publish({ action: 'INVOICE_SEND_UPDATED', list_id: Number(req.params.id) });
    return res.json({ invoice, list: draftService.getList(req.params.id) });
  } catch (error) { return handleError(error, res); }
}

async function previewEitaaInvoice(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const preview = eitaaInvoiceService.preview(req.params.id, req.params.invoiceId, req.query.salutation);
    if (req.query.format === 'IMAGE') {
      const file = await eitaaInvoiceService.invoiceFile(req.params.id, req.params.invoiceId, req.query.file_format || 'PDF');
      preview.file_base64 = file.buffer.toString('base64');
      preview.file_mime = file.mime;
      preview.file_name = file.filename;
      if (file.mime === 'application/pdf') preview.pdf_base64 = preview.file_base64;
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.json(preview);
  } catch (error) { return handleError(error, res); }
}

async function sendEitaaInvoice(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    return res.json(await eitaaInvoiceService.send(req.params.id, req.params.invoiceId, req.body.format, req.user.id, req.body.salutation, req.body.text, req.body.file_format || 'PDF'));
  } catch (error) { return handleError(error, res); }
}

function confirmEitaaInvoice(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = eitaaInvoiceService.confirm(req.params.id, req.params.invoiceId, req.body.delivered, req.user.id);
    require('../routes/damagedAssetRoutes').syncInvoiceAssets(Number(req.params.invoiceId));
    deliveryListEvents.publish({ action: 'INVOICE_SEND_UPDATED', list_id: Number(req.params.id) });
    return res.json({ ...result, list: draftService.getList(req.params.id) });
  } catch (error) { return handleError(error, res); }
}

function confirmManualEitaaInvoice(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = eitaaInvoiceService.confirmManual(req.params.id, req.params.invoiceId, req.user.id);
    deliveryListEvents.publish({ action: 'INVOICE_ISSUED_IN_EITAA', list_id: Number(req.params.id) });
    return res.json({ ...result, list: draftService.getList(req.params.id) });
  } catch (error) { return handleError(error, res); }
}

function getSettlement(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try { return res.json(settlementService.getSummary(req.params.id)); }
  catch (error) { return handleError(error, res); }
}

function recordPayment(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = settlementService.recordPayment(req.params.id, req.body, req.user.id);
    deliveryListEvents.publish({ action: 'PAYMENT_RECORDED', list_id: Number(req.params.id) });
    return res.status(201).json(result);
  }
  catch (error) { return handleError(error, res); }
}

function voidPayment(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = settlementService.voidPayment(req.params.id, req.params.paymentId, req.user.id);
    deliveryListEvents.publish({ action: 'PAYMENT_VOIDED', list_id: Number(req.params.id) });
    return res.json(result);
  }
  catch (error) { return handleError(error, res); }
}

function restorePayment(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = settlementService.restorePayment(req.params.id, req.params.paymentId, req.user.id);
    deliveryListEvents.publish({ action: 'PAYMENT_RESTORED', list_id: Number(req.params.id) });
    return res.json(result);
  } catch (error) { return handleError(error, res); }
}

async function downloadInvoicePdf(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = await invoicePdfService.generate(req.params.id, req.params.invoiceId);

    if (req.query.transport === 'base64') {
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        filename: result.filename,
        content_type: 'application/pdf',
        data_base64: result.buffer.toString('base64')
      });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.setHeader('Content-Length', result.buffer.length);
    return res.send(result.buffer);
  } catch (error) { return handleError(error, res); }
}

async function downloadProformaPdf(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = await invoicePdfService.generateProforma(req.params.id);

    if (req.query.transport === 'base64') {
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        filename: result.filename,
        content_type: 'application/pdf',
        data_base64: result.buffer.toString('base64')
      });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.setHeader('Content-Length', result.buffer.length);
    return res.send(result.buffer);
  } catch (error) { return handleError(error, res); }
}

function createDraft(req, res) {
  try {
    const result = draftService.createDraft(req.user.id);
    deliveryListEvents.publish({ action: 'DRAFT_CREATED', list_id: Number(result.id) });
    return res.status(201).json(result);
  }
  catch (error) { return handleError(error, res); }
}

function saveDraft(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = draftService.saveDraft(req.params.id, req.body, req.user.id);
    deliveryListEvents.publish({ action: 'LIST_UPDATED', list_id: Number(req.params.id) });
    return res.json(result);
  }
  catch (error) { return handleError(error, res); }
}

function deleteDraft(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try { return res.json(draftService.deleteDraft(req.params.id)); }
  catch (error) { return handleError(error, res); }
}

function archiveList(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = draftService.archiveList(req.params.id, req.user.id);
    deliveryListEvents.publish({ action: 'LIST_ARCHIVED', list_id: Number(req.params.id) });
    return res.json(result);
  }
  catch (error) { return handleError(error, res); }
}

module.exports = {
  listDeliveryLists,
  subscribeDeliveryListEvents,
  listDrafts,
  getList,
  createDraft,
  saveDraft,
  deleteDraft,
  archiveList,
  finalizeDraft,
  prepareProforma,
  recordReturn,
  updateReturnEvent,
  getInvoicePreview,
  issueInvoice,
  excludeInvoiceItems,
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
};
