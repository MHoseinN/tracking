const { getInvoicePdfData } = require('./invoicePdfService');
const { createInvoiceImageService } = require('./invoiceImageService');
const { createDeliveryInvoiceService } = require('./deliveryInvoiceService');
const { DeliveryListDraftError } = require('./deliveryListDraftService');

function persianDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-u-ca-persian', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Tehran'
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}/${part('month')}/${part('day')}`;
}

function money(value) {
  return Number(value || 0).toLocaleString('en-US');
}

function invoiceContent(db, listId, invoiceId, salutation = 'MR') {
  if (!['MR', 'MS'].includes(salutation)) throw new DeliveryListDraftError('عنوان مخاطب نامعتبر است', 400);
  const data = getInvoicePdfData(db, listId, invoiceId);
  const { invoice, lines, adjustments } = data;
  const customer = invoice.customer_name || 'مشتری';
  const items = lines.map((line) => Number(line.quantity) === 1
    ? line.description : `${Number(line.quantity)} عدد ${line.description}`);
  const extras = adjustments.filter((item) => ['DAMAGE', 'TRANSPORT', 'OTHER'].includes(item.adjustment_type))
    .map((item) => item.description);
  const days = [...new Set(lines.map((line) => Number(line.charged_days)).filter(Boolean))];
  const daysText = days.length === 1 ? ` (${days[0]} روز)` : '';
  const text = [
    `🧾 تجهیزات ${salutation === 'MS' ? 'خانم' : 'آقای'} «${customer}»`,
    `📅 تاریخ ${persianDate(invoice.issued_at)}${daysText}`,
    `🔖 شماره لیست: ${invoice.list_number || '—'}`,
    '',
    `🎬 ${[...items, ...extras].join(' + ') || 'اقلام فاکتور'}`,
    '',
    `🧮 ${money(invoice.final_amount_toman)} تومان`
  ].join('\n');
  return { invoice, text };
}

function latestDispatch(db, invoiceId) {
  return db.prepare(`SELECT id, format, status, provider_message_id, error_message, created_at, confirmed_at
    FROM eitaa_invoice_dispatches WHERE invoice_id = ? ORDER BY id DESC LIMIT 1`).get(invoiceId) || null;
}

function safeProviderMessage(value, token, chatId) {
  const raw = typeof value === 'string' ? value : value?.message || '';
  let message = String(raw).slice(0, 500);
  for (const secret of [token, chatId]) {
    if (secret) message = message.replaceAll(secret, '[hidden]');
  }
  return message.slice(0, 300) || null;
}

async function callEitaa(method, fields, file) {
  const token = process.env.EITAAYAR_TOKEN?.trim();
  const chatId = process.env.EITAAYAR_CHAT_ID?.trim();
  if (!token || !chatId) throw new DeliveryListDraftError('توکن یا شناسه گروه ایتا در تنظیمات سرور ثبت نشده است', 503);
  const form = new FormData();
  form.set('chat_id', chatId);
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  if (file) form.set('file', new Blob([file], { type: 'image/png' }), 'invoice.png');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`https://eitaayar.ir/api/${encodeURIComponent(token)}/${method}`, {
      method: 'POST', body: form, signal: controller.signal
    });
    const result = await response.json().catch(() => null);
    const accepted = response.ok && (result?.ok === true || result?.status === 'success');
    const providerError = safeProviderMessage(result?.description || result?.error || result?.message, token, chatId);
    return {
      accepted,
      uncertain: !result || response.status >= 500,
      error: accepted ? null : providerError || (result ? `ایتایار درخواست را نپذیرفت (HTTP ${response.status})` : 'پاسخ ایتایار قابل خواندن نبود؛ گروه را بررسی کنید'),
      messageId: String(result?.result?.message_id || result?.message_id || '') || null
    };
  } finally { clearTimeout(timeout); }
}

