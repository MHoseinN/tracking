const { DeliveryListDraftError, estimateListTotal } = require('./deliveryListDraftService');

function nullableText(value) {
  const text = String(value || '').trim();
  return text || null;
}

function nullableId(value) {
  if (value === null || value === undefined || value === '') return null;
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new DeliveryListDraftError('شناسه فاکتور نامعتبر است');
  return id;
}

function getFinancialState(db, listId, { includeArchived = false } = {}) {
  const list = db.prepare(`
    SELECT id, list_number, customer_name_snapshot, status, invoice_status,
           settlement_status, delivered_at, expected_return_at,
           billing_cutoff_minutes_snapshot, night_before
    FROM delivery_lists
    WHERE id = ? AND (? = 1 OR archived_at IS NULL)
  `).get(listId, includeArchived ? 1 : 0);
  if (!list) throw new DeliveryListDraftError('لیست پیدا نشد', 404);
  if (list.status === 'DRAFT') {
    throw new DeliveryListDraftError('برای پیش‌نویس امکان ثبت پرداخت وجود ندارد', 409);
  }
  const totals = db.prepare(`
    SELECT
      (SELECT COALESCE(SUM(final_amount_toman), 0)
         FROM invoices
        WHERE delivery_list_id = ? AND status = 'ISSUED' AND deleted_at IS NULL
      ) AS total_invoiced_toman,
      (SELECT COUNT(*) FROM invoices
        WHERE delivery_list_id = ? AND status = 'ISSUED' AND deleted_at IS NULL
      ) AS issued_invoice_count,
      (SELECT COALESCE(SUM(daily_price_toman * delivered_quantity), 0)
         FROM delivery_list_items
        WHERE delivery_list_id = ? AND deleted_at IS NULL
      ) AS daily_total_toman,
      (SELECT COALESCE(SUM(amount_toman), 0)
         FROM payments
        WHERE delivery_list_id = ? AND voided_at IS NULL
      ) AS total_paid_toman
  `).get(list.id, list.id, list.id, list.id);
  const estimatedTotal = estimateListTotal({
    ...list,
    daily_total_toman: totals.daily_total_toman
  });
  const payableTotal = list.invoice_status === 'NO_INVOICE_NEEDED' ? 0
    : Number(totals.issued_invoice_count) > 0
    ? Number(totals.total_invoiced_toman) || 0 : estimatedTotal;
  return {
    list,
    totalInvoiced: Number(totals.total_invoiced_toman) || 0,
    estimatedTotal,
    payableTotal,
    totalPaid: Number(totals.total_paid_toman) || 0
  };
}

function recalculateSettlementStatus(db, listId, options) {
  const state = getFinancialState(db, listId, options);
  const unfinished = db.prepare(`SELECT
    COALESCE((SELECT SUM(dli.delivered_quantity - COALESCE((SELECT SUM(rei.healthy_quantity + rei.damaged_quantity)
      FROM return_event_items rei WHERE rei.delivery_list_item_id = dli.id AND rei.deleted_at IS NULL), 0))
      FROM delivery_list_items dli WHERE dli.delivery_list_id = ? AND dli.deleted_at IS NULL), 0) AS remaining,
    (SELECT COUNT(*) FROM return_event_items rei
      JOIN delivery_list_items dli ON dli.id = rei.delivery_list_item_id
      WHERE dli.delivery_list_id = ? AND rei.deleted_at IS NULL AND rei.invoice_excluded_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM invoice_lines il WHERE il.return_event_item_id = rei.id
          AND il.deleted_at IS NULL AND il.line_type = 'RENTAL')) AS unbilled
  `).get(listId, listId);
  const fullyBilled = Number(unfinished.remaining) === 0 && Number(unfinished.unbilled) === 0
    && state.totalInvoiced > 0;
  const status = state.totalPaid === 0
    ? 'UNPAID'
    : fullyBilled && state.payableTotal > 0 && state.totalPaid >= state.payableTotal
      ? 'PAID'
      : 'PARTIAL';
  db.prepare(`
    UPDATE delivery_lists
    SET settlement_status = ?, updated_at = CURRENT_TIMESTAMP, version = version + 1
    WHERE id = ?
  `).run(status, state.list.id);
  db.prepare(`
    UPDATE invoices
    SET settlement_status = ?, updated_at = CURRENT_TIMESTAMP, version = version + 1
    WHERE delivery_list_id = ? AND status = 'ISSUED' AND deleted_at IS NULL
  `).run(status, state.list.id);
  if (status === 'PAID' && state.list.settlement_status !== 'PAID'
    && db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'settlement_events'").get()) {
    const invoiceIds = db.prepare(`SELECT id FROM invoices
      WHERE delivery_list_id = ? AND status = 'ISSUED' AND deleted_at IS NULL ORDER BY id`)
      .all(state.list.id).map((invoice) => invoice.id);
    if (invoiceIds.length) db.prepare(`INSERT INTO settlement_events
      (delivery_list_id, invoice_count, invoice_ids_json, total_paid_toman)
      VALUES (?, ?, ?, ?)`).run(state.list.id, invoiceIds.length, JSON.stringify(invoiceIds), state.totalPaid);
  }
  return {
    settlement_status: status,
    total_invoiced_toman: state.totalInvoiced,
    estimated_total_toman: state.estimatedTotal,
    payable_total_toman: state.payableTotal,
    total_paid_toman: state.totalPaid,
    balance_toman: Math.max(0, state.payableTotal - state.totalPaid),
    credit_toman: Math.max(0, state.totalPaid - state.payableTotal)
  };
}

