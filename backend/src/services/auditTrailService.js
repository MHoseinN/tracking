function recordAudit(db, { actorUserId, entityType, entityId, action, before = null, after = null, metadata = null }) {
  // Some isolated service tests deliberately use a minimal schema without audit_logs.
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'audit_logs'").get()) return;
  db.prepare(`INSERT INTO audit_logs
    (actor_user_id, entity_type, entity_id, action, before_json, after_json, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    actorUserId || null, entityType, String(entityId), action,
    before === null ? null : JSON.stringify(before),
    after === null ? null : JSON.stringify(after),
    metadata === null ? null : JSON.stringify(metadata)
  );
}

module.exports = { recordAudit };