function createEitaaInvoiceService(db) {
  const invoices = createDeliveryInvoiceService(db);
  const images = createInvoiceImageService(db);

  function preview(listId, invoiceId, salutation = 'MR') {
    const content = invoiceContent(db, listId, invoiceId, salutation);
    return { text: content.text, dispatch: latestDispatch(db, invoiceId) };
  }

  async function send(listId, invoiceId, format, actorUserId, salutation = 'MR', editedText) {
    if (!['TEXT', 'IMAGE'].includes(format)) throw new DeliveryListDraftError('قالب فاکتور نامعتبر است', 400);
    if (!process.env.EITAAYAR_TOKEN?.trim() || !process.env.EITAAYAR_CHAT_ID?.trim()) {
      throw new DeliveryListDraftError('توکن یا شناسه گروه ایتا در تنظیمات سرور ثبت نشده است', 503);
    }
    const content = invoiceContent(db, listId, invoiceId, salutation);
    const messageText = format === 'TEXT' && editedText !== undefined ? String(editedText) : content.text;
    if (format === 'TEXT' && (!messageText.trim() || messageText.length > 3900)) {
      throw new DeliveryListDraftError('متن پیام باید بین ۱ تا ۳۹۰۰ نویسه باشد', 400);
    }
    if (invoices.getInvoice(listId, invoiceId).eitaa_issued_at) {
      throw new DeliveryListDraftError('صدور این فاکتور قبلاً تأیید شده است', 409);
    }
    const previous = latestDispatch(db, invoiceId);
    if (previous && ['SENDING', 'AWAITING_CONFIRMATION', 'UNCERTAIN'].includes(previous.status)) {
      throw new DeliveryListDraftError('ابتدا نتیجه ارسال قبلی را در گروه بررسی و تأیید کنید', 409);
    }
    const file = format === 'IMAGE' ? await images.generate(listId, invoiceId) : null;
    let row;
    try {
      row = db.prepare(`INSERT INTO eitaa_invoice_dispatches
        (invoice_id, format, status, created_by_user_id)
        VALUES (?, ?, 'SENDING', ?)`).run(invoiceId, format, actorUserId);
    } catch (error) {
      if (error.code?.startsWith('SQLITE_CONSTRAINT')) {
        throw new DeliveryListDraftError('ابتدا نتیجه ارسال قبلی را در گروه بررسی و تأیید کنید', 409);
      }
      throw error;
    }
    let result;
    let status;
    try {
      result = await callEitaa(format === 'TEXT' ? 'sendMessage' : 'sendFile',
        format === 'TEXT' ? { text: messageText } : { caption: `فاکتور ${content.invoice.invoice_number}` }, file);
      status = result.accepted ? 'AWAITING_CONFIRMATION' : (result.uncertain ? 'UNCERTAIN' : 'FAILED');
    } catch (error) {
      status = 'UNCERTAIN';
      result = { error: 'ارتباط با ایتایار قطع شد؛ پیش از ارسال مجدد گروه را بررسی کنید' };
    }
    db.prepare(`UPDATE eitaa_invoice_dispatches SET status = ?, provider_message_id = ?, error_message = ? WHERE id = ?`)
      .run(status, result?.messageId || null, result?.error || null, row.lastInsertRowid);
    db.prepare(`INSERT INTO audit_logs
      (actor_user_id, entity_type, entity_id, action, after_json, metadata_json)
      VALUES (?, 'INVOICE', ?, 'EITAA_SEND_ATTEMPT', ?, ?)`)
      .run(actorUserId, String(invoiceId), JSON.stringify({ status, format }),
        JSON.stringify({ delivery_list_id: Number(listId), dispatch_id: Number(row.lastInsertRowid) }));
    return { dispatch: latestDispatch(db, invoiceId), error: result?.error || null,
      invoice_id: Number(invoiceId), list_id: Number(listId) };
  }

  function confirm(listId, invoiceId, delivered, actorUserId) {
    const currentInvoice = invoices.getInvoice(listId, invoiceId);
    const dispatch = latestDispatch(db, invoiceId);
    if (!dispatch || !['SENDING', 'AWAITING_CONFIRMATION', 'UNCERTAIN'].includes(dispatch.status)) {
      throw new DeliveryListDraftError('ارسال در انتظار تأییدی برای این فاکتور وجود ندارد', 409);
    }
    if (dispatch.status === 'SENDING' && Date.now() - Date.parse(`${dispatch.created_at.replace(' ', 'T')}Z`) < 60000) {
      throw new DeliveryListDraftError('درخواست ارسال هنوز در حال انجام است؛ کمی بعد نتیجه را بررسی کنید', 409);
    }
    db.transaction(() => {
      db.prepare(`UPDATE eitaa_invoice_dispatches
        SET status = ?, confirmed_at = CURRENT_TIMESTAMP, confirmed_by_user_id = ? WHERE id = ?`)
        .run(delivered ? 'CONFIRMED' : 'NOT_DELIVERED', actorUserId, dispatch.id);
      if (delivered) markIssued(listId, currentInvoice, actorUserId, 'API');
      else db.prepare(`INSERT INTO audit_logs
      (actor_user_id, entity_type, entity_id, action, after_json, metadata_json)
      VALUES (?, 'INVOICE', ?, 'EITAA_SEND_REJECTED', ?, ?)`)
        .run(actorUserId, String(invoiceId), JSON.stringify({ dispatch_id: dispatch.id }),
          JSON.stringify({ delivery_list_id: Number(listId) }));
    })();
    const invoice = delivered ? invoices.getInvoice(listId, invoiceId) : currentInvoice;
    return { invoice, dispatch: latestDispatch(db, invoiceId) };
  }

  function markIssued(listId, invoice, actorUserId, method) {
    if (invoice.eitaa_issued_at) throw new DeliveryListDraftError('صدور این فاکتور قبلاً تأیید شده است', 409);
    db.prepare(`UPDATE invoices SET eitaa_issued_at = CURRENT_TIMESTAMP,
      updated_at = CURRENT_TIMESTAMP, version = version + 1 WHERE id = ?`).run(invoice.id);
    require('./deliveryInvoiceService').recalculateInvoiceSendStatus(db, Number(listId));
    db.prepare(`INSERT INTO audit_logs (actor_user_id, entity_type, entity_id, action,
      after_json, metadata_json) VALUES (?, 'INVOICE', ?, 'CONFIRM_EITAA_ISSUE', ?, ?)`)
      .run(actorUserId, String(invoice.id), JSON.stringify({ method, issued: true }),
        JSON.stringify({ delivery_list_id: Number(listId) }));
  }

  function confirmManual(listId, invoiceId, actorUserId) {
    const invoice = invoices.getInvoice(listId, invoiceId);
    db.transaction(() => {
      const dispatch = latestDispatch(db, invoiceId);
      if (dispatch && ['SENDING', 'AWAITING_CONFIRMATION', 'UNCERTAIN'].includes(dispatch.status)) {
        db.prepare(`UPDATE eitaa_invoice_dispatches SET status = 'CONFIRMED',
          confirmed_at = CURRENT_TIMESTAMP, confirmed_by_user_id = ? WHERE id = ?`)
          .run(actorUserId, dispatch.id);
      }
      markIssued(listId, invoice, actorUserId, 'MANUAL');
    })();
    return { invoice: invoices.getInvoice(listId, invoiceId), dispatch: latestDispatch(db, invoiceId) };
  }

  return { preview, send, confirm, confirmManual,
    imageBuffer: (listId, invoiceId) => images.generate(listId, invoiceId) };
}

module.exports = { createEitaaInvoiceService };
