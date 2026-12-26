const { DeliveryListDraftError, calculateChargedDays } = require('./deliveryListDraftService');
const { renderInvoicePdf } = require('./invoicePaperRenderer');

function invoiceFileBaseName(invoice) {
  const date = new Date(invoice.delivered_at);
  if (Number.isNaN(date.getTime())) {
    throw new DeliveryListDraftError('تاریخ تحویل فاکتور برای نام‌گذاری فایل نامعتبر است', 409);
  }
  const parts = new Intl.DateTimeFormat('en-u-ca-persian', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Tehran'
  }).formatToParts(date);
  const value = (type) => parts.find((part) => part.type === type)?.value;
  return `f${invoice.invoice_number}-${value('year')}${value('month')}${value('day')}`;
}

function getInvoicePdfData(db, listId, invoiceId) {
  const invoice = db.prepare(`
    SELECT invoices.*, delivery_lists.list_number, delivery_lists.status AS list_status,
           delivery_lists.settlement_status AS list_settlement_status,
           delivery_lists.delivered_at, delivery_lists.completed_at,
           COALESCE(customers.name, delivery_lists.customer_name_snapshot) AS customer_name,
           customers.phone AS customer_phone,
           parent_invoice.invoice_number AS parent_invoice_number,
           COALESCE(issuer.display_name, issuer.username) AS issued_by_name,
           COALESCE(app_settings.collection_name, 'مجموعه من') AS collection_name
    FROM invoices
    JOIN delivery_lists ON delivery_lists.id = invoices.delivery_list_id
    LEFT JOIN customers ON customers.id = delivery_lists.customer_id
    LEFT JOIN invoices parent_invoice ON parent_invoice.id = invoices.parent_invoice_id
    LEFT JOIN users issuer ON issuer.id = invoices.issued_by_user_id
    LEFT JOIN app_settings ON app_settings.id = 1
    WHERE invoices.id = ? AND invoices.delivery_list_id = ?
      AND invoices.status = 'ISSUED' AND invoices.deleted_at IS NULL
      AND delivery_lists.archived_at IS NULL
  `).get(invoiceId, listId);
  if (!invoice) throw new DeliveryListDraftError('فاکتور صادرشده پیدا نشد', 404);

  const lines = db.prepare(`
    SELECT id, description, quantity, billing_from_at, billing_to_at,
           charged_days, unit_price_toman, line_total_toman
    FROM invoice_lines
    WHERE invoice_id = ? AND line_type = 'RENTAL' AND deleted_at IS NULL
    ORDER BY sort_order, id
  `).all(invoice.id);
  const adjustments = db.prepare(`
    SELECT adjustment_type, description, percent_basis_points, amount_toman
    FROM invoice_adjustments
    WHERE invoice_id = ? AND deleted_at IS NULL
    ORDER BY sort_order, id
  `).all(invoice.id);
  const listFinancials = db.prepare(`
    SELECT
      (SELECT COALESCE(SUM(final_amount_toman), 0) FROM invoices
        WHERE delivery_list_id = ? AND status = 'ISSUED' AND deleted_at IS NULL) AS invoiced,
      (SELECT COALESCE(SUM(amount_toman), 0) FROM payments
        WHERE delivery_list_id = ? AND voided_at IS NULL) AS paid
  `).get(listId, listId);
  return {
    invoice,
    lines,
    adjustments,
    list_financials: {
      invoiced_toman: Number(listFinancials.invoiced) || 0,
      paid_toman: Number(listFinancials.paid) || 0,
      balance_toman: Math.max(0, Number(listFinancials.invoiced) - Number(listFinancials.paid))
    }
  };
}

function getProformaPdfData(db, listId) {
  const invoice = db.prepare(`
    SELECT invoices.*, delivery_lists.list_number, delivery_lists.status AS list_status,
           delivery_lists.delivered_at, delivery_lists.expected_return_at,
           delivery_lists.billing_cutoff_minutes_snapshot, delivery_lists.night_before,
           delivery_lists.notes AS list_notes,
           COALESCE(customers.name, delivery_lists.customer_name_snapshot) AS customer_name,
           customers.phone AS customer_phone,
           COALESCE(app_settings.collection_name, 'مجموعه من') AS collection_name
    FROM invoices
    JOIN delivery_lists ON delivery_lists.id = invoices.delivery_list_id
    LEFT JOIN customers ON customers.id = delivery_lists.customer_id
    LEFT JOIN app_settings ON app_settings.id = 1
    WHERE invoices.delivery_list_id = ? AND invoices.status = 'PROFORMA'
      AND invoices.deleted_at IS NULL AND delivery_lists.archived_at IS NULL
    ORDER BY invoices.id DESC LIMIT 1
  `).get(listId);
  if (!invoice) throw new DeliveryListDraftError('پیش‌فاکتور این لیست پیدا نشد', 404);
  if (!invoice.delivered_at || !invoice.expected_return_at) {
    throw new DeliveryListDraftError('برای ساخت پیش‌فاکتور، تاریخ تحویل و برگشت را کامل کنید', 409);
  }

  const chargedDays = calculateChargedDays({
    deliveredAt: invoice.delivered_at,
    returnedAt: invoice.expected_return_at,
    cutoffMinutes: Number(invoice.billing_cutoff_minutes_snapshot),
    nightBefore: Boolean(invoice.night_before)
  });
  const items = db.prepare(`
    SELECT id, product_name_snapshot, delivered_quantity, daily_price_toman
    FROM delivery_list_items
    WHERE delivery_list_id = ? AND deleted_at IS NULL
    ORDER BY id
  `).all(listId);
  if (!items.length) throw new DeliveryListDraftError('پیش‌فاکتور هیچ محصولی ندارد', 409);

  const lines = items.map((item) => ({
    id: item.id,
    description: item.product_name_snapshot,
    quantity: Number(item.delivered_quantity),
    billing_from_at: invoice.delivered_at,
    billing_to_at: invoice.expected_return_at,
    charged_days: chargedDays,
    unit_price_toman: Number(item.daily_price_toman),
    line_total_toman: Number(item.delivered_quantity) * chargedDays * Number(item.daily_price_toman)
  }));
  const total = lines.reduce((sum, line) => sum + line.line_total_toman, 0);
  return {
    invoice: {
      ...invoice,
      _document_type: 'PROFORMA',
      invoice_number: invoice.list_number,
      parent_invoice_number: null,
      notes: invoice.list_notes,
      subtotal_toman: total,
      extra_charges_toman: 0,
      discount_amount_toman: 0,
      final_amount_toman: total
    },
    lines,
    adjustments: [],
    list_financials: { invoiced_toman: 0, paid_toman: 0, balance_toman: 0 }
  };
}

function createInvoicePdfService(db) {
  async function generate(listId, invoiceId) {
    const data = getInvoicePdfData(db, listId, invoiceId);
    const buffer = await renderInvoicePdf(data);
    return { buffer, filename: `${invoiceFileBaseName(data.invoice)}.pdf`, data };
  }
  async function generateProforma(listId) {
    const data = getProformaPdfData(db, listId);
    const buffer = await renderInvoicePdf(data);
    return { buffer, filename: `proforma-${data.invoice.list_number}.pdf`, data };
  }
  return {
    generate,
    generateProforma,
    getInvoicePdfData: (listId, invoiceId) => getInvoicePdfData(db, listId, invoiceId),
    getProformaPdfData: (listId) => getProformaPdfData(db, listId)
  };
}

module.exports = {
  createInvoicePdfService,
  renderInvoicePdf,
  getInvoicePdfData,
  getProformaPdfData
};
