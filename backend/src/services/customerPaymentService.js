const { createDeliverySettlementService, recalculateSettlementStatus } = require('./deliverySettlementService');

function createCustomerPaymentService(db) {
  function getAccount(customerId) {
    const customer = db.prepare('SELECT id, name FROM customers WHERE id = ? AND deleted_at IS NULL').get(customerId);
    if (!customer) throw new Error('مشتری پیدا نشد');
    const payments = db.prepare(`
      SELECT cp.*, ba.label AS bank_account_name,
             COALESCE(u.display_name, u.username) AS received_by_name,
             COALESCE((SELECT SUM(a.amount_toman) FROM customer_payment_allocations a
               WHERE a.customer_payment_id = cp.id), 0)
               + COALESCE((SELECT SUM(a.amount_toman) FROM customer_invoice_allocations a
               WHERE a.customer_payment_id = cp.id), 0) AS allocated_toman
      FROM customer_payments cp
      LEFT JOIN bank_accounts ba ON ba.id = cp.bank_account_id
      JOIN users u ON u.id = cp.received_by_user_id
      WHERE cp.customer_id = ? ORDER BY cp.paid_at DESC, cp.id DESC
    `).all(customer.id);
    const listAllocations = db.prepare(`SELECT a.customer_payment_id, a.amount_toman,
      dl.list_number AS reference, 'LIST' AS target_type
      FROM customer_payment_allocations a JOIN customer_payments cp ON cp.id = a.customer_payment_id
      JOIN delivery_lists dl ON dl.id = a.delivery_list_id
      WHERE cp.customer_id = ? AND cp.voided_at IS NULL`).all(customer.id);
    const invoiceAllocations = db.prepare(`SELECT a.customer_payment_id, a.amount_toman,
      COALESCE(i.invoice_number, CAST(i.id AS TEXT)) AS reference, 'INVOICE' AS target_type
      FROM customer_invoice_allocations a JOIN customer_payments cp ON cp.id = a.customer_payment_id
      JOIN invoices i ON i.id = a.invoice_id
      WHERE cp.customer_id = ? AND cp.voided_at IS NULL`).all(customer.id);
    const allocationsByPayment = new Map();
    for (const allocation of [...listAllocations, ...invoiceAllocations]) {
      const current = allocationsByPayment.get(allocation.customer_payment_id) || [];
      current.push(allocation);
      allocationsByPayment.set(allocation.customer_payment_id, current);
    }
    return { customer, payments: payments.map((payment) => ({
      ...payment, credit_toman: payment.voided_at ? 0 : payment.amount_toman - payment.allocated_toman,
      allocations: allocationsByPayment.get(payment.id) || []
    })) };
  }

  function allocateCredit(customerId) {
    const settlement = createDeliverySettlementService(db);
    const lists = db.prepare(`SELECT id, delivered_at AS debt_at FROM delivery_lists
      WHERE customer_id = ? AND archived_at IS NULL
        AND EXISTS (SELECT 1 FROM invoices WHERE delivery_list_id = delivery_lists.id
          AND status = 'ISSUED' AND deleted_at IS NULL)
      ORDER BY delivered_at, id`).all(customerId).map((row) => ({ ...row, type: 'LIST' }));
    const invoices = db.prepare(`SELECT id, invoice_type, price, final_amount_toman,
      COALESCE(issued_at, date) AS debt_at FROM invoices
      WHERE customer_id = ? AND delivery_list_id IS NULL AND deleted_at IS NULL
        AND ((invoice_type = 'LEGACY' AND COALESCE(is_settled, 0) = 0)
          OR (invoice_type <> 'LEGACY' AND status = 'ISSUED' AND settlement_status <> 'PAID'))
      ORDER BY debt_at, id`).all(customerId).map((row) => ({ ...row, type: 'INVOICE' }));
    const targets = [...lists, ...invoices].sort((a, b) => {
      const left = Date.parse(a.debt_at || '') || 0;
      const right = Date.parse(b.debt_at || '') || 0;
      return left - right || a.id - b.id;
    });
    const credits = db.prepare(`SELECT cp.*, cp.amount_toman
      - COALESCE((SELECT SUM(a.amount_toman) FROM customer_payment_allocations a
        WHERE a.customer_payment_id = cp.id), 0)
      - COALESCE((SELECT SUM(a.amount_toman) FROM customer_invoice_allocations a
        WHERE a.customer_payment_id = cp.id), 0) AS remaining
      FROM customer_payments cp WHERE cp.customer_id = ? AND cp.voided_at IS NULL
      ORDER BY cp.paid_at, cp.id`).all(customerId);
    for (const target of targets) {
      let due = target.type === 'LIST' ? settlement.getSummary(target.id).balance_toman
        : Math.max(0, Number(target.invoice_type === 'LEGACY' ? target.price : target.final_amount_toman)
          - Number(db.prepare(`SELECT COALESCE(SUM(a.amount_toman), 0) AS total
            FROM customer_invoice_allocations a JOIN customer_payments cp ON cp.id = a.customer_payment_id
            WHERE a.invoice_id = ? AND cp.voided_at IS NULL`).get(target.id).total));
      for (const credit of credits) {
        if (due <= 0) break;
        const amount = Math.min(due, credit.remaining);
        if (amount <= 0) continue;
        if (target.type === 'LIST') {
          const inserted = db.prepare(`INSERT INTO payments
            (delivery_list_id, invoice_id, amount_toman, payment_method, reference_number,
             paid_at, received_by_user_id, notes, bank_account_id) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)`)
            .run(target.id, amount, credit.payment_method, credit.reference_number,
              credit.paid_at, credit.received_by_user_id, credit.notes, credit.bank_account_id);
          db.prepare(`INSERT INTO customer_payment_allocations
            (customer_payment_id, delivery_list_id, amount_toman, payment_id)
            VALUES (?, ?, ?, ?)`).run(credit.id, target.id, amount, inserted.lastInsertRowid);
        } else {
          db.prepare(`INSERT INTO customer_invoice_allocations
            (customer_payment_id, invoice_id, amount_toman) VALUES (?, ?, ?)`)
            .run(credit.id, target.id, amount);
        }
        credit.remaining -= amount;
        due -= amount;
      }
      if (target.type === 'LIST') recalculateSettlementStatus(db, target.id);
      else recalculateStandaloneInvoice(target.id);
    }
  }

  function recalculateStandaloneInvoice(invoiceId) {
    const invoice = db.prepare('SELECT id, invoice_type, price, final_amount_toman FROM invoices WHERE id = ?').get(invoiceId);
    const paid = Number(db.prepare(`SELECT COALESCE(SUM(a.amount_toman), 0) AS total
      FROM customer_invoice_allocations a JOIN customer_payments cp ON cp.id = a.customer_payment_id
      WHERE a.invoice_id = ? AND cp.voided_at IS NULL`).get(invoiceId).total);
    const payable = Number(invoice.invoice_type === 'LEGACY' ? invoice.price : invoice.final_amount_toman) || 0;
    const status = paid >= payable && payable > 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';
    if (invoice.invoice_type === 'LEGACY') {
      db.prepare('UPDATE invoices SET is_settled = ?, settlement_status = ? WHERE id = ?')
        .run(status === 'PAID' ? 1 : 0, status, invoiceId);
    } else {
      db.prepare('UPDATE invoices SET settlement_status = ? WHERE id = ?').run(status, invoiceId);
    }
  }

  function currentBalance(customerId) {
    const settlement = createDeliverySettlementService(db);
    const activeLists = db.prepare(`SELECT id FROM delivery_lists
      WHERE customer_id = ? AND archived_at IS NULL AND status <> 'DRAFT'`).all(customerId);
    let due = activeLists.reduce((sum, list) => sum + settlement.getSummary(list.id).balance_toman, 0);
    const standalone = db.prepare(`SELECT i.invoice_type, i.price, i.final_amount_toman,
      COALESCE((SELECT SUM(a.amount_toman) FROM customer_invoice_allocations a
        JOIN customer_payments cp ON cp.id = a.customer_payment_id
        WHERE a.invoice_id = i.id AND cp.voided_at IS NULL), 0) AS allocated_toman
      FROM invoices i WHERE i.customer_id = ? AND i.delivery_list_id IS NULL
        AND i.deleted_at IS NULL AND ((i.invoice_type = 'LEGACY' AND COALESCE(i.is_settled, 0) = 0)
          OR (i.invoice_type <> 'LEGACY' AND i.status = 'ISSUED' AND i.settlement_status <> 'PAID'))`).all(customerId);
    due += standalone.reduce((sum, invoice) => sum + Math.max(0,
      Number(invoice.invoice_type === 'LEGACY' ? invoice.price : invoice.final_amount_toman)
      - Number(invoice.allocated_toman)), 0);
    const unallocated = db.prepare(`SELECT COALESCE(SUM(cp.amount_toman
      - COALESCE((SELECT SUM(a.amount_toman) FROM customer_payment_allocations a
        WHERE a.customer_payment_id = cp.id), 0)
      - COALESCE((SELECT SUM(a.amount_toman) FROM customer_invoice_allocations a
        WHERE a.customer_payment_id = cp.id), 0)), 0) AS total
      FROM customer_payments cp WHERE cp.customer_id = ? AND cp.voided_at IS NULL`).get(customerId).total;
    return { balance: Math.max(0, due - Number(unallocated)), credit: Math.max(0, Number(unallocated) - due) };
  }

  function record(customerId, payload, actorUserId) {
    const amount = Number(payload.amount_toman);
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('مبلغ پرداخت نامعتبر است');
    if (!['CASH', 'POS', 'CARD_TRANSFER', 'OTHER'].includes(payload.payment_method)) throw new Error('روش پرداخت نامعتبر است');
    const paidAt = new Date(payload.paid_at);
    if (Number.isNaN(paidAt.getTime())) throw new Error('تاریخ پرداخت نامعتبر است');
    const bankAccountId = payload.bank_account_id ? Number(payload.bank_account_id) : null;
    if (payload.payment_method !== 'CASH' && !bankAccountId) throw new Error('حساب مقصد را انتخاب کنید');
    if (bankAccountId && !db.prepare('SELECT id FROM bank_accounts WHERE id = ? AND is_active = 1').get(bankAccountId)) {
      throw new Error('حساب مقصد نامعتبر است');
    }
    if (!db.prepare('SELECT id FROM customers WHERE id = ? AND deleted_at IS NULL').get(customerId)) throw new Error('مشتری پیدا نشد');
    db.transaction(() => {
      const result = db.prepare(`INSERT INTO customer_payments
        (customer_id, bank_account_id, amount_toman, payment_method, reference_number,
         paid_at, received_by_user_id, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(customerId, bankAccountId, amount, payload.payment_method,
          payload.reference_number || null, paidAt.toISOString(), actorUserId, payload.notes || null);
      allocateCredit(customerId);
      const balance = currentBalance(customerId);
      db.prepare(`UPDATE customer_payments SET balance_after_toman = ?, credit_after_toman = ? WHERE id = ?`)
        .run(balance.balance, balance.credit, result.lastInsertRowid);
      db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, after_json)
        VALUES (?, 'CUSTOMER_PAYMENT', ?, 'RECORD_CUSTOMER_PAYMENT', ?)`)
        .run(actorUserId, String(result.lastInsertRowid), JSON.stringify({ customer_id: customerId, amount_toman: amount }));
    })();
    return getAccount(customerId);
  }

  function voidPayment(customerId, paymentId, actorUserId) {
    const payment = db.prepare('SELECT * FROM customer_payments WHERE id = ? AND customer_id = ?').get(paymentId, customerId);
    if (!payment || payment.voided_at) throw new Error('پرداخت فعال پیدا نشد');
    db.transaction(() => {
      db.prepare('UPDATE customer_payments SET voided_at = CURRENT_TIMESTAMP, voided_by_user_id = ? WHERE id = ?')
        .run(actorUserId, payment.id);
      const allocations = db.prepare('SELECT * FROM customer_payment_allocations WHERE customer_payment_id = ?').all(payment.id);
      for (const allocation of allocations) {
        db.prepare('UPDATE payments SET voided_at = CURRENT_TIMESTAMP, voided_by_user_id = ? WHERE id = ?')
          .run(actorUserId, allocation.payment_id);
        recalculateSettlementStatus(db, allocation.delivery_list_id, { includeArchived: true });
      }
      const invoiceAllocations = db.prepare('SELECT DISTINCT invoice_id FROM customer_invoice_allocations WHERE customer_payment_id = ?')
        .all(payment.id);
      invoiceAllocations.forEach((allocation) => recalculateStandaloneInvoice(allocation.invoice_id));
      db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, before_json, after_json)
        VALUES (?, 'CUSTOMER_PAYMENT', ?, 'VOID_CUSTOMER_PAYMENT', ?, ?)`)
        .run(actorUserId, String(payment.id), JSON.stringify({ amount_toman: payment.amount_toman }), JSON.stringify({ voided: true }));
    })();
    return getAccount(customerId);
  }
  function restorePayment(paymentId, actorUserId) {
    const payment = db.prepare('SELECT * FROM customer_payments WHERE id = ?').get(paymentId);
    if (!payment || !payment.voided_at) throw new Error('پرداخت باطل‌شده پیدا نشد');
    db.transaction(() => {
      // Old allocation rows refer to voided payment entries. Keep those entries for the audit trail,
      // then allocate the restored amount against the customer's current open debts.
      db.prepare('DELETE FROM customer_payment_allocations WHERE customer_payment_id = ?').run(payment.id);
      const invoiceAllocations = db.prepare('SELECT DISTINCT invoice_id FROM customer_invoice_allocations WHERE customer_payment_id = ?')
        .all(payment.id);
      db.prepare('DELETE FROM customer_invoice_allocations WHERE customer_payment_id = ?').run(payment.id);
      invoiceAllocations.forEach((allocation) => recalculateStandaloneInvoice(allocation.invoice_id));
      db.prepare('UPDATE customer_payments SET voided_at = NULL, voided_by_user_id = NULL WHERE id = ?').run(payment.id);
      allocateCredit(payment.customer_id);
      db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action, before_json, after_json)
        VALUES (?, 'CUSTOMER_PAYMENT', ?, 'RESTORE_CUSTOMER_PAYMENT', ?, ?)`)
        .run(actorUserId, String(payment.id), JSON.stringify({ voided: true }),
          JSON.stringify({ customer_id: payment.customer_id, amount_toman: payment.amount_toman, voided: false }));
    })();
    return getAccount(payment.customer_id);
  }
  return { getAccount, record, voidPayment, restorePayment, allocateCredit,
    recalculateStandaloneInvoice };
}
module.exports = { createCustomerPaymentService };
