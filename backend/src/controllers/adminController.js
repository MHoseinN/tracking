const { validationResult } = require('express-validator');
const db = require('../db/database');
const { AdminServiceError, createAdminService } = require('../services/adminService');
const { recordAudit } = require('../services/auditTrailService');

const adminService = createAdminService(db);
const publicAdmin = (id) => db.prepare(`SELECT id, username, first_name, last_name, display_name,
  phone, role, is_active, created_at, updated_at FROM users WHERE id = ?`).get(id);

function sendValidationErrors(req, res) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return false;
  res.status(400).json({ errors: errors.array() });
  return true;
}

function handleAdminError(error, res) {
  if (error instanceof AdminServiceError) {
    return res.status(error.statusCode).json({ message: error.message });
  }

  console.error('Admin management error:', error);
  return res.status(500).json({ message: 'Server error' });
}

function listAdmins(_req, res) {
  try {
    return res.json({ users: adminService.listInternalUsers() });
  } catch (error) {
    return handleAdminError(error, res);
  }
}

function createAdmin(req, res) {
  if (sendValidationErrors(req, res)) return undefined;
  try {
    const user = db.transaction(() => {
      const created = adminService.createAdmin(req.body);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'ADMIN', entityId: created.id,
        action: 'CREATE_ADMIN', after: created });
      return created;
    })();
    return res.status(201).json({ user });
  } catch (error) {
    return handleAdminError(error, res);
  }
}

function getAdminPerformance(req, res) {
  if (sendValidationErrors(req, res)) return undefined;
  try {
    return res.json(adminService.getUserPerformance(req.params.id, req.query));
  } catch (error) {
    return handleAdminError(error, res);
  }
}

function updateAdmin(req, res) {
  if (sendValidationErrors(req, res)) return undefined;
  try {
    const user = db.transaction(() => {
      const before = publicAdmin(req.params.id);
      const updated = adminService.updateAdmin(req.params.id, req.body);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'ADMIN', entityId: updated.id,
        action: 'UPDATE_ADMIN', before, after: updated,
        metadata: req.body.password ? { password_changed: true } : null });
      return updated;
    })();
    return res.json({ user });
  } catch (error) {
    return handleAdminError(error, res);
  }
}

function updateAdminStatus(req, res) {
  if (sendValidationErrors(req, res)) return undefined;
  try {
    const user = db.transaction(() => {
      const before = publicAdmin(req.params.id);
      const updated = adminService.setAdminStatus(req.params.id, req.body.is_active);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'ADMIN', entityId: updated.id,
        action: 'UPDATE_ADMIN_STATUS', before, after: updated });
      return updated;
    })();
    return res.json({ user });
  } catch (error) {
    return handleAdminError(error, res);
  }
}

function deleteAdmin(req, res) {
  if (sendValidationErrors(req, res)) return undefined;
  try {
    const deleted = db.transaction(() => {
      const before = publicAdmin(req.params.id);
      const result = adminService.deleteAdmin(req.params.id);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'ADMIN', entityId: result.id,
        action: 'DELETE_ADMIN', before, after: { deleted: true } });
      return result;
    })();
    return res.json({ deleted, message: 'Admin deleted successfully' });
  } catch (error) {
    return handleAdminError(error, res);
  }
}

function restoreAdmin(req, res) {
  if (sendValidationErrors(req, res)) return undefined;
  try {
    const user = db.transaction(() => {
      const log = db.prepare(`SELECT before_json FROM audit_logs WHERE entity_type = 'ADMIN'
        AND entity_id = ? AND action = 'DELETE_ADMIN' ORDER BY id DESC LIMIT 1`).get(String(req.params.id));
      const before = log?.before_json ? JSON.parse(log.before_json) : null;
      if (!before) throw new AdminServiceError('No deletion snapshot found', 409);
      const restored = adminService.restoreAdmin(req.params.id, before.username, before.is_active);
      recordAudit(db, { actorUserId: req.user.id, entityType: 'ADMIN', entityId: restored.id,
        action: 'RESTORE_ADMIN', before: { deleted: true }, after: restored });
      return restored;
    })();
    return res.json({ user });
  } catch (error) { return handleAdminError(error, res); }
}

module.exports = {
  listAdmins,
  getAdminPerformance,
  createAdmin,
  updateAdmin,
  updateAdminStatus,
  deleteAdmin,
  restoreAdmin
};