function createDeliverySettlementService(db) {
  const hasBankAccount = Boolean(db.prepare("SELECT 1 FROM pragma_table_info('payments') WHERE name = 'bank_account_id'").get());
  function getSummary(listId) {
    const state = getFinancialState(db, listId);
    const invoices = db.prepare(`
      SELECT id, invoice_number, invoice_type, final_amount_toman, settlement_status,
             issued_at
      FROM invoices
      WHERE delivery_list_id = ? AND status = 'ISSUED' AND deleted_at IS NULL
      ORDER BY issued_at, id
    `).all(state.list.id);
    const payments = db.prepare(`
      SELECT payments.id, payments.invoice_id, payments.amount_toman,
             payments.payment_method, payments.reference_number, payments.paid_at,
              ${hasBankAccount ? 'payments.bank_account_id' : 'NULL AS bank_account_id'},
             payments.notes, payments.created_at, payments.voided_at,
             invoices.invoice_number,
             COALESCE(receiver.display_name, receiver.username) AS received_by_name,
             COALESCE(voider.display_name, voider.username) AS voided_by_name
      FROM payments
      JOIN users receiver ON receiver.id = payments.received_by_user_id
      LEFT JOIN users voider ON voider.id = payments.voided_by_user_id
      LEFT JOIN invoices ON invoices.id = payments.invoice_id
      WHERE payments.delivery_list_id = ?
      ORDER BY payments.paid_at DESC, payments.id DESC
    `).all(state.list.id);
    return {
      list: state.list,
      invoices,
      payments,
      total_invoiced_toman: state.totalInvoiced,
      estimated_total_toman: state.estimatedTotal,
      payable_total_toman: state.payableTotal,
      total_paid_toman: state.totalPaid,
      balance_toman: Math.max(0, state.payableTotal - state.totalPaid),
      credit_toman: Math.max(0, state.totalPaid - state.payableTotal)
    };
  }

  function recordPayment(listId, payload = {}, actorUserId) {
    const state = getFinancialState(db, listId);
    const amount = Number(payload.amount_toman);
    if (!Number.isInteger(amount) || amount < 1) {
      throw new DeliveryListDraftError('مبلغ پرداخت باید بیشتر از صفر باشد');
    }
    const method = String(payload.payment_method || 'OTHER').toUpperCase();
    if (!['CASH', 'POS', 'CARD_TRANSFER', 'OTHER'].includes(method)) {
      throw new DeliveryListDraftError('روش پرداخت نامعتبر است');
    }
    const bankAccountId = payload.bank_account_id ? Number(payload.bank_account_id) : null;
    if (hasBankAccount && method !== 'CASH' && !bankAccountId) {
      throw new DeliveryListDraftError('حساب مقصد را انتخاب کنید');
    }
    if (hasBankAccount && bankAccountId
      && !db.prepare('SELECT id FROM bank_accounts WHERE id = ? AND is_active = 1').get(bankAccountId)) {
      throw new DeliveryListDraftError('حساب مقصد نامعتبر است');
    }
    const paidAtDate = new Date(payload.paid_at);
    if (Number.isNaN(paidAtDate.getTime())) throw new DeliveryListDraftError('تاریخ و ساعت پرداخت نامعتبر است');
    const invoiceId = nullableId(payload.invoice_id);
    if (invoiceId) {
      const invoice = db.prepare(`
        SELECT id FROM invoices
        WHERE id = ? AND delivery_list_id = ? AND status = 'ISSUED' AND deleted_at IS NULL
      `).get(invoiceId, state.list.id);
      if (!invoice) throw new DeliveryListDraftError('فاکتور انتخاب‌شده متعلق به این لیست نیست', 404);
    }

    let paymentId;
    const save = db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO payments (
          delivery_list_id, invoice_id, amount_toman, payment_method,
          reference_number, paid_at, received_by_user_id, notes${hasBankAccount ? ', bank_account_id' : ''}
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?${hasBankAccount ? ', ?' : ''})
      `).run(
        state.list.id,
        invoiceId,
        amount,
        method,
        nullableText(payload.reference_number),
        paidAtDate.toISOString(),
        actorUserId,
        nullableText(payload.notes),
        ...(hasBankAccount ? [bankAccountId] : [])
      );
      paymentId = Number(result.lastInsertRowid);
      const settlement = recalculateSettlementStatus(db, state.list.id);
      db.prepare(`
        INSERT INTO audit_logs (
          actor_user_id, entity_type, entity_id, action, after_json, metadata_json
        ) VALUES (?, 'PAYMENT', ?, 'RECORD_PAYMENT', ?, ?)
      `).run(
        actorUserId,
        String(paymentId),
        JSON.stringify({ amount_toman: amount, payment_method: method, paid_at: paidAtDate.toISOString() }),
        JSON.stringify({ delivery_list_id: state.list.id, invoice_id: invoiceId, settlement_status: settlement.settlement_status })
      );
    });
    save();
    return getSummary(state.list.id);
  }

  function voidPayment(listId, paymentId, actorUserId) {
    const state = getFinancialState(db, listId);
    const payment = db.prepare(`
      SELECT id, amount_toman, voided_at
      FROM payments WHERE id = ? AND delivery_list_id = ?
    `).get(paymentId, state.list.id);
    if (!payment) throw new DeliveryListDraftError('پرداخت پیدا نشد', 404);
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'customer_payment_allocations'").get()
      && db.prepare('SELECT 1 FROM customer_payment_allocations WHERE payment_id = ?').get(paymentId)) {
      throw new DeliveryListDraftError('این پرداخت از حساب مشتری تخصیص یافته است؛ آن را از صفحه حساب مشتری باطل کنید', 409);
    }
    if (payment.voided_at) throw new DeliveryListDraftError('این پرداخت قبلاً باطل شده است', 409);

    const voidTransaction = db.transaction(() => {
      const result = db.prepare(`
        UPDATE payments
        SET voided_at = CURRENT_TIMESTAMP, voided_by_user_id = ?
        WHERE id = ? AND delivery_list_id = ? AND voided_at IS NULL
      `).run(actorUserId, payment.id, state.list.id);
      if (result.changes !== 1) throw new DeliveryListDraftError('ابطال پرداخت انجام نشد', 409);
      const settlement = recalculateSettlementStatus(db, state.list.id);
      db.prepare(`
        INSERT INTO audit_logs (
          actor_user_id, entity_type, entity_id, action, before_json, after_json, metadata_json
        ) VALUES (?, 'PAYMENT', ?, 'VOID_PAYMENT', ?, ?, ?)
      `).run(
        actorUserId,
        String(payment.id),
        JSON.stringify({ voided_at: null, amount_toman: payment.amount_toman }),
        JSON.stringify({ voided: true }),
        JSON.stringify({ delivery_list_id: state.list.id, settlement_status: settlement.settlement_status })
      );
    });
    voidTransaction();
    return getSummary(state.list.id);
  }

  function restorePayment(listId, paymentId, actorUserId) {
    const state = getFinancialState(db, listId);
    const payment = db.prepare('SELECT id, invoice_id, amount_toman, voided_at FROM payments WHERE id = ? AND delivery_list_id = ?')
      .get(paymentId, state.list.id);
    if (!payment || !payment.voided_at) throw new DeliveryListDraftError('پرداخت باطل‌شده پیدا نشد', 404);
    const directlyRecorded = db.prepare(`SELECT 1 FROM audit_logs
      WHERE entity_type = 'PAYMENT' AND entity_id = ? AND action = 'RECORD_PAYMENT' LIMIT 1`)
      .get(String(payment.id));
    if (!directlyRecorded) throw new DeliveryListDraftError('این پرداخت از حساب مشتری تخصیص یافته است و باید از همان مسیر بازیابی شود', 409);
    if (payment.invoice_id && !db.prepare("SELECT 1 FROM invoices WHERE id = ? AND status = 'ISSUED' AND deleted_at IS NULL")
      .get(payment.invoice_id)) {
      throw new DeliveryListDraftError('فاکتور مرتبط با این پرداخت دیگر فعال نیست', 409);
    }
    db.transaction(() => {
      db.prepare('UPDATE payments SET voided_at = NULL, voided_by_user_id = NULL WHERE id = ?').run(payment.id);
      const settlement = recalculateSettlementStatus(db, state.list.id);
      db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, before_json, after_json, metadata_json)
        VALUES (?, 'PAYMENT', ?, 'RESTORE_PAYMENT', ?, ?, ?)`)
        .run(actorUserId, String(payment.id), JSON.stringify({ voided: true, amount_toman: payment.amount_toman }),
          JSON.stringify({ voided: false }), JSON.stringify({ delivery_list_id: state.list.id,
            settlement_status: settlement.settlement_status }));
    })();
    return getSummary(state.list.id);
  }

  return { getSummary, recordPayment, voidPayment, restorePayment };
}

module.exports = { createDeliverySettlementService, recalculateSettlementStatus };
