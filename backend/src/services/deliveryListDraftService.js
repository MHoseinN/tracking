const { nextDeliveryListNumber } = require('./workflowNumberingService');
const { toPersianDigits } = require('../utils/persianDigits');

class DeliveryListDraftError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'DeliveryListDraftError';
    this.statusCode = statusCode;
  }
}

function nullableText(value) {
  const normalized = String(value || '').trim();
  return normalized || null;
}

function nullableId(value) {
  if (value === null || value === undefined || value === '') return null;
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) {
    throw new DeliveryListDraftError('شناسه نامعتبر است');
  }
  return id;
}

function serializeDraft(row) {
  return row ? { ...row, night_before: Boolean(row.night_before) } : row;
}

function parseJson(value, fallback) {
  try { return value ? JSON.parse(value) : fallback; }
  catch (_error) { return fallback; }
}

function applyIssuedInvoiceTotal(db, listId, targetTotal) {
  const invoices = db.prepare(`
    SELECT id, final_amount_toman
    FROM invoices
    WHERE delivery_list_id = ? AND status = 'ISSUED' AND deleted_at IS NULL
    ORDER BY issued_at DESC, id DESC
  `).all(listId);
  if (!invoices.length) return null;

  const previousTotal = invoices.reduce((sum, invoice) => sum + Number(invoice.final_amount_toman || 0), 0);
  let difference = targetTotal - previousTotal;
  if (difference === 0) return { previousTotal, targetTotal, changed: false };
  const settled = db.prepare(`SELECT 1 FROM invoices
    WHERE delivery_list_id = ? AND status = 'ISSUED' AND deleted_at IS NULL
      AND (settlement_status = 'PAID' OR (final_amount_toman > 0 AND
        (SELECT COALESCE(SUM(amount_toman), 0) FROM payments
         WHERE invoice_id = invoices.id AND voided_at IS NULL) >= final_amount_toman))
    LIMIT 1`).get(listId);
  if (settled) throw new DeliveryListDraftError('فاکتور تسویه‌شده قابل تغییر نیست', 409);

  const insertAdjustment = db.prepare(`
    INSERT INTO invoice_adjustments (
      invoice_id, adjustment_type, description, percent_basis_points,
      amount_toman, sort_order, created_at, updated_at
    ) VALUES (?, ?, 'اصلاح مجموع قیمت از ویرایش لیست', NULL, ?, 9999, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `);
  const applyDifference = (invoice, amount) => {
    const increase = amount > 0 ? amount : 0;
    const discount = amount < 0 ? Math.abs(amount) : 0;
    db.prepare(`
      UPDATE invoices
      SET price = final_amount_toman + ?,
          final_amount_toman = final_amount_toman + ?,
          extra_charges_toman = extra_charges_toman + ?,
          discount_amount_toman = discount_amount_toman + ?,
          send_status = 'NOT_SENT', eitaa_issued_at = NULL, updated_at = CURRENT_TIMESTAMP,
          version = version + 1
      WHERE id = ?
    `).run(amount, amount, increase, discount, invoice.id);
    insertAdjustment.run(invoice.id, amount > 0 ? 'OTHER' : 'DISCOUNT_AMOUNT', amount);
  };

  if (difference > 0) {
    applyDifference(invoices[0], difference);
  } else {
    let reductionRemaining = Math.abs(difference);
    invoices.forEach((invoice) => {
      if (reductionRemaining <= 0) return;
      const reduction = Math.min(Number(invoice.final_amount_toman || 0), reductionRemaining);
      if (reduction > 0) applyDifference(invoice, -reduction);
      reductionRemaining -= reduction;
    });
  }

  const paidTotal = Number(db.prepare(`
    SELECT COALESCE(SUM(amount_toman), 0) AS total
    FROM payments WHERE delivery_list_id = ? AND voided_at IS NULL
  `).get(listId).total) || 0;
  const list = db.prepare('SELECT invoice_status FROM delivery_lists WHERE id = ?').get(listId);
  const settlementStatus = paidTotal === 0
    ? 'UNPAID'
    : list.invoice_status === 'ISSUED' && targetTotal > 0 && paidTotal >= targetTotal
      ? 'PAID'
      : 'PARTIAL';
  db.prepare(`
    UPDATE invoices
    SET settlement_status = ?, updated_at = CURRENT_TIMESTAMP
    WHERE delivery_list_id = ? AND status = 'ISSUED' AND deleted_at IS NULL
  `).run(settlementStatus, listId);
  db.prepare(`
    UPDATE delivery_lists
    SET invoice_send_status = 'NOT_SENT', settlement_status = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(settlementStatus, listId);
  return { previousTotal, targetTotal, changed: true };
}

function recalculateReturnedDays(db, listId, deliveredAt, nightBefore, actorUserId) {
  const rows = db.prepare(`
    SELECT return_event_items.id, return_event_items.system_calculated_days,
           return_event_items.final_charged_days, return_event_items.day_override_reason,
           delivery_list_items.delivered_at AS item_delivered_at,
           return_events.returned_at, invoice_lines.id AS invoice_line_id,
           invoice_lines.invoice_id, invoice_lines.quantity,
           invoice_lines.billing_from_at,
           invoice_lines.charged_days AS invoice_charged_days,
           invoice_lines.unit_price_toman,
           invoices.settlement_status AS invoice_settlement_status,
           invoices.final_amount_toman AS invoice_final_amount_toman,
           (SELECT COALESCE(SUM(payments.amount_toman), 0) FROM payments
             WHERE payments.invoice_id = invoice_lines.invoice_id
               AND payments.voided_at IS NULL) AS directly_paid_toman
    FROM return_event_items
    JOIN return_events ON return_events.id = return_event_items.return_event_id
      AND return_events.deleted_at IS NULL
    JOIN delivery_list_items ON delivery_list_items.id = return_event_items.delivery_list_item_id
      AND delivery_list_items.deleted_at IS NULL
    LEFT JOIN invoice_lines ON invoice_lines.return_event_item_id = return_event_items.id
      AND invoice_lines.line_type = 'RENTAL' AND invoice_lines.deleted_at IS NULL
    LEFT JOIN invoices ON invoices.id = invoice_lines.invoice_id AND invoices.deleted_at IS NULL
    WHERE delivery_list_items.delivery_list_id = ? AND return_event_items.deleted_at IS NULL
  `).all(listId);
  if (!rows.length) return;
  const cutoffMinutes = db.prepare('SELECT billing_cutoff_minutes_snapshot FROM delivery_lists WHERE id = ?').get(listId).billing_cutoff_minutes_snapshot;
  const changedInvoiceIds = new Set();
  const updateReturn = db.prepare(`UPDATE return_event_items
    SET system_calculated_days = ?, final_charged_days = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?`);
  const updateLine = db.prepare(`UPDATE invoice_lines
    SET billing_from_at = ?, charged_days = ?, line_total_toman = ?,
        updated_at = CURRENT_TIMESTAMP WHERE id = ?`);
  rows.forEach((row) => {
    const effectiveDeliveredAt = row.item_delivered_at || deliveredAt;
    const systemDays = calculateChargedDays({ deliveredAt: effectiveDeliveredAt, returnedAt: row.returned_at, cutoffMinutes, nightBefore });
    const finalDays = row.day_override_reason ? Number(row.final_charged_days) : systemDays;
    if (systemDays !== Number(row.system_calculated_days) || finalDays !== Number(row.final_charged_days)) {
      updateReturn.run(systemDays, finalDays, row.id);
    }
    // A separately edited invoice day count is an explicit billing override.
    if (row.invoice_line_id) {
      const invoiceDays = Number(row.invoice_charged_days) === Number(row.final_charged_days)
        ? finalDays : Number(row.invoice_charged_days);
      if (invoiceDays !== Number(row.invoice_charged_days) || effectiveDeliveredAt !== row.billing_from_at) {
        if (row.invoice_settlement_status === 'PAID'
          || (Number(row.invoice_final_amount_toman) > 0
            && Number(row.directly_paid_toman) >= Number(row.invoice_final_amount_toman))) {
          throw new DeliveryListDraftError('ابتدا باید تسویه فاکتور باطل شود؛ فاکتور تسویه‌شده قابل تغییر نیست', 409);
        }
        updateLine.run(effectiveDeliveredAt, invoiceDays,
          Number(row.quantity) * invoiceDays * Number(row.unit_price_toman), row.invoice_line_id);
        changedInvoiceIds.add(Number(row.invoice_id));
      }
    }
  });
  const invoice = db.prepare(`SELECT id, invoice_number, subtotal_toman, extra_charges_toman,
    discount_percent_basis_points, discount_amount_toman, rounding_adjustment_toman, final_amount_toman
    FROM invoices WHERE id = ? AND status = 'ISSUED' AND deleted_at IS NULL`);
  changedInvoiceIds.forEach((invoiceId) => {
    const current = invoice.get(invoiceId);
    if (!current) return;
    const subtotal = Number(db.prepare(`SELECT COALESCE(SUM(line_total_toman), 0) AS total
      FROM invoice_lines WHERE invoice_id = ? AND deleted_at IS NULL`).get(invoiceId).total);
    const oldGross = Number(current.subtotal_toman) + Number(current.extra_charges_toman);
    const gross = subtotal + Number(current.extra_charges_toman);
    const oldPercent = Math.floor(oldGross * Number(current.discount_percent_basis_points) / 10000);
    const percent = Math.floor(gross * Number(current.discount_percent_basis_points) / 10000);
    const fixedDiscount = Number(current.discount_amount_toman) - oldPercent;
    const discount = percent + fixedDiscount;
    const finalAmount = gross - discount + Number(current.rounding_adjustment_toman);
    if (discount > gross || finalAmount < 0) {
      throw new DeliveryListDraftError('با تغییر شب قبل، تخفیف فاکتور از مبلغ آن بیشتر می‌شود؛ ابتدا تخفیف فاکتور را اصلاح کنید', 409);
    }
    db.prepare(`UPDATE invoices SET subtotal_toman = ?, discount_amount_toman = ?,
      final_amount_toman = ?, price = ?, send_status = 'NOT_SENT', eitaa_issued_at = NULL,
      updated_at = CURRENT_TIMESTAMP, version = version + 1 WHERE id = ?`)
      .run(subtotal, discount, finalAmount, finalAmount, invoiceId);
    db.prepare(`UPDATE invoice_adjustments SET amount_toman = ?, updated_at = CURRENT_TIMESTAMP
      WHERE invoice_id = ? AND adjustment_type = 'DISCOUNT_PERCENT' AND deleted_at IS NULL`)
      .run(-percent, invoiceId);
    db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, before_json, after_json, metadata_json)
      VALUES (?, 'INVOICE', ?, 'RECALCULATE_NIGHT_BEFORE', ?, ?, ?)`)
      .run(actorUserId, String(invoiceId),
        JSON.stringify({ subtotal_toman: current.subtotal_toman, final_amount_toman: current.final_amount_toman }),
        JSON.stringify({ subtotal_toman: subtotal, final_amount_toman: finalAmount }),
        JSON.stringify({ delivery_list_id: Number(listId) }));
  });
  if (changedInvoiceIds.size) {
    require('./deliverySettlementService').recalculateSettlementStatus(db, listId);
    require('./deliveryInvoiceService').recalculateInvoiceSendStatus(db, listId);
  }
}

