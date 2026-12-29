const { validationResult } = require('express-validator');
const db = require('../db/database');
const {
  ProductCatalogError,
  createProductCatalogService
} = require('../services/productCatalogService');
const { createProductPriceVersionPdfService } = require('../services/productPriceVersionPdfService');
const { recordAudit } = require('../services/auditTrailService');

const catalogService = createProductCatalogService(db);
const priceVersionPdfService = createProductPriceVersionPdfService(db, catalogService);

function hasValidationErrors(req, res) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return false;
  res.status(400).json({ errors: errors.array() });
  return true;
}

function handleError(error, res) {
  if (error instanceof ProductCatalogError) {
    return res.status(error.statusCode).json({ message: error.message });
  }
  console.error('Product catalog error:', error);
  return res.status(500).json({ message: 'Server error' });
}

function getCatalog(_req, res) {
  try {
    return res.json(catalogService.getCatalog());
  } catch (error) {
    return handleError(error, res);
  }
}

function createCategory(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const category = db.transaction(() => {
      const created = catalogService.createCategory(req.body);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'PRODUCT_CATEGORY', entityId: created.id,
        action: 'CREATE_PRODUCT_CATEGORY', after: created });
      return created;
    })();
    return res.status(201).json(category);
  } catch (error) {
    return handleError(error, res);
  }
}

function updateCategory(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const category = db.transaction(() => {
      const before = db.prepare('SELECT * FROM product_categories WHERE id = ?').get(req.params.id);
      const updated = catalogService.updateCategory(req.params.id, req.body);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'PRODUCT_CATEGORY', entityId: updated.id,
        action: 'UPDATE_PRODUCT_CATEGORY', before, after: updated });
      return updated;
    })();
    return res.json(category);
  } catch (error) {
    return handleError(error, res);
  }
}

function deleteCategory(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const deleted = db.transaction(() => {
      const before = db.prepare('SELECT * FROM product_categories WHERE id = ?').get(req.params.id);
      const result = catalogService.deleteCategory(req.params.id);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'PRODUCT_CATEGORY', entityId: result.id,
        action: 'DELETE_PRODUCT_CATEGORY', before, after: { deleted: true } });
      return result;
    })();
    return res.json(deleted);
  } catch (error) {
    return handleError(error, res);
  }
}

function restoreCategory(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const category = db.transaction(() => {
      const log = db.prepare(`SELECT before_json FROM audit_logs WHERE entity_type = 'PRODUCT_CATEGORY'
        AND entity_id = ? AND action = 'DELETE_PRODUCT_CATEGORY' ORDER BY id DESC LIMIT 1`).get(String(req.params.id));
      const before = log?.before_json ? JSON.parse(log.before_json) : null;
      if (!before) throw new ProductCatalogError('No deletion snapshot found', 409);
      const restored = catalogService.restoreCategory(req.params.id, Boolean(before.is_active));
      recordAudit(db, { actorUserId: req.user.id, entityType: 'PRODUCT_CATEGORY', entityId: restored.id,
        action: 'RESTORE_PRODUCT_CATEGORY', before: { deleted: true }, after: restored });
      return restored;
    })();
    return res.json(category);
  } catch (error) { return handleError(error, res); }
}

function createProduct(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const product = db.transaction(() => {
      const created = catalogService.createProduct(req.body, req.user.id);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'PRODUCT', entityId: created.id,
        action: 'CREATE_PRODUCT', after: created });
      return created;
    })();
    return res.status(201).json(product);
  } catch (error) {
    return handleError(error, res);
  }
}

function updateProduct(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const product = db.transaction(() => {
      const before = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
      const updated = catalogService.updateProduct(req.params.id, req.body, req.user.id);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'PRODUCT', entityId: updated.id,
        action: 'UPDATE_PRODUCT', before, after: updated });
      return updated;
    })();
    return res.json(product);
  } catch (error) {
    return handleError(error, res);
  }
}

function updateProducts(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = db.transaction(() => {
      const before = new Map(req.body.items.map((item) => [Number(item.id),
        db.prepare('SELECT * FROM products WHERE id = ?').get(item.id)]));
      const updated = catalogService.updateProducts(req.body.items, req.user.id);
      for (const product of updated.products) recordAudit(db, { actorUserId: req.user.id,
        entityType: 'PRODUCT', entityId: product.id, action: 'UPDATE_PRODUCT', before: before.get(product.id), after: product });
      return updated;
    })();
    return res.json(result);
  } catch (error) {
    return handleError(error, res);
  }
}

function deleteProduct(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const deleted = db.transaction(() => {
      const before = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
      const result = catalogService.deleteProduct(req.params.id);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'PRODUCT', entityId: result.id,
        action: 'DELETE_PRODUCT', before, after: { deleted: true } });
      return result;
    })();
    return res.json(deleted);
  } catch (error) {
    return handleError(error, res);
  }
}

function restoreProduct(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const product = db.transaction(() => {
      const log = db.prepare(`SELECT before_json FROM audit_logs WHERE entity_type = 'PRODUCT'
        AND entity_id = ? AND action = 'DELETE_PRODUCT' ORDER BY id DESC LIMIT 1`).get(String(req.params.id));
      const before = log?.before_json ? JSON.parse(log.before_json) : null;
      if (!before) throw new ProductCatalogError('No deletion snapshot found', 409);
      const restored = catalogService.restoreProduct(req.params.id, Boolean(before.is_active));
      recordAudit(db, { actorUserId: req.user.id, entityType: 'PRODUCT', entityId: restored.id,
        action: 'RESTORE_PRODUCT', before: { deleted: true }, after: restored });
      return restored;
    })();
    return res.json(product);
  } catch (error) { return handleError(error, res); }
}

function getPriceHistory(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    return res.json({ history: catalogService.getPriceHistory(req.params.id) });
  } catch (error) {
    return handleError(error, res);
  }
}

function listPriceVersions(_req, res) {
  try {
    return res.json({ versions: catalogService.listPriceVersions() });
  } catch (error) {
    return handleError(error, res);
  }
}

function getPriceVersion(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    return res.json(catalogService.getPriceVersion(req.params.versionId));
  } catch (error) {
    return handleError(error, res);
  }
}

function createPriceVersion(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const version = db.transaction(() => {
      const created = catalogService.createPriceVersion(req.body, req.user.id);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'PRICE_VERSION', entityId: created.id,
        action: 'CREATE_PRICE_VERSION', after: { id: created.id, version_number: created.version_number,
          product_count: created.product_count } });
      return created;
    })();
    return res.status(201).json(version);
  } catch (error) {
    return handleError(error, res);
  }
}

async function downloadPriceVersionPdf(req, res) {
  if (hasValidationErrors(req, res)) return undefined;
  try {
    const result = await priceVersionPdfService.generate(req.params.versionId);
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
  } catch (error) {
    return handleError(error, res);
  }
}

module.exports = {
  getCatalog,
  createCategory,
  updateCategory,
  deleteCategory,
  restoreCategory,
  createProduct,
  updateProduct,
  updateProducts,
  deleteProduct,
  restoreProduct,
  getPriceHistory,
  listPriceVersions,
  getPriceVersion,
  createPriceVersion,
  downloadPriceVersionPdf
};