const DAY_IN_MS = 24 * 60 * 60 * 1000;

function addCalendarDays(dateText, days) {
  const match = String(dateText || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new DeliveryListDraftError('تاریخ نامعتبر است');
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function calculateChargedDays({ deliveredAt, returnedAt, cutoffMinutes = 660, nightBefore = false }) {
  const deliveredTime = Date.parse(deliveredAt);
  const returnedTime = Date.parse(returnedAt);
  if (!Number.isFinite(deliveredTime) || !Number.isFinite(returnedTime)) {
    throw new DeliveryListDraftError('زمان تحویل یا برگشت نامعتبر است');
  }
  if (returnedTime < deliveredTime) {
    throw new DeliveryListDraftError('زمان برگشت نمی‌تواند قبل از زمان تحویل باشد');
  }
  const cutoff = Number(cutoffMinutes);
  if (!Number.isInteger(cutoff) || cutoff < 0 || cutoff > 1439) {
    throw new DeliveryListDraftError('ساعت مرزی محاسبه نامعتبر است');
  }

  const deliveryDate = String(deliveredAt).slice(0, 10);
  const billingStartDate = addCalendarDays(deliveryDate, nightBefore ? 1 : 0);
  const firstBoundaryDate = addCalendarDays(billingStartDate, 1);
  const hours = String(Math.floor(cutoff / 60)).padStart(2, '0');
  const minutes = String(cutoff % 60).padStart(2, '0');
  const firstBoundary = Date.parse(`${firstBoundaryDate}T${hours}:${minutes}:00+03:30`);

  if (returnedTime <= firstBoundary) return 1;
  return 1 + Math.ceil((returnedTime - firstBoundary) / DAY_IN_MS);
}

function estimateListTotal({ delivered_at, expected_return_at, billing_cutoff_minutes_snapshot,
  night_before, daily_total_toman }) {
  const dailyTotal = Math.max(0, Number(daily_total_toman) || 0);
  if (!delivered_at || !expected_return_at) return dailyTotal;
  try {
    return dailyTotal * calculateChargedDays({
      deliveredAt: delivered_at,
      returnedAt: expected_return_at,
      cutoffMinutes: billing_cutoff_minutes_snapshot,
      nightBefore: Boolean(night_before)
    });
  } catch (_error) {
    return dailyTotal;
  }
}

function createDeliveryListDraftService(db) {
  const draftColumns = `
    SELECT delivery_lists.*,
           COALESCE(customers.name, delivery_lists.customer_name_snapshot) AS customer_name,
           COALESCE(users.display_name, users.username) AS created_by_name,
           COALESCE(delivery_user.display_name, delivery_user.username) AS delivered_by_name
    FROM delivery_lists
    LEFT JOIN customers ON customers.id = delivery_lists.customer_id
    JOIN users ON users.id = delivery_lists.created_by_user_id
    LEFT JOIN users delivery_user ON delivery_user.id = delivery_lists.delivered_by_user_id
  `;

  function getListRow(id) {
    const list = db.prepare(`
      ${draftColumns}
      WHERE delivery_lists.id = ? AND delivery_lists.archived_at IS NULL
    `).get(id);
    if (!list) throw new DeliveryListDraftError('لیست پیدا نشد', 404);
    return list;
  }

  function getDraftRow(id) {
    const draft = getListRow(id);
    if (draft.status !== 'DRAFT') {
      throw new DeliveryListDraftError('این لیست دیگر پیش‌نویس نیست', 409);
    }
    return draft;
  }

  function getList(id) {
    const list = serializeDraft(getListRow(id));
    const items = db.prepare(`
      SELECT delivery_list_items.id, delivery_list_items.delivery_list_id,
             delivery_list_items.product_id, delivery_list_items.product_name_snapshot,
             delivery_list_items.daily_price_toman, delivery_list_items.delivered_quantity,
             delivery_list_items.delivered_at,
             delivery_list_items.remaining_expected_return_at,
             delivery_list_items.notes, delivery_list_items.created_at, delivery_list_items.updated_at,
             COALESCE(SUM(return_event_items.healthy_quantity), 0) AS healthy_returned_quantity,
             COALESCE(SUM(return_event_items.damaged_quantity), 0) AS damaged_quantity,
             COALESCE(SUM((return_event_items.healthy_quantity + return_event_items.damaged_quantity)
               * return_event_items.final_charged_days), 0) AS billed_item_days,
             MIN(return_event_items.final_charged_days) AS minimum_charged_days,
             MAX(return_event_items.final_charged_days) AS maximum_charged_days,
             delivery_list_items.delivered_quantity - COALESCE(SUM(
               return_event_items.healthy_quantity + return_event_items.damaged_quantity
             ), 0) AS remaining_quantity,
             COALESCE(SUM(CASE
               WHEN return_event_items.issue_resolved_at IS NULL
                AND return_event_items.damaged_quantity > 0
               THEN return_event_items.damaged_quantity
               ELSE 0 END), 0) AS unresolved_issue_quantity
      FROM delivery_list_items
      LEFT JOIN return_event_items
        ON return_event_items.delivery_list_item_id = delivery_list_items.id
       AND return_event_items.deleted_at IS NULL
      WHERE delivery_list_items.delivery_list_id = ? AND delivery_list_items.deleted_at IS NULL
      GROUP BY delivery_list_items.id
      ORDER BY delivery_list_items.id
    `).all(id).map((item) => ({
      ...item,
      item_status: item.unresolved_issue_quantity > 0
        ? 'DAMAGE'
        : item.remaining_quantity === item.delivered_quantity
          ? 'DELIVERED'
          : item.remaining_quantity > 0
            ? 'REMAINING'
            : 'RETURNED'
    }));
    const returnRows = db.prepare(`
      SELECT return_events.id AS return_event_id, return_events.returned_at,
             return_events.notes AS event_notes, return_events.created_at,
             COALESCE(users.display_name, users.username) AS received_by_name,
             return_event_items.id AS return_item_id,
             return_event_items.delivery_list_item_id,
             delivery_list_items.product_name_snapshot,
             return_event_items.healthy_quantity,
             return_event_items.damaged_quantity,
             return_event_items.system_calculated_days,
             return_event_items.final_charged_days,
             return_event_items.day_override_reason,
             return_event_items.damage_notes,
             return_event_items.issue_resolved_at,
             return_event_items.invoice_excluded_at,
             (SELECT invoice_lines.invoice_id
                FROM invoice_lines
               WHERE invoice_lines.return_event_item_id = return_event_items.id
                 AND invoice_lines.line_type = 'RENTAL'
                 AND invoice_lines.deleted_at IS NULL
               LIMIT 1) AS rental_invoice_id
      FROM return_events
      JOIN users ON users.id = return_events.received_by_user_id
      JOIN return_event_items
        ON return_event_items.return_event_id = return_events.id
       AND return_event_items.deleted_at IS NULL
      JOIN delivery_list_items ON delivery_list_items.id = return_event_items.delivery_list_item_id
      WHERE return_events.delivery_list_id = ? AND return_events.deleted_at IS NULL
      ORDER BY return_events.returned_at DESC, return_events.id DESC, return_event_items.id
    `).all(id);
    const returnEventsById = new Map();
    returnRows.forEach((row) => {
      if (!returnEventsById.has(row.return_event_id)) {
        returnEventsById.set(row.return_event_id, {
          id: row.return_event_id,
          returned_at: row.returned_at,
          notes: row.event_notes,
          created_at: row.created_at,
          received_by_name: row.received_by_name,
          items: []
        });
      }
      returnEventsById.get(row.return_event_id).items.push({
        id: row.return_item_id,
        delivery_list_item_id: row.delivery_list_item_id,
        product_name_snapshot: row.product_name_snapshot,
        healthy_quantity: row.healthy_quantity,
        damaged_quantity: row.damaged_quantity,
        system_calculated_days: row.system_calculated_days,
        final_charged_days: row.final_charged_days,
        day_override_reason: row.day_override_reason,
        damage_notes: row.damage_notes,
        issue_resolved_at: row.issue_resolved_at,
        invoice_excluded_at: row.invoice_excluded_at,
        rental_invoice_id: row.rental_invoice_id
      });
    });
    const proforma = db.prepare(`
      SELECT id, invoice_number, invoice_type, status, settlement_status,
             send_status, subtotal_toman, final_amount_toman, created_at, updated_at
      FROM invoices
      WHERE delivery_list_id = ? AND status = 'PROFORMA' AND deleted_at IS NULL
      ORDER BY id DESC LIMIT 1
    `).get(id) || null;
    const invoices = db.prepare(`
      SELECT invoices.id, invoices.parent_invoice_id, invoices.invoice_number,
             invoices.invoice_type, invoices.status, invoices.settlement_status,
             invoices.send_status, invoices.eitaa_issued_at, invoices.subtotal_toman, invoices.extra_charges_toman,
             invoices.discount_percent_basis_points, invoices.discount_amount_toman,
             invoices.rounding_adjustment_toman, invoices.final_amount_toman,
             invoices.issued_at, invoices.created_at,
             COALESCE(users.display_name, users.username) AS issued_by_name,
             (SELECT invoice_send_logs.sent_at
                FROM invoice_send_logs
               WHERE invoice_send_logs.invoice_id = invoices.id
                 AND invoice_send_logs.status = 'SENT'
               ORDER BY invoice_send_logs.sent_at DESC, invoice_send_logs.id DESC
               LIMIT 1) AS last_sent_at,
             (SELECT COALESCE(send_user.display_name, send_user.username)
                FROM invoice_send_logs
                JOIN users send_user ON send_user.id = invoice_send_logs.sent_by_user_id
               WHERE invoice_send_logs.invoice_id = invoices.id
                 AND invoice_send_logs.status = 'SENT'
               ORDER BY invoice_send_logs.sent_at DESC, invoice_send_logs.id DESC
               LIMIT 1) AS last_sent_by_name
      FROM invoices
      LEFT JOIN users ON users.id = invoices.issued_by_user_id
      WHERE invoices.delivery_list_id = ? AND invoices.status = 'ISSUED'
        AND invoices.deleted_at IS NULL
      ORDER BY invoices.issued_at, invoices.id
    `).all(id);
    const lineStatement = db.prepare(`
      SELECT id, delivery_list_item_id, line_type, description, quantity, billing_from_at, billing_to_at,
             charged_days, unit_price_toman, line_total_toman
      FROM invoice_lines
      WHERE invoice_id = ? AND deleted_at IS NULL
      ORDER BY sort_order, id
    `);
    invoices.forEach((invoice) => { invoice.lines = lineStatement.all(invoice.id); });
    const activityHistory = db.prepare(`
      SELECT audit_logs.id, audit_logs.action, audit_logs.before_json,
             audit_logs.after_json, audit_logs.metadata_json, audit_logs.created_at,
             CASE WHEN audit_logs.entity_type = 'INVOICE' THEN
               (SELECT invoice_number FROM invoices WHERE id = CAST(audit_logs.entity_id AS INTEGER))
             END AS invoice_number,
             COALESCE(users.display_name, users.username, 'کاربر سیستم') AS actor_name,
             COALESCE(users.role, 'ADMIN') AS actor_role
      FROM audit_logs
      LEFT JOIN users ON users.id = audit_logs.actor_user_id
      WHERE (audit_logs.entity_type = 'DELIVERY_LIST' AND audit_logs.entity_id = ?)
         OR (audit_logs.entity_type IN ('INVOICE', 'PAYMENT')
           AND json_valid(audit_logs.metadata_json)
           AND CAST(json_extract(audit_logs.metadata_json, '$.delivery_list_id') AS INTEGER) = ?)
      ORDER BY audit_logs.id DESC
      LIMIT 200
    `).all(String(id), Number(id)).map((entry) => {
      const metadata = parseJson(entry.metadata_json, {});
      return {
        id: entry.id,
        action: entry.action,
        invoice_number: entry.invoice_number,
        actor_name: entry.actor_name,
        actor_role: entry.actor_role,
        created_at: entry.created_at,
        before: parseJson(entry.before_json, {}),
        after: parseJson(entry.after_json, {}),
        changed_fields: metadata.changed_fields || [],
        item_changes: metadata.item_changes || [],
        return_event_id: metadata.return_event_id || null,
        return_event: metadata.return_event_id
          ? returnEventsById.get(Number(metadata.return_event_id)) || null : null
      };
    }).filter((entry) => entry.action !== 'UPDATE_DELIVERY_LIST'
      || entry.changed_fields.length || entry.item_changes.length);
    return {
      ...list,
      items,
      proforma,
      invoices,
      return_events: [...returnEventsById.values()],
      activity_history: activityHistory,
      change_history: activityHistory.filter((entry) => entry.action === 'UPDATE_DELIVERY_LIST')
    };
  }

  function getDraft(id) {
    getDraftRow(id);
    return getList(id);
  }

  function listDrafts() {
    return db.prepare(`
      SELECT delivery_lists.*,
             COALESCE(customers.name, delivery_lists.customer_name_snapshot) AS customer_name,
             COALESCE(users.display_name, users.username) AS created_by_name,
             COUNT(delivery_list_items.id) AS item_count,
             COALESCE(SUM(
               delivery_list_items.daily_price_toman * delivery_list_items.delivered_quantity
             ), 0) AS daily_total_toman
      FROM delivery_lists
      LEFT JOIN customers ON customers.id = delivery_lists.customer_id
      JOIN users ON users.id = delivery_lists.created_by_user_id
      LEFT JOIN delivery_list_items
        ON delivery_list_items.delivery_list_id = delivery_lists.id
       AND delivery_list_items.deleted_at IS NULL
      WHERE delivery_lists.status = 'DRAFT' AND delivery_lists.archived_at IS NULL
      GROUP BY delivery_lists.id
      ORDER BY delivery_lists.updated_at DESC, delivery_lists.id DESC
    `).all().map(serializeDraft);
  }

  function listDeliveryLists() {
    return db.prepare(`
      SELECT delivery_lists.*,
             COALESCE(customers.name, delivery_lists.customer_name_snapshot) AS customer_name,
             COALESCE(users.display_name, users.username) AS created_by_name,
             COALESCE(delivery_user.display_name, delivery_user.username) AS delivered_by_name,
             (SELECT COUNT(*)
                FROM delivery_list_items
               WHERE delivery_list_items.delivery_list_id = delivery_lists.id
                 AND delivery_list_items.deleted_at IS NULL) AS item_count,
             COALESCE((SELECT SUM(
                delivery_list_items.daily_price_toman * delivery_list_items.delivered_quantity
               ) FROM delivery_list_items
               WHERE delivery_list_items.delivery_list_id = delivery_lists.id
                 AND delivery_list_items.deleted_at IS NULL), 0) AS daily_total_toman,
             (SELECT invoices.id
                FROM invoices
               WHERE invoices.delivery_list_id = delivery_lists.id
                 AND invoices.status = 'PROFORMA'
                 AND invoices.deleted_at IS NULL
               ORDER BY invoices.id DESC LIMIT 1) AS proforma_invoice_id
             ,COALESCE((SELECT SUM(invoices.final_amount_toman)
                FROM invoices
               WHERE invoices.delivery_list_id = delivery_lists.id
                 AND invoices.status = 'ISSUED'
                 AND invoices.deleted_at IS NULL), 0) AS invoice_total_toman
             ,(SELECT COUNT(*)
                FROM invoices
               WHERE invoices.delivery_list_id = delivery_lists.id
                 AND invoices.status = 'ISSUED'
                 AND invoices.deleted_at IS NULL) AS issued_invoice_count
             ,(SELECT COUNT(*) FROM invoices
               WHERE invoices.delivery_list_id = delivery_lists.id
                 AND invoices.status = 'ISSUED' AND invoices.eitaa_issued_at IS NOT NULL
                 AND invoices.deleted_at IS NULL) AS eitaa_issued_invoice_count
             ,COALESCE((SELECT SUM(delivery_list_items.delivered_quantity -
               COALESCE((SELECT SUM(return_event_items.healthy_quantity + return_event_items.damaged_quantity)
                 FROM return_event_items WHERE return_event_items.delivery_list_item_id = delivery_list_items.id
                   AND return_event_items.deleted_at IS NULL), 0))
               FROM delivery_list_items WHERE delivery_list_items.delivery_list_id = delivery_lists.id
                 AND delivery_list_items.deleted_at IS NULL), 0) AS remaining_quantity
             ,COALESCE((SELECT SUM(delivery_list_items.delivered_quantity)
               FROM delivery_list_items WHERE delivery_list_items.delivery_list_id = delivery_lists.id
                 AND delivery_list_items.deleted_at IS NULL), 0) AS delivered_quantity
             ,(SELECT MAX(return_events.returned_at)
                FROM return_events
               WHERE return_events.delivery_list_id = delivery_lists.id
                 AND return_events.deleted_at IS NULL) AS last_returned_at
             ,(SELECT COUNT(*) FROM delivery_list_items AS pending_item
                CROSS JOIN return_event_items AS pending_return
                  ON pending_return.delivery_list_item_id = pending_item.id
                JOIN return_events ON return_events.id = pending_return.return_event_id
                  AND return_events.deleted_at IS NULL
               WHERE pending_item.delivery_list_id = delivery_lists.id
                 AND pending_item.deleted_at IS NULL
                 AND pending_return.deleted_at IS NULL
                 AND pending_return.invoice_excluded_at IS NULL
                 AND NOT EXISTS (SELECT 1 FROM invoice_lines
                   WHERE invoice_lines.return_event_item_id = pending_return.id
                     AND invoice_lines.line_type = 'RENTAL'
                     AND invoice_lines.deleted_at IS NULL)) AS pending_invoice_item_count
      FROM delivery_lists
      LEFT JOIN customers ON customers.id = delivery_lists.customer_id
      JOIN users ON users.id = delivery_lists.created_by_user_id
      LEFT JOIN users delivery_user ON delivery_user.id = delivery_lists.delivered_by_user_id
      WHERE delivery_lists.archived_at IS NULL
      ORDER BY COALESCE(delivery_lists.delivered_at, delivery_lists.updated_at) DESC,
               delivery_lists.id DESC
    `).all().map((row) => {
      const estimatedTotal = estimateListTotal(row);
      return serializeDraft({
        ...row,
        estimated_total_toman: estimatedTotal,
        payable_total_toman: row.invoice_status === 'NO_INVOICE_NEEDED' ? 0
          : Number(row.issued_invoice_count) > 0
          ? Number(row.invoice_total_toman) || 0 : estimatedTotal
      });
    });
  }

  function createDraft(userId) {
    const settings = db.prepare(`
      SELECT billing_cutoff_minutes FROM app_settings WHERE id = 1
    `).get();
    const result = db.prepare(`
      INSERT INTO delivery_lists (
        status, billing_cutoff_minutes_snapshot, created_by_user_id,
        last_autosaved_at, created_at, updated_at
      ) VALUES ('DRAFT', ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `).run(Number(settings?.billing_cutoff_minutes) || 660, userId);
    db.prepare(`INSERT INTO audit_logs
      (actor_user_id, entity_type, entity_id, action, after_json)
      VALUES (?, 'DELIVERY_LIST', ?, 'CREATE_DELIVERY_LIST', ?)`)
      .run(userId, String(result.lastInsertRowid), JSON.stringify({ status: 'DRAFT' }));
    return getDraft(result.lastInsertRowid);
  }

  function resolveCustomer(customerId, customerName) {
    if (!customerId) return { customerId: null, customerName };
    const customer = db.prepare(`
      SELECT id, name
      FROM customers
      WHERE id = ? AND is_active = 1 AND deleted_at IS NULL
    `).get(customerId);
    if (!customer) throw new DeliveryListDraftError('مشتری انتخاب‌شده پیدا نشد', 404);
    return { customerId: customer.id, customerName: customer.name };
  }

  function normalizeItems(items) {
    if (!Array.isArray(items)) {
      throw new DeliveryListDraftError('اقلام پیش‌نویس نامعتبر هستند');
    }
    const itemIds = new Set();
    return items.map((item) => {
      const itemId = nullableId(item.id);
      if (itemId && itemIds.has(itemId)) {
        throw new DeliveryListDraftError('شناسه قلم تکراری است');
      }
      if (itemId) itemIds.add(itemId);
      const productId = nullableId(item.product_id);
      const customName = nullableText(toPersianDigits(item.product_name_snapshot));
      if (!productId && !customName) throw new DeliveryListDraftError('نام محصول برای هر ردیف الزامی است');

      const product = productId ? db.prepare(`
        SELECT id, name, daily_price_toman
        FROM products
        WHERE id = ? AND deleted_at IS NULL
      `).get(productId) : null;
      if (productId && !product) throw new DeliveryListDraftError('یکی از محصولات پیدا نشد', 404);

      const quantity = Number(item.delivered_quantity);
      const dailyPrice = item.daily_price_toman === null || item.daily_price_toman === undefined
        ? Number(product?.daily_price_toman || 0)
        : Number(item.daily_price_toman);
      if (!Number.isInteger(quantity) || quantity < 1) {
        throw new DeliveryListDraftError('تعداد هر محصول باید حداقل یک باشد');
      }
      if (!Number.isInteger(dailyPrice) || dailyPrice < 0) {
        throw new DeliveryListDraftError('قیمت روزانه محصول نامعتبر است');
      }
      return {
        itemId,
        productId: product?.id || null,
        productName: product?.name || customName,
        dailyPrice,
        quantity,
        deliveredAt: nullableText(item.delivered_at),
        deliveredAtProvided: Object.hasOwn(item, 'delivered_at'),
        remainingExpectedReturnAt: nullableText(item.remaining_expected_return_at),
        notes: nullableText(item.notes)
      };
    });
  }

  function saveDraft(id, payload = {}, actorUserId = null) {
    const draft = getListRow(id);
    const expectedVersion = payload.version === null || payload.version === undefined
      ? Number(draft.version)
      : Number(payload.version);
    if (!Number.isInteger(expectedVersion) || expectedVersion !== Number(draft.version)) {
      throw new DeliveryListDraftError('این لیست در جای دیگری تغییر کرده است؛ صفحه را دوباره بارگذاری کنید', 409);
    }

    const customerId = nullableId(payload.customer_id);
    const customerName = nullableText(payload.customer_name_snapshot);
    const customer = resolveCustomer(customerId, customerName);
    const recipientName = nullableText(payload.recipient_name);
    if (draft.status !== 'DRAFT' && !customer.customerId) {
      throw new DeliveryListDraftError('لیست ثبت‌شده باید مشتری معتبر داشته باشد');
    }
    const deliveredAt = nullableText(payload.delivered_at);
    const items = normalizeItems(payload.items || []);
    const expectedReturnAt = nullableText(payload.expected_return_at);
    const nightBefore = payload.night_before ? 1 : 0;
    const notes = nullableText(payload.notes);
    const requestedTotal = payload.total_price_toman === undefined || payload.total_price_toman === null
      ? null
      : Number(payload.total_price_toman);
    if (requestedTotal !== null && (!Number.isInteger(requestedTotal) || requestedTotal < 0)) {
      throw new DeliveryListDraftError('مجموع قیمت لیست نامعتبر است');
    }
    const previousItems = db.prepare(`
      SELECT id, product_id, product_name_snapshot, daily_price_toman,
             delivered_quantity, delivered_at, remaining_expected_return_at, notes
      FROM delivery_list_items
      WHERE delivery_list_id = ? AND deleted_at IS NULL
      ORDER BY id
    `).all(id);
    const incomingProductCounts = new Map();
    for (const item of items) {
      if (item.productId) incomingProductCounts.set(item.productId, (incomingProductCounts.get(item.productId) || 0) + 1);
    }
    for (const item of items) {
      if (!item.itemId && item.productId && incomingProductCounts.get(item.productId) === 1) {
        const matches = previousItems.filter((row) => Number(row.product_id) === item.productId);
        if (matches.length === 1) item.itemId = Number(matches[0].id);
      }
      const previous = item.itemId ? previousItems.find((row) => Number(row.id) === item.itemId) : null;
      if (item.deliveredAt === null && !item.deliveredAtProvided && previous?.delivered_at) {
        item.deliveredAt = previous.delivered_at;
      }
      if (item.deliveredAt && !Number.isFinite(Date.parse(item.deliveredAt))) {
        throw new DeliveryListDraftError('تاریخ تحویل محصول نامعتبر است');
      }
      const effective = item.deliveredAt || (!item.deliveredAtProvided && previous?.delivered_at) || deliveredAt;
      if (draft.status !== 'DRAFT' && effective && deliveredAt && Date.parse(effective) < Date.parse(deliveredAt)) {
        throw new DeliveryListDraftError('تاریخ تحویل محصول نمی‌تواند قبل از تحویل لیست باشد');
      }
      if (previous && effective) {
        const firstReturn = db.prepare(`SELECT MIN(re.returned_at) AS returned_at
          FROM return_event_items rei JOIN return_events re ON re.id = rei.return_event_id
          WHERE rei.delivery_list_item_id = ? AND rei.deleted_at IS NULL AND re.deleted_at IS NULL`).get(previous.id);
        if (firstReturn?.returned_at && Date.parse(effective) > Date.parse(firstReturn.returned_at)) {
          throw new DeliveryListDraftError('تاریخ تحویل محصول نمی‌تواند بعد از برگشت ثبت‌شدهٔ آن باشد');
        }
      }
    }
    const previousDailyTotal = previousItems.reduce((sum, item) => (
      sum + Number(item.daily_price_toman) * Number(item.delivered_quantity)
    ), 0);
    const previousInvoiceTotal = Number(db.prepare(`
      SELECT COALESCE(SUM(final_amount_toman), 0) AS total
      FROM invoices
      WHERE delivery_list_id = ? AND status = 'ISSUED' AND deleted_at IS NULL
    `).get(id).total) || 0;
    const changedFields = [];
    if (Number(draft.customer_id) !== Number(customer.customerId)) changedFields.push('OWNER');
    if (String(draft.recipient_name || '') !== String(recipientName || '')) changedFields.push('RECIPIENT');
    if (String(draft.delivered_at || '') !== String(deliveredAt || '')) changedFields.push('DELIVERED_AT');
    if (String(draft.expected_return_at || '') !== String(expectedReturnAt || '')) changedFields.push('EXPECTED_RETURN_AT');
    if (Boolean(draft.night_before) !== Boolean(nightBefore)) changedFields.push('NIGHT_BEFORE');
    if (String(draft.notes || '') !== String(notes || '')) changedFields.push('NOTES');
    const nextById = new Map(items.filter((item) => item.itemId)
      .map((item) => [Number(item.itemId), item]));
    const itemChanges = [];
    previousItems.forEach((previous) => {
      const next = nextById.get(Number(previous.id));
      const productName = previous.product_name_snapshot || next?.productName || 'محصول';
      if (!next) return itemChanges.push({ type: 'REMOVED', product_name: productName,
        quantity_before: previous.delivered_quantity, daily_price_before: previous.daily_price_toman });
      if (Number(previous.delivered_quantity) !== Number(next.quantity)) itemChanges.push({
        type: 'QUANTITY', product_name: productName,
        before: Number(previous.delivered_quantity), after: Number(next.quantity)
      });
      if (Number(previous.daily_price_toman) !== Number(next.dailyPrice)) itemChanges.push({
        type: 'PRICE', product_name: productName,
        before: Number(previous.daily_price_toman), after: Number(next.dailyPrice)
      });
      if (String(previous.product_name_snapshot) !== String(next.productName)) itemChanges.push({
        type: 'NAME', product_name: productName, before: previous.product_name_snapshot, after: next.productName
      });
      if (String(previous.remaining_expected_return_at || '') !== String(next.remainingExpectedReturnAt || '')) itemChanges.push({
        type: 'REMAINING_RETURN_AT', product_name: productName,
        before: previous.remaining_expected_return_at, after: next.remainingExpectedReturnAt
      });
      if (String(previous.delivered_at || '') !== String(next.deliveredAt || '')) itemChanges.push({
        type: 'ITEM_DELIVERED_AT', product_name: productName,
        before: previous.delivered_at || draft.delivered_at, after: next.deliveredAt || deliveredAt
      });
      if (String(previous.notes || '') !== String(next.notes || '')) itemChanges.push({
        type: 'NOTES', product_name: productName, before: previous.notes, after: next.notes
      });
    });
    items.forEach((item) => {
      if (!(item.itemId && previousItems.some((previous) => Number(previous.id) === Number(item.itemId)))) itemChanges.push({
        type: 'ADDED', product_name: item.productName,
        quantity_after: item.quantity, daily_price_after: item.dailyPrice
      });
    });
    if (itemChanges.some((change) => change.type !== 'PRICE')) changedFields.push('ITEMS');
    const itemPriceChanged = itemChanges.some((change) => change.type === 'PRICE');
    const previousComparableTotal = previousInvoiceTotal > 0 ? previousInvoiceTotal : previousDailyTotal;
    if (itemPriceChanged || (requestedTotal !== null && requestedTotal !== previousComparableTotal)) {
      changedFields.push('TOTAL_PRICE');
    }

    const itemDeliveryDateChanged = itemChanges.some((change) => change.type === 'ITEM_DELIVERED_AT');
    const save = db.transaction(() => {
      const update = db.prepare(`
        UPDATE delivery_lists
        SET customer_id = ?, customer_name_snapshot = ?, recipient_name = ?, delivered_at = ?,
            expected_return_at = ?, night_before = ?, notes = ?,
            last_autosaved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP,
            version = version + 1
        WHERE id = ? AND archived_at IS NULL AND version = ?
      `).run(
        customer.customerId,
        customer.customerName,
        recipientName,
        deliveredAt,
        expectedReturnAt,
        nightBefore,
        notes,
        id,
        expectedVersion
      );
      if (update.changes !== 1) {
        throw new DeliveryListDraftError('ذخیره هم‌زمان انجام نشد؛ صفحه را دوباره بارگذاری کنید', 409);
      }

      const existingItems = db.prepare(`
        SELECT id, product_id,
               (SELECT COALESCE(SUM(healthy_quantity + damaged_quantity), 0)
                  FROM return_event_items
                 WHERE delivery_list_item_id = delivery_list_items.id
                   AND deleted_at IS NULL) AS returned_quantity
        FROM delivery_list_items
        WHERE delivery_list_id = ? AND deleted_at IS NULL
      `).all(id);
      const existingIds = new Set(existingItems.map((item) => Number(item.id)));
      const retainedIds = new Set();
      const updateItem = db.prepare(`
        UPDATE delivery_list_items
        SET product_id = ?, product_name_snapshot = ?, daily_price_toman = ?,
            delivered_quantity = ?, delivered_at = ?, remaining_expected_return_at = ?, notes = ?, deleted_at = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND delivery_list_id = ?
      `);
      const insertItem = db.prepare(`
        INSERT INTO delivery_list_items (
          delivery_list_id, product_id, product_name_snapshot,
          daily_price_toman, delivered_quantity, delivered_at, remaining_expected_return_at,
          notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `);
      items.forEach((item) => {
        const existingItemId = item.itemId;
        if (existingItemId) {
          if (!existingIds.has(existingItemId)) {
            throw new DeliveryListDraftError('یکی از اقلام این لیست معتبر نیست', 409);
          }
          const returned = db.prepare(`
            SELECT COALESCE(SUM(healthy_quantity + damaged_quantity), 0) AS quantity
            FROM return_event_items
            WHERE delivery_list_item_id = ? AND deleted_at IS NULL
          `).get(existingItemId);
          if (item.quantity < Number(returned.quantity || 0)) {
            throw new DeliveryListDraftError(`تعداد «${item.productName}» نمی‌تواند کمتر از تعداد برگشت‌خورده باشد`);
          }
          updateItem.run(
            item.productId, item.productName, item.dailyPrice,
            item.quantity, item.deliveredAt, item.remainingExpectedReturnAt, item.notes, existingItemId, id
          );
          retainedIds.add(existingItemId);
        } else {
          const result = insertItem.run(
            id, item.productId, item.productName,
            item.dailyPrice, item.quantity, item.deliveredAt, item.remainingExpectedReturnAt, item.notes
          );
          retainedIds.add(Number(result.lastInsertRowid));
        }
      });

      existingItems.forEach((item) => {
        if (retainedIds.has(Number(item.id))) return;
        // Legacy account rows have no catalog product and may be absent from older editors.
        if (!item.product_id && Number(item.returned_quantity) > 0) return;
        if (Number(item.returned_quantity) > 0) {
          if (db.prepare(`SELECT 1 FROM return_event_items WHERE delivery_list_item_id = ?
            AND damaged_quantity > 0 AND deleted_at IS NULL LIMIT 1`).get(item.id)) {
            throw new DeliveryListDraftError('قلم دارای سابقه خسارت است؛ ابتدا سابقه خسارت را بررسی کنید', 409);
          }
          if (db.prepare(`SELECT 1 FROM invoice_lines WHERE delivery_list_item_id = ?
            AND deleted_at IS NULL LIMIT 1`).get(item.id)) {
            throw new DeliveryListDraftError('ابتدا این قلم را از فاکتور فعال حذف یا فاکتور را حذف کنید', 409);
          }
          if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'damaged_assets'").get()
            && db.prepare(`SELECT 1 FROM damaged_assets WHERE return_event_item_id IN
              (SELECT id FROM return_event_items WHERE delivery_list_item_id = ?) LIMIT 1`).get(item.id)) {
            throw new DeliveryListDraftError('قلم دارای سابقه خسارت است؛ ابتدا سابقه خسارت را بررسی کنید', 409);
          }
          db.prepare(`UPDATE return_event_items SET deleted_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP WHERE delivery_list_item_id = ? AND deleted_at IS NULL`).run(item.id);
          db.prepare(`UPDATE return_events SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
            WHERE delivery_list_id = ? AND deleted_at IS NULL AND NOT EXISTS
              (SELECT 1 FROM return_event_items WHERE return_event_id = return_events.id
                AND deleted_at IS NULL)`).run(id);
        }
        db.prepare(`
          UPDATE delivery_list_items
          SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND delivery_list_id = ? AND deleted_at IS NULL
        `).run(item.id, id);
      });

      // Ownership belongs to the delivery list, not to the customer profile.
      // Keep every invoice attached to the list under the same customer so
      // customer reports and financial statistics do not retain the old owner.
      if (draft.status !== 'DRAFT' && Number(draft.customer_id) !== Number(customer.customerId)) {
        db.prepare(`
          UPDATE invoices
          SET customer_id = ?, updated_at = CURRENT_TIMESTAMP, version = version + 1
          WHERE delivery_list_id = ? AND deleted_at IS NULL
        `).run(customer.customerId, id);
      }

      const invoicePriceChange = draft.status !== 'DRAFT' && requestedTotal !== null
        ? applyIssuedInvoiceTotal(db, id, requestedTotal)
        : null;

      if (draft.status !== 'DRAFT' && !invoicePriceChange && !db.prepare(`
        SELECT 1 FROM invoices WHERE delivery_list_id = ? AND status = 'ISSUED'
          AND deleted_at IS NULL LIMIT 1
      `).get(id)) {
        require('./deliverySettlementService').recalculateSettlementStatus(db, id);
      }

      if (draft.status !== 'DRAFT'
        && (Boolean(draft.night_before) !== Boolean(nightBefore)
          || String(draft.delivered_at || '') !== String(deliveredAt || '')
          || itemDeliveryDateChanged)) {
        recalculateReturnedDays(db, id, deliveredAt, Boolean(nightBefore), actorUserId);
      }

      if (draft.status !== 'DRAFT') {
        require('./deliveryInvoiceService').recalculateInvoiceSendStatus(db, id);
        const state = db.prepare(`
          SELECT
            (SELECT COALESCE(SUM(delivered_quantity), 0)
               FROM delivery_list_items
              WHERE delivery_list_id = ? AND deleted_at IS NULL) AS total_delivered,
            (SELECT COALESCE(SUM(
               return_event_items.healthy_quantity + return_event_items.damaged_quantity
             ), 0)
               FROM return_event_items
               JOIN delivery_list_items ON delivery_list_items.id = return_event_items.delivery_list_item_id
              WHERE delivery_list_items.delivery_list_id = ?
                AND delivery_list_items.deleted_at IS NULL
                AND return_event_items.deleted_at IS NULL) AS total_returned,
            (SELECT COALESCE(SUM(
               return_event_items.damaged_quantity
             ), 0)
               FROM return_event_items
               JOIN delivery_list_items ON delivery_list_items.id = return_event_items.delivery_list_item_id
              WHERE delivery_list_items.delivery_list_id = ?
                AND delivery_list_items.deleted_at IS NULL
                AND return_event_items.deleted_at IS NULL
                AND return_event_items.issue_resolved_at IS NULL) AS unresolved_issues
        `).get(id, id, id);
        const nextStatus = Number(state.unresolved_issues) > 0
          ? 'NEEDS_FOLLOW_UP'
          : Number(state.total_returned) === 0
            ? 'DELIVERED'
            : Number(state.total_returned) < Number(state.total_delivered)
              ? 'REMAINING'
              : 'COMPLETED';
        db.prepare(`
          UPDATE delivery_lists
          SET status = ?,
              completed_at = CASE
                WHEN ? = 'COMPLETED' THEN COALESCE(completed_at, CURRENT_TIMESTAMP)
                ELSE NULL
              END,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(nextStatus, nextStatus, id);
      }

      if (draft.status !== 'DRAFT' && changedFields.length) {
        db.prepare(`
          INSERT INTO audit_logs (
            actor_user_id, entity_type, entity_id, action,
            before_json, after_json, metadata_json
          ) VALUES (?, 'DELIVERY_LIST', ?, 'UPDATE_DELIVERY_LIST', ?, ?, ?)
        `).run(
          actorUserId,
          String(id),
          JSON.stringify({
            version: Number(draft.version),
            status: draft.status,
            customer_id: draft.customer_id,
            customer_name: draft.customer_name || draft.customer_name_snapshot,
            recipient_name: draft.recipient_name,
            delivered_at: draft.delivered_at,
            expected_return_at: draft.expected_return_at,
            night_before: Boolean(draft.night_before),
            notes: draft.notes,
            total_price_toman: previousComparableTotal
          }),
          JSON.stringify({
            version: expectedVersion + 1,
            customer_id: customer.customerId,
            customer_name: customer.customerName,
            recipient_name: recipientName,
            delivered_at: deliveredAt,
            expected_return_at: expectedReturnAt,
            night_before: Boolean(nightBefore),
            notes,
            total_price_toman: invoicePriceChange?.targetTotal ?? requestedTotal
              ?? (previousInvoiceTotal > 0 ? previousInvoiceTotal : items.reduce((sum, item) =>
                sum + Number(item.dailyPrice) * Number(item.quantity), 0))
          }),
          JSON.stringify({ item_count: items.length, edited_after_finalize: true,
            changed_fields: changedFields, item_changes: itemChanges })
        );
      }
    });

    save();
    return getList(id);
  }

  function deleteDraft(id) {
    getDraftRow(id);
    const result = db.prepare(`
      DELETE FROM delivery_lists
      WHERE id = ? AND status = 'DRAFT'
    `).run(id);
    if (result.changes !== 1) throw new DeliveryListDraftError('حذف پیش‌نویس انجام نشد', 409);
    return { id: Number(id), deleted: true };
  }

  function archiveList(id, actorUserId) {
    const list = getListRow(id);
    const archive = db.transaction(() => {
      const result = db.prepare(`
        UPDATE delivery_lists
        SET archived_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP,
            version = version + 1
        WHERE id = ? AND archived_at IS NULL
      `).run(id);
      if (result.changes !== 1) {
        throw new DeliveryListDraftError('حذف لیست انجام نشد', 409);
      }

      db.prepare(`
        INSERT INTO audit_logs (
          actor_user_id, entity_type, entity_id, action, before_json, after_json
        ) VALUES (?, 'DELIVERY_LIST', ?, 'ARCHIVE_DELIVERY_LIST', ?, ?)
      `).run(
        actorUserId,
        String(id),
        JSON.stringify({
          status: list.status,
          list_number: list.list_number,
          customer_name: list.customer_name
        }),
        JSON.stringify({ archived: true })
      );
    });

    archive();
    return { id: Number(id), deleted: true, archived: true };
  }

  function finalizeDraft(id, expectedVersion, actorUserId) {
    const draft = getDraftRow(id);
    const version = Number(expectedVersion);
    if (!Number.isInteger(version) || version !== Number(draft.version)) {
      throw new DeliveryListDraftError('نسخه پیش‌نویس تغییر کرده است؛ ابتدا صفحه را دوباره بارگذاری کنید', 409);
    }
    if (!draft.customer_id) {
      throw new DeliveryListDraftError('برای ثبت تحویل، مشتری را از فهرست انتخاب کنید');
    }
    if (!draft.delivered_at) {
      throw new DeliveryListDraftError('تاریخ و ساعت تحویل الزامی است');
    }
    if (!draft.expected_return_at) {
      throw new DeliveryListDraftError('تاریخ و ساعت تقریبی برگشت الزامی است');
    }
    const deliveredTime = Date.parse(draft.delivered_at);
    const expectedReturnTime = Date.parse(draft.expected_return_at);
    if (!Number.isFinite(deliveredTime) || !Number.isFinite(expectedReturnTime)) {
      throw new DeliveryListDraftError('تاریخ تحویل یا برگشت نامعتبر است');
    }
    if (expectedReturnTime < deliveredTime) {
      throw new DeliveryListDraftError('زمان تقریبی برگشت نمی‌تواند قبل از زمان تحویل باشد');
    }

    const items = db.prepare(`
      SELECT id, daily_price_toman, delivered_quantity
      FROM delivery_list_items
      WHERE delivery_list_id = ? AND deleted_at IS NULL
      ORDER BY id
    `).all(id);
    if (!items.length) {
      throw new DeliveryListDraftError('حداقل یک محصول باید در لیست وجود داشته باشد');
    }

    const customer = db.prepare(`
      SELECT id, name FROM customers
      WHERE id = ? AND is_active = 1 AND deleted_at IS NULL
    `).get(draft.customer_id);
    if (!customer) throw new DeliveryListDraftError('مشتری انتخاب‌شده فعال نیست', 409);

    const dailyRateTotal = items.reduce((sum, item) => (
      sum + Number(item.daily_price_toman) * Number(item.delivered_quantity)
    ), 0);

    const finalize = db.transaction(() => {
      // Generate the number only after acquiring the write transaction. This
      // prevents two app processes from choosing the same next number.
      const listNumber = nextDeliveryListNumber(db, draft.delivered_at);
      const update = db.prepare(`
        UPDATE delivery_lists
        SET list_number = ?, customer_name_snapshot = ?, status = 'DELIVERED',
            invoice_status = 'NONE', delivered_by_user_id = ?,
            updated_at = CURRENT_TIMESTAMP, version = version + 1
        WHERE id = ? AND status = 'DRAFT' AND archived_at IS NULL AND version = ?
      `).run(listNumber, customer.name, actorUserId, id, version);
      if (update.changes !== 1) {
        throw new DeliveryListDraftError('ثبت تحویل هم‌زمان انجام نشد؛ صفحه را دوباره بارگذاری کنید', 409);
      }

      db.prepare(`
        INSERT INTO audit_logs (
          actor_user_id, entity_type, entity_id, action, after_json, metadata_json
        ) VALUES (?, 'DELIVERY_LIST', ?, 'FINALIZE_DELIVERY', ?, ?)
      `).run(
        actorUserId,
        String(id),
        JSON.stringify({ status: 'DELIVERED', list_number: listNumber,
          customer_name: customer.name, recipient_name: draft.recipient_name,
          delivered_at: draft.delivered_at,
          items: db.prepare(`SELECT product_name_snapshot, delivered_quantity
            FROM delivery_list_items WHERE delivery_list_id = ? AND deleted_at IS NULL
            ORDER BY id`).all(id) }),
        JSON.stringify({ daily_rate_total_toman: dailyRateTotal })
      );
    });

    finalize.immediate();
    return getList(id);
  }

  function prepareProforma(id, actorUserId) {
    const list = getListRow(id);
    if (list.status === 'DRAFT') throw new DeliveryListDraftError('ابتدا تحویل لیست را ثبت کنید', 409);
    const existing = db.prepare(`SELECT id FROM invoices
      WHERE delivery_list_id = ? AND status = 'PROFORMA' AND deleted_at IS NULL`).get(id);
    if (!existing && db.prepare(`SELECT 1 FROM invoices
      WHERE delivery_list_id = ? AND status = 'ISSUED' AND deleted_at IS NULL LIMIT 1`).get(id)) {
      throw new DeliveryListDraftError('برای این لیست فاکتور صادر شده است', 409);
    }
    if (!existing) db.transaction(() => {
      const result = db.prepare(`INSERT INTO invoices (
        customer_id, date, price, description, notes, delivery_list_id,
        invoice_type, status, settlement_status, send_status, subtotal_toman,
        extra_charges_toman, discount_percent_basis_points, discount_amount_toman,
        rounding_adjustment_toman, final_amount_toman, updated_at, version
      ) VALUES (?, ?, 0, ?, ?, ?, 'PRIMARY', 'PROFORMA', 'UNPAID', 'NOT_SENT',
        0, 0, 0, 0, 0, 0, CURRENT_TIMESTAMP, 1)`)
        .run(list.customer_id, String(list.delivered_at).slice(0, 10),
          `پیش‌فاکتور لیست ${list.list_number}`, list.notes || null, id);
      db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, after_json)
        VALUES (?, 'DELIVERY_LIST', ?, 'PREPARE_PROFORMA', ?)`)
        .run(actorUserId, String(id), JSON.stringify({ invoice_id: Number(result.lastInsertRowid) }));
    })();
    return getList(id);
  }

  function recordReturn(id, payload = {}, actorUserId) {
    const list = getListRow(id);
    if (!['DELIVERED', 'REMAINING', 'NEEDS_FOLLOW_UP'].includes(list.status)) {
      throw new DeliveryListDraftError('برای این لیست امکان ثبت مرجوعی وجود ندارد', 409);
    }
    const returnedAt = nullableText(payload.returned_at);
    if (!returnedAt) throw new DeliveryListDraftError('تاریخ و ساعت برگشت الزامی است');
    if (!Array.isArray(payload.items) || !payload.items.length) {
      throw new DeliveryListDraftError('حداقل یک قلم برگشتی را مشخص کنید');
    }

    const seenItemIds = new Set();
    const normalizedItems = payload.items.map((item) => {
      const itemId = nullableId(item.delivery_list_item_id);
      if (!itemId || seenItemIds.has(itemId)) {
        throw new DeliveryListDraftError('اقلام برگشتی تکراری یا نامعتبر هستند');
      }
      seenItemIds.add(itemId);
      const listItem = db.prepare(`
        SELECT delivery_list_items.id, delivery_list_items.delivered_quantity,
               delivery_list_items.delivered_at,
               delivery_list_items.product_name_snapshot,
               delivery_list_items.delivered_quantity - COALESCE(SUM(
                 return_event_items.healthy_quantity + return_event_items.damaged_quantity
               ), 0) AS remaining_quantity
        FROM delivery_list_items
        LEFT JOIN return_event_items
          ON return_event_items.delivery_list_item_id = delivery_list_items.id
         AND return_event_items.deleted_at IS NULL
        WHERE delivery_list_items.id = ? AND delivery_list_items.delivery_list_id = ?
          AND delivery_list_items.deleted_at IS NULL
        GROUP BY delivery_list_items.id
      `).get(itemId, id);
      if (!listItem) throw new DeliveryListDraftError('یکی از اقلام متعلق به این لیست نیست', 404);
      if (!Number.isFinite(Date.parse(returnedAt))
        || Date.parse(returnedAt) < Date.parse(listItem.delivered_at || list.delivered_at)) {
        throw new DeliveryListDraftError('زمان برگشت نمی‌تواند قبل از تحویل همان محصول باشد');
      }

      const systemDays = calculateChargedDays({
        deliveredAt: listItem.delivered_at || list.delivered_at,
        returnedAt,
        cutoffMinutes: list.billing_cutoff_minutes_snapshot,
        nightBefore: Boolean(list.night_before)
      });

      const healthy = Number(item.healthy_quantity) || 0;
      const damaged = Number(item.damaged_quantity) || 0;
      if (![healthy, damaged].every((value) => Number.isInteger(value) && value >= 0)) {
        throw new DeliveryListDraftError('تعداد مرجوعی نامعتبر است');
      }
      const total = healthy + damaged;
      if (total < 1) throw new DeliveryListDraftError('تعداد برگشتی هر ردیف باید بیشتر از صفر باشد');
      if (total > Number(listItem.remaining_quantity)) {
        throw new DeliveryListDraftError(`تعداد برگشتی «${listItem.product_name_snapshot}» از مانده بیشتر است`);
      }
      const damageNotes = nullableText(item.damage_notes);
      if (damaged > 0 && !damageNotes) {
        throw new DeliveryListDraftError('برای خسارت توضیحات الزامی است');
      }
      const finalDays = item.final_charged_days === null || item.final_charged_days === undefined
        ? systemDays
        : Number(item.final_charged_days);
      if (!Number.isInteger(finalDays) || finalDays < 1) {
        throw new DeliveryListDraftError('تعداد روز نهایی باید حداقل یک باشد');
      }
      const overrideReason = nullableText(item.day_override_reason);
      if (finalDays !== systemDays && !overrideReason) {
        throw new DeliveryListDraftError('برای تغییر دستی تعداد روز، دلیل را وارد کنید');
      }
      const remainingAfterReturn = Number(listItem.remaining_quantity) - total;
      const remainingExpectedReturnAt = nullableText(item.remaining_expected_return_at);
      if (remainingExpectedReturnAt && !Number.isFinite(Date.parse(remainingExpectedReturnAt))) {
        throw new DeliveryListDraftError(`تاریخ پیگیری مانده «${listItem.product_name_snapshot}» نامعتبر است`);
      }
      return {
        itemId,
        healthy,
        damaged,
        finalDays,
        systemDays,
        overrideReason,
        damageNotes,
        remainingExpectedReturnAt: remainingAfterReturn > 0 ? remainingExpectedReturnAt : null
      };
    });

    const saveReturn = db.transaction(() => {
      const eventResult = db.prepare(`
        INSERT INTO return_events (
          delivery_list_id, returned_at, received_by_user_id, notes,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `).run(id, returnedAt, actorUserId, nullableText(payload.notes));
      const insertItem = db.prepare(`
        INSERT INTO return_event_items (
          return_event_id, delivery_list_item_id,
          healthy_quantity, damaged_quantity,
          system_calculated_days, final_charged_days,
          day_override_reason, damage_notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `);
      normalizedItems.forEach((item) => {
        const inserted = insertItem.run(
          eventResult.lastInsertRowid,
          item.itemId,
          item.healthy,
          item.damaged,
          item.systemDays,
          item.finalDays,
          item.overrideReason,
          item.damageNotes
        );
        require('./damagedAssetSyncService').syncDamagedReturnItem(db, Number(inserted.lastInsertRowid));
        db.prepare(`
          UPDATE delivery_list_items
          SET remaining_expected_return_at = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND delivery_list_id = ? AND deleted_at IS NULL
        `).run(item.remainingExpectedReturnAt, item.itemId, id);
      });

      const state = db.prepare(`
        SELECT
          (SELECT COALESCE(SUM(delivered_quantity), 0)
             FROM delivery_list_items
            WHERE delivery_list_id = ? AND deleted_at IS NULL) AS total_delivered,
          (SELECT COALESCE(SUM(
             return_event_items.healthy_quantity + return_event_items.damaged_quantity
           ), 0)
             FROM return_event_items
             JOIN delivery_list_items ON delivery_list_items.id = return_event_items.delivery_list_item_id
            WHERE delivery_list_items.delivery_list_id = ?
              AND delivery_list_items.deleted_at IS NULL
              AND return_event_items.deleted_at IS NULL) AS total_returned,
          (SELECT COALESCE(SUM(
             return_event_items.damaged_quantity
           ), 0)
             FROM return_event_items
             JOIN delivery_list_items ON delivery_list_items.id = return_event_items.delivery_list_item_id
            WHERE delivery_list_items.delivery_list_id = ?
              AND delivery_list_items.deleted_at IS NULL
              AND return_event_items.deleted_at IS NULL
              AND return_event_items.issue_resolved_at IS NULL) AS unresolved_issues
      `).get(id, id, id);
      const nextStatus = Number(state.unresolved_issues) > 0
        ? 'NEEDS_FOLLOW_UP'
        : Number(state.total_returned) < Number(state.total_delivered)
          ? 'REMAINING'
          : 'COMPLETED';
      db.prepare(`
        UPDATE delivery_lists
        SET status = ?, completed_at = CASE WHEN ? = 'COMPLETED' THEN ? ELSE NULL END,
            updated_at = CURRENT_TIMESTAMP, version = version + 1
        WHERE id = ?
      `).run(nextStatus, nextStatus, nextStatus === 'COMPLETED' ? returnedAt : null, id);
      db.prepare(`
        INSERT INTO audit_logs (
          actor_user_id, entity_type, entity_id, action, after_json, metadata_json
        ) VALUES (?, 'DELIVERY_LIST', ?, 'RECORD_RETURN', ?, ?)
      `).run(
        actorUserId,
        String(id),
        JSON.stringify({ status: nextStatus, returned_at: returnedAt,
          items: db.prepare(`SELECT delivery_list_items.product_name_snapshot,
            return_event_items.healthy_quantity, return_event_items.damaged_quantity
            FROM return_event_items JOIN delivery_list_items
              ON delivery_list_items.id = return_event_items.delivery_list_item_id
            WHERE return_event_items.return_event_id = ? AND return_event_items.deleted_at IS NULL
            ORDER BY return_event_items.id`).all(eventResult.lastInsertRowid) }),
        JSON.stringify({ return_event_id: Number(eventResult.lastInsertRowid) })
      );
    });

    saveReturn();
    return getList(id);
  }

  function updateReturnEvent(id, returnEventId, payload = {}, actorUserId) {
    const list = getListRow(id);
    const event = db.prepare(`
      SELECT id, returned_at, notes
      FROM return_events
      WHERE id = ? AND delivery_list_id = ? AND deleted_at IS NULL
    `).get(returnEventId, id);
    if (!event) throw new DeliveryListDraftError('سابقه برگشت پیدا نشد', 404);

    const existingItems = db.prepare(`
      SELECT return_event_items.id, return_event_items.delivery_list_item_id,
             delivery_list_items.product_name_snapshot, delivery_list_items.delivered_at,
             return_event_items.healthy_quantity, return_event_items.damaged_quantity,
             return_event_items.final_charged_days, return_event_items.day_override_reason,
             return_event_items.damage_notes,
             EXISTS(
               SELECT 1 FROM invoice_lines
               WHERE invoice_lines.return_event_item_id = return_event_items.id
                 AND invoice_lines.deleted_at IS NULL
             ) AS is_invoiced
      FROM return_event_items
      JOIN delivery_list_items ON delivery_list_items.id = return_event_items.delivery_list_item_id
      WHERE return_event_items.return_event_id = ? AND return_event_items.deleted_at IS NULL
      ORDER BY return_event_items.id
    `).all(event.id);
    const isInvoiced = existingItems.some((item) => Number(item.is_invoiced));

    const returnedAt = nullableText(payload.returned_at);
    if (!returnedAt) throw new DeliveryListDraftError('تاریخ و ساعت برگشت الزامی است');
    if (isInvoiced && returnedAt !== event.returned_at) {
      throw new DeliveryListDraftError('تاریخ برگشت فاکتورشده قابل تغییر نیست؛ وضعیت سلامت و شرح خسارت را می‌توانید اصلاح کنید', 409);
    }
    if (!Array.isArray(payload.items) || payload.items.length !== existingItems.length) {
      throw new DeliveryListDraftError('تمام اقلام این سابقه برگشت باید ارسال شوند');
    }

    const existingById = new Map(existingItems.map((item) => [Number(item.id), item]));
    const seen = new Set();
    const normalizedItems = payload.items.map((item) => {
      const itemId = nullableId(item.id);
      const existing = existingById.get(itemId);
      if (!existing || seen.has(itemId)) throw new DeliveryListDraftError('قلم برگشتی نامعتبر یا تکراری است');
      seen.add(itemId);
      if (!Number.isFinite(Date.parse(returnedAt))
        || Date.parse(returnedAt) < Date.parse(existing.delivered_at || list.delivered_at)) {
        throw new DeliveryListDraftError('زمان برگشت نمی‌تواند قبل از تحویل همان محصول باشد');
      }
      const systemDays = calculateChargedDays({
        deliveredAt: existing.delivered_at || list.delivered_at,
        returnedAt,
        cutoffMinutes: list.billing_cutoff_minutes_snapshot,
        nightBefore: Boolean(list.night_before)
      });
      const healthy = Number(item.healthy_quantity) || 0;
      const damaged = Number(item.damaged_quantity) || 0;
      if (![healthy, damaged].every((value) => Number.isInteger(value) && value >= 0)) {
        throw new DeliveryListDraftError('تعداد سالم یا خسارتی نامعتبر است');
      }
      const originalTotal = Number(existing.healthy_quantity) + Number(existing.damaged_quantity);
      if (healthy + damaged !== originalTotal) {
        throw new DeliveryListDraftError('تعداد کل این برگشت قابل تغییر نیست؛ فقط وضعیت سلامت اقلام را اصلاح کنید');
      }
      const damageNotes = nullableText(item.damage_notes);
      if (damaged > 0 && !damageNotes) throw new DeliveryListDraftError('برای کالای خسارتی شرح خسارت الزامی است');
      return { existing, healthy, damaged, damageNotes, systemDays };
    });

    db.transaction(() => {
      db.prepare(`
        UPDATE return_events
        SET returned_at = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND delivery_list_id = ? AND deleted_at IS NULL
      `).run(returnedAt, nullableText(payload.notes), event.id, id);

      const updateItem = db.prepare(`
        UPDATE return_event_items
        SET healthy_quantity = ?, damaged_quantity = ?, system_calculated_days = ?,
            final_charged_days = ?, damage_notes = ?,
            issue_resolved_at = CASE
              WHEN ? > 0 AND damaged_quantity = 0 THEN NULL
              ELSE issue_resolved_at
            END,
            issue_resolved_by_user_id = CASE
              WHEN ? > 0 AND damaged_quantity = 0 THEN NULL
              ELSE issue_resolved_by_user_id
            END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND return_event_id = ? AND deleted_at IS NULL
      `);
      normalizedItems.forEach(({ existing, healthy, damaged, damageNotes, systemDays }) => {
        const finalDays = existing.day_override_reason ? Number(existing.final_charged_days) : systemDays;
        updateItem.run(healthy, damaged, systemDays, finalDays, damageNotes, damaged, damaged, existing.id, event.id);
        require('./damagedAssetSyncService').syncDamagedReturnItem(db, existing.id);
      });

      const state = db.prepare(`
        SELECT
          (SELECT COALESCE(SUM(delivered_quantity), 0) FROM delivery_list_items
            WHERE delivery_list_id = ? AND deleted_at IS NULL) AS total_delivered,
          (SELECT COALESCE(SUM(return_event_items.healthy_quantity + return_event_items.damaged_quantity), 0)
             FROM return_event_items
             JOIN delivery_list_items ON delivery_list_items.id = return_event_items.delivery_list_item_id
            WHERE delivery_list_items.delivery_list_id = ? AND delivery_list_items.deleted_at IS NULL
              AND return_event_items.deleted_at IS NULL) AS total_returned,
          (SELECT COALESCE(SUM(return_event_items.damaged_quantity), 0)
             FROM return_event_items
             JOIN delivery_list_items ON delivery_list_items.id = return_event_items.delivery_list_item_id
            WHERE delivery_list_items.delivery_list_id = ? AND delivery_list_items.deleted_at IS NULL
              AND return_event_items.deleted_at IS NULL AND return_event_items.issue_resolved_at IS NULL) AS unresolved_issues
      `).get(id, id, id);
      const nextStatus = Number(state.unresolved_issues) > 0
        ? 'NEEDS_FOLLOW_UP'
        : Number(state.total_returned) === 0
          ? 'DELIVERED'
          : Number(state.total_returned) < Number(state.total_delivered) ? 'REMAINING' : 'COMPLETED';
      const completedAt = nextStatus === 'COMPLETED'
        ? db.prepare('SELECT MAX(returned_at) AS value FROM return_events WHERE delivery_list_id = ? AND deleted_at IS NULL').get(id).value
        : null;
      db.prepare(`
        UPDATE delivery_lists
        SET status = ?, completed_at = ?, updated_at = CURRENT_TIMESTAMP, version = version + 1
        WHERE id = ? AND archived_at IS NULL
      `).run(nextStatus, completedAt, id);

      db.prepare(`
        INSERT INTO audit_logs (
          actor_user_id, entity_type, entity_id, action, before_json, after_json, metadata_json
        ) VALUES (?, 'DELIVERY_LIST', ?, 'UPDATE_RETURN_EVENT', ?, ?, ?)
      `).run(
        actorUserId,
        String(id),
        JSON.stringify({ returned_at: event.returned_at, notes: event.notes, items: existingItems.map((item) => ({
          id: item.id, product_name_snapshot: item.product_name_snapshot,
          healthy_quantity: item.healthy_quantity, damaged_quantity: item.damaged_quantity })) }),
        JSON.stringify({ returned_at: returnedAt, notes: nullableText(payload.notes), items: normalizedItems.map(({ existing, healthy, damaged }) => ({
          id: existing.id, product_name_snapshot: existing.product_name_snapshot,
          healthy_quantity: healthy, damaged_quantity: damaged })) }),
        JSON.stringify({ return_event_id: Number(event.id) })
      );
    })();

    return getList(id);
  }

  function saveChanges(id, payload = {}, actorUserId = null) {
    return db.transaction(() => {
      const currentVersion = Number(getListRow(id).version);
      if (!Number.isInteger(Number(payload.version)) || Number(payload.version) !== currentVersion
        || (payload.draft && Number(payload.draft.version) !== currentVersion)) {
        throw new DeliveryListDraftError('این لیست در جای دیگری تغییر کرده است؛ صفحه را دوباره بارگذاری کنید', 409);
      }
      if (payload.draft) saveDraft(id, payload.draft, actorUserId);
      for (const edit of payload.return_edits || []) {
        updateReturnEvent(id, edit.id, edit.payload, actorUserId);
      }
      return getList(id);
    })();
  }

  return {
    listDrafts,
    listDeliveryLists,
    getList,
    getDraft,
    createDraft,
    saveDraft,
    saveChanges,
    deleteDraft,
    archiveList,
    finalizeDraft,
    prepareProforma,
    recordReturn,
    updateReturnEvent
  };
}

module.exports = {
  DeliveryListDraftError,
  createDeliveryListDraftService,
  calculateChargedDays,
  estimateListTotal
};
