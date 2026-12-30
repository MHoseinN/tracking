const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { validationResult } = require('express-validator');
const deliveryListRoutes = require('../src/routes/deliveryListRoutes');
const {
  DeliveryListDraftError,
  createDeliveryListDraftService,
  calculateChargedDays
} = require('../src/services/deliveryListDraftService');
const { createSettingsService } = require('../src/services/settingsService');
const { createDeliveryInvoiceService } = require('../src/services/deliveryInvoiceService');
const { createDeliverySettlementService } = require('../src/services/deliverySettlementService');
const { getPersianYear } = require('../src/services/workflowNumberingService');
const { createInvoicePdfService } = require('../src/services/invoicePdfService');
const { renderInvoicePdf } = require('../src/services/invoicePaperRenderer');
const { createEitaaInvoiceService } = require('../src/services/eitaaInvoiceService');
const { createReportService } = require('../src/services/reportService');
const { createInternalUserPerformanceService, periodKeys } = require('../src/services/internalUserPerformanceService');

function createDatabase() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL,
      display_name TEXT,
      role TEXT NOT NULL DEFAULT 'ADMIN'
    );
    CREATE TABLE customers (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      deleted_at TEXT
    );
    CREATE TABLE app_settings (
      id INTEGER PRIMARY KEY,
      collection_name TEXT NOT NULL DEFAULT 'مجموعه من',
      timezone TEXT NOT NULL DEFAULT 'Asia/Tehran',
      billing_cutoff_minutes INTEGER NOT NULL,
      list_number_prefix TEXT NOT NULL DEFAULT 'LST',
      invoice_number_prefix TEXT NOT NULL DEFAULT 'INV',
      updated_by_user_id INTEGER,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE product_categories (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE products (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      daily_price_toman INTEGER NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE delivery_lists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_number TEXT,
      customer_id INTEGER,
      customer_name_snapshot TEXT,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      invoice_status TEXT NOT NULL DEFAULT 'NONE',
      invoice_send_status TEXT NOT NULL DEFAULT 'NOT_SENT',
      settlement_status TEXT NOT NULL DEFAULT 'UNPAID',
      delivered_at TEXT,
      expected_return_at TEXT,
      night_before INTEGER NOT NULL DEFAULT 0,
      billing_cutoff_minutes_snapshot INTEGER NOT NULL DEFAULT 660,
      completed_at TEXT,
      notes TEXT,
      created_by_user_id INTEGER NOT NULL,
      delivered_by_user_id INTEGER,
      last_autosaved_at TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      archived_at TEXT,
      FOREIGN KEY (customer_id) REFERENCES customers(id),
      FOREIGN KEY (created_by_user_id) REFERENCES users(id)
    );
    CREATE TABLE delivery_list_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delivery_list_id INTEGER NOT NULL,
      product_id INTEGER,
      product_name_snapshot TEXT NOT NULL,
      daily_price_toman INTEGER NOT NULL,
      delivered_quantity INTEGER NOT NULL,
      remaining_expected_return_at TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TEXT,
      FOREIGN KEY (delivery_list_id) REFERENCES delivery_lists(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id)
    );

    CREATE TABLE invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      price REAL NOT NULL,
      description TEXT,
      notes TEXT,
      delivery_list_id INTEGER,
      parent_invoice_id INTEGER,
      invoice_number TEXT,
      invoice_type TEXT NOT NULL DEFAULT 'LEGACY',
      status TEXT NOT NULL DEFAULT 'ISSUED',
      settlement_status TEXT NOT NULL DEFAULT 'UNPAID',
      send_status TEXT NOT NULL DEFAULT 'NOT_SENT',
      is_settled INTEGER NOT NULL DEFAULT 0,
      subtotal_toman INTEGER NOT NULL DEFAULT 0,
      extra_charges_toman INTEGER NOT NULL DEFAULT 0,
      discount_percent_basis_points INTEGER NOT NULL DEFAULT 0,
      discount_amount_toman INTEGER NOT NULL DEFAULT 0,
      rounding_adjustment_toman INTEGER NOT NULL DEFAULT 0,
      final_amount_toman INTEGER NOT NULL DEFAULT 0,
      issued_at TEXT,
      issued_by_user_id INTEGER,
      updated_at TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id),
      FOREIGN KEY (delivery_list_id) REFERENCES delivery_lists(id)
    );

    CREATE TABLE return_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delivery_list_id INTEGER NOT NULL,
      returned_at TEXT NOT NULL,
      received_by_user_id INTEGER NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TEXT,
      FOREIGN KEY (delivery_list_id) REFERENCES delivery_lists(id),
      FOREIGN KEY (received_by_user_id) REFERENCES users(id)
    );
    CREATE TABLE return_event_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_event_id INTEGER NOT NULL,
      delivery_list_item_id INTEGER NOT NULL,
      healthy_quantity INTEGER NOT NULL DEFAULT 0,
      damaged_quantity INTEGER NOT NULL DEFAULT 0,
      system_calculated_days INTEGER NOT NULL,
      final_charged_days INTEGER NOT NULL,
      day_override_reason TEXT,
      damage_notes TEXT,
      issue_resolved_at TEXT,
      issue_resolved_by_user_id INTEGER,
      invoice_excluded_at TEXT,
      invoice_excluded_by_user_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TEXT,
      FOREIGN KEY (return_event_id) REFERENCES return_events(id),
      FOREIGN KEY (delivery_list_item_id) REFERENCES delivery_list_items(id)
    );
    CREATE UNIQUE INDEX ux_invoices_active_proforma
      ON invoices(delivery_list_id)
      WHERE delivery_list_id IS NOT NULL AND status = 'PROFORMA' AND deleted_at IS NULL;
    CREATE UNIQUE INDEX ux_delivery_lists_number ON delivery_lists(list_number) WHERE list_number IS NOT NULL;
    CREATE UNIQUE INDEX ux_invoices_number ON invoices(invoice_number) WHERE invoice_number IS NOT NULL;

    CREATE TABLE invoice_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      delivery_list_item_id INTEGER,
      return_event_item_id INTEGER,
      line_type TEXT NOT NULL DEFAULT 'RENTAL',
      description TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      billing_from_at TEXT,
      billing_to_at TEXT,
      charged_days INTEGER,
      unit_price_toman INTEGER NOT NULL,
      line_total_toman INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TEXT,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id),
      FOREIGN KEY (delivery_list_item_id) REFERENCES delivery_list_items(id),
      FOREIGN KEY (return_event_item_id) REFERENCES return_event_items(id)
    );
    CREATE UNIQUE INDEX ux_invoice_lines_return_rental
      ON invoice_lines(return_event_item_id)
      WHERE line_type = 'RENTAL' AND return_event_item_id IS NOT NULL AND deleted_at IS NULL;
    CREATE TABLE invoice_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      adjustment_type TEXT NOT NULL,
      description TEXT NOT NULL,
      percent_basis_points INTEGER,
      amount_toman INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TEXT,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id)
    );
    CREATE TABLE payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delivery_list_id INTEGER NOT NULL,
      invoice_id INTEGER,
      amount_toman INTEGER NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'OTHER',
      reference_number TEXT,
      paid_at TEXT NOT NULL,
      received_by_user_id INTEGER NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      voided_at TEXT,
      voided_by_user_id INTEGER,
      FOREIGN KEY (delivery_list_id) REFERENCES delivery_lists(id),
      FOREIGN KEY (invoice_id) REFERENCES invoices(id),
      FOREIGN KEY (received_by_user_id) REFERENCES users(id),
      FOREIGN KEY (voided_by_user_id) REFERENCES users(id)
    );

    CREATE TABLE invoice_send_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      channel TEXT NOT NULL DEFAULT 'MANUAL',
      recipient TEXT,
      status TEXT NOT NULL DEFAULT 'SENT',
      sent_at TEXT NOT NULL,
      sent_by_user_id INTEGER NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id),
      FOREIGN KEY (sent_by_user_id) REFERENCES users(id)
    );

    CREATE TABLE audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      metadata_json TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (actor_user_id) REFERENCES users(id)
    );

    INSERT INTO users (id, username, display_name, role) VALUES (1, 'manager', 'مدیر', 'MANAGER');
    INSERT INTO customers (id, name) VALUES (1, 'علی حیدری');
    INSERT INTO app_settings (id, billing_cutoff_minutes) VALUES (1, 660);
    INSERT INTO products (id, name, daily_price_toman) VALUES (1, 'Sony A7 IV', 1500000);
    INSERT INTO products (id, name, daily_price_toman) VALUES (2, 'لنز 24-70', 800000);
  `);
  require('../src/db/migrations/014-eitaa-invoice-dispatches').up(db);
  require('../src/db/migrations/015-eitaa-dispatch-error').up(db);
  require('../src/db/migrations/016-delivery-recipient').up(db);
  require('../src/db/migrations/020-separate-eitaa-issuance').up(db);
  require('../src/db/migrations/026-item-delivered-at').up(db);
  return db;
}

test('creates multiple drafts and autosaves customer, dates and items', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const first = service.createDraft(1);
    const second = service.createDraft(1);
    assert.equal(first.version, 1);
    assert.equal(service.listDrafts().length, 2);

    const saved = service.saveDraft(first.id, {
      version: first.version,
      customer_id: 1,
      customer_name_snapshot: 'نامی که نباید جایگزین مشتری شود',
      recipient_name: 'تحویل گیرنده آزاد',
      delivered_at: '2026-08-23T20:00:00+03:30',
      expected_return_at: '2026-08-25T11:00:00+03:30',
      night_before: true,
      notes: 'پیش‌نویس آزمایشی',
      items: [
        { product_id: 1, daily_price_toman: 1500000, delivered_quantity: 25 },
        { product_id: 2, daily_price_toman: 750000, delivered_quantity: 2, notes: 'قیمت توافقی' }
      ]
    });

    assert.equal(saved.version, 2);
    assert.equal(saved.customer_name, 'علی حیدری');
    assert.equal(saved.recipient_name, 'تحویل گیرنده آزاد');
    assert.equal(saved.night_before, true);
    assert.equal(saved.items.length, 2);
    assert.equal(saved.items[0].delivered_quantity, 25);
    assert.equal(saved.items[1].daily_price_toman, 750000);
    assert.equal(service.listDrafts().find((draft) => draft.id === first.id).item_count, 2);
    assert.equal(service.getDraft(first.id).recipient_name, 'تحویل گیرنده آزاد');

    service.deleteDraft(first.id);
    assert.equal(service.listDrafts().length, 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM delivery_list_items').get().count, 0);
    assert.equal(service.getDraft(second.id).id, second.id);
  } finally {
    db.close();
  }
});

test('a later-added item keeps its own delivery date and charged days', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const draft = service.createDraft(1);
    const saved = service.saveDraft(draft.id, {
      version: draft.version, customer_id: 1,
      delivered_at: '2026-08-01T10:00:00+03:30',
      expected_return_at: '2026-08-05T10:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 50000, delivered_quantity: 1 }]
    }, 1);
    const finalized = service.finalizeDraft(draft.id, saved.version, 1);
    const edited = service.saveDraft(draft.id, {
      version: finalized.version, customer_id: 1,
      delivered_at: '2026-08-01T10:00:00+03:30',
      expected_return_at: '2026-08-05T10:00:00+03:30',
      items: [
        { id: finalized.items[0].id, product_id: 1, daily_price_toman: 50000, delivered_quantity: 1 },
        { product_id: 1, daily_price_toman: 50000, delivered_quantity: 1,
          delivered_at: '2026-08-03T10:00:00+03:30' },
        { product_id: 1, daily_price_toman: 50000, delivered_quantity: 1 }
      ]
    }, 1);
    assert.throws(() => service.recordReturn(draft.id, {
      returned_at: '2026-08-02T10:00:00+03:30',
      items: [{ delivery_list_item_id: edited.items[1].id, healthy_quantity: 1 }]
    }, 1), /قبل از تحویل/);
    const returned = service.recordReturn(draft.id, {
      returned_at: '2026-08-05T10:00:00+03:30',
      items: edited.items.map((item) => ({ delivery_list_item_id: item.id, healthy_quantity: 1 }))
    }, 1);
    const [first, second, third] = returned.items;
    assert.equal(second.delivered_at, '2026-08-03T10:00:00+03:30');
    assert.equal(third.delivered_at, null);
    assert.ok(first.billed_item_days > second.billed_item_days);
    assert.equal(first.billed_item_days, third.billed_item_days);
    assert.equal(first.billed_item_days, first.maximum_charged_days);
    assert.equal(second.billed_item_days, second.maximum_charged_days);
    const invoices = createDeliveryInvoiceService(db);
    const preview = invoices.getPreview(draft.id);
    assert.equal(preview.lines.length, 3);
    const issued = invoices.issueInvoice(draft.id, { lines: preview.lines }, 1);
    const rentalLines = db.prepare(`SELECT delivery_list_item_id, billing_from_at, charged_days
      FROM invoice_lines WHERE invoice_id = ? AND line_type = 'RENTAL' ORDER BY delivery_list_item_id`)
      .all(issued.id);
    assert.equal(rentalLines.length, 3);
    assert.equal(rentalLines[1].billing_from_at, '2026-08-03T10:00:00+03:30');
    assert.equal(rentalLines[2].billing_from_at, '2026-08-01T10:00:00+03:30');
  } finally { db.close(); }
});

test('reuses an active item when a repeated autosave omits its generated id', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const draft = service.createDraft(1);
    const firstSave = service.saveDraft(draft.id, {
      version: draft.version,
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 1 }]
    });

    const secondSave = service.saveDraft(draft.id, {
      version: firstSave.version,
      items: [{ product_id: 1, daily_price_toman: 1250000, delivered_quantity: 2 }]
    });

    assert.equal(secondSave.items.length, 1);
    assert.equal(secondSave.items[0].id, firstSave.items[0].id);
    assert.equal(secondSave.items[0].daily_price_toman, 1250000);
    assert.equal(secondSave.items[0].delivered_quantity, 2);
    assert.equal(
      db.prepare('SELECT COUNT(*) AS count FROM delivery_list_items WHERE delivery_list_id = ? AND deleted_at IS NULL')
        .get(draft.id).count,
      1
    );
  } finally {
    db.close();
  }
});

test('accepts a typed product in the draft save route', async () => {
  const route = deliveryListRoutes.stack.find((layer) => layer.route?.path === '/:id/draft' && layer.route.methods.put);
  const validators = route.route.stack.slice(0, -1).map((layer) => layer.handle);
  const request = {
    params: { id: '1' },
    body: {
      version: 1,
      items: [{ product_id: null, product_name_snapshot: 'محصول سفارشی', delivered_quantity: 1,
        daily_price_toman: 0 }]
    }
  };
  for (const validator of validators) await validator.run(request);
  assert.deepEqual(validationResult(request).array(), []);
});

test('registers a past delivery with a typed product and prices it on the invoice', () => {
  const db = createDatabase();
  try {
    const lists = createDeliveryListDraftService(db);
    const invoices = createDeliveryInvoiceService(db);
    const draft = lists.createDraft(1);
    const saved = lists.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2020-01-01T10:00:00+03:30',
      expected_return_at: '2020-01-03T11:00:00+03:30',
      items: [{ product_id: null, product_name_snapshot: 'محصول سفارشی 12', delivered_quantity: 2,
        daily_price_toman: 0 }]
    });
    assert.equal(saved.items[0].product_id, null);
    assert.equal(saved.items[0].product_name_snapshot, 'محصول سفارشی ۱۲');
    const finalized = lists.finalizeDraft(draft.id, saved.version, 1);
    assert.equal(finalized.status, 'DELIVERED');
    lists.recordReturn(draft.id, {
      returned_at: '2020-01-03T11:00:00+03:30',
      items: [{ delivery_list_item_id: saved.items[0].id, healthy_quantity: 2 }]
    }, 1);
    const preview = invoices.getPreview(draft.id);
    assert.equal(preview.lines[0].description, 'محصول سفارشی ۱۲');
    assert.equal(preview.lines[0].unit_price_toman, 0);
    const issued = invoices.issueInvoice(draft.id, {
      lines: [{ ...preview.lines[0], unit_price_toman: 100000 }]
    }, 1);
    assert.equal(issued.final_amount_toman, 2 * preview.lines[0].charged_days * 100000);
  } finally {
    db.close();
  }
});

test('archives a finalized list while preserving its invoices and audit history', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const draft = service.createDraft(1);
    const saved = service.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2026-08-24T10:00:00+03:30',
      expected_return_at: '2026-08-25T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 1 }]
    });
    service.finalizeDraft(draft.id, saved.version, 1);
    service.prepareProforma(draft.id, 1);

    const result = service.archiveList(draft.id, 1);
    assert.deepEqual(result, { id: draft.id, deleted: true, archived: true });
    assert.equal(service.listDeliveryLists().some((list) => list.id === draft.id), false);
    assert.ok(db.prepare('SELECT archived_at FROM delivery_lists WHERE id = ?').get(draft.id).archived_at);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM invoices WHERE delivery_list_id = ?').get(draft.id).count, 1);
    assert.equal(
      db.prepare('SELECT action FROM audit_logs WHERE entity_type = ? AND entity_id = ? ORDER BY id DESC LIMIT 1')
        .get('DELIVERY_LIST', String(draft.id)).action,
      'ARCHIVE_DELIVERY_LIST'
    );
    assert.throws(() => service.getList(draft.id), /لیست پیدا نشد/);
  } finally {
    db.close();
  }
});

test('rejects stale autosaves and permits separate rows for the same product', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const draft = service.createDraft(1);
    service.saveDraft(draft.id, { version: 1, items: [] });

    assert.throws(
      () => service.saveDraft(draft.id, { version: 1, items: [] }),
      (error) => error instanceof DeliveryListDraftError && error.statusCode === 409
    );

    const repeated = service.saveDraft(draft.id, {
        version: 2,
        items: [
          { product_id: 1, daily_price_toman: 1, delivered_quantity: 1 },
          { product_id: 1, daily_price_toman: 1, delivered_quantity: 2 }
        ]
      });
    assert.equal(repeated.items.length, 2);
    assert.notEqual(repeated.items[0].id, repeated.items[1].id);
  } finally {
    db.close();
  }
});

test('finalizes a complete draft without creating a proforma', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const draft = service.createDraft(1);
    const saved = service.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30',
      night_before: true,
      items: [
        { product_id: 1, daily_price_toman: 1500000, delivered_quantity: 2 }
      ]
    });

    const finalized = service.finalizeDraft(draft.id, saved.version, 1);
    assert.equal(finalized.status, 'DELIVERED');
    assert.equal(finalized.invoice_status, 'NONE');
    assert.equal(finalized.list_number, '051000');
    assert.equal(finalized.delivered_by_user_id, 1);
    assert.equal(finalized.proforma, null);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM invoices').get().count, 0);
    assert.equal(db.prepare('SELECT action FROM audit_logs ORDER BY id DESC LIMIT 1').get().action, 'FINALIZE_DELIVERY');

    assert.throws(
      () => service.finalizeDraft(draft.id, finalized.version, 1),
      (error) => error instanceof DeliveryListDraftError && error.statusCode === 409
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM invoices').get().count, 0);
  } finally {
    db.close();
  }
});

test('generates a non-binding proforma PDF from the latest delivery list data', async () => {
  const db = createDatabase();
  try {
    const listService = createDeliveryListDraftService(db);
    const draft = listService.createDraft(1);
    const saved = listService.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30',
      night_before: true,
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 2 }]
    });
    const finalized = listService.finalizeDraft(draft.id, saved.version, 1);
    await assert.rejects(() => createInvoicePdfService(db).generateProforma(finalized.id), /پیش‌فاکتور/);
    const prepared = listService.prepareProforma(finalized.id, 1);
    assert.equal(prepared.proforma.status, 'PROFORMA');
    assert.equal(prepared.invoice_status, 'NONE');
    assert.equal(listService.prepareProforma(finalized.id, 1).proforma.id, prepared.proforma.id);

    const result = await createInvoicePdfService(db).generateProforma(finalized.id);
    assert.equal(result.filename, 'proforma-051000.pdf');
    assert.equal(result.buffer.subarray(0, 5).toString(), '%PDF-');
    assert.ok(result.buffer.length > 10000);
    assert.equal(result.data.invoice._document_type, 'PROFORMA');
    assert.equal(result.data.invoice.status, 'PROFORMA');
    assert.equal(result.data.invoice.final_amount_toman, 3000000);
    assert.equal(result.data.lines.length, 1);
    assert.equal(result.data.lines[0].charged_days, 1);
    assert.equal(result.data.list_financials.invoiced_toman, 0);
    listService.recordReturn(draft.id, {
      returned_at: '2026-08-26T11:00:00+03:30',
      items: [{ delivery_list_item_id: finalized.items[0].id, healthy_quantity: 2 }]
    }, 1);
    const invoiceService = createDeliveryInvoiceService(db);
    const issued = invoiceService.issueInvoice(draft.id, {
      lines: invoiceService.getPreview(draft.id).lines
    }, 1);
    assert.notEqual(issued.id, prepared.proforma.id);
    assert.equal(listService.getList(draft.id).proforma.id, prepared.proforma.id);
  } finally {
    db.close();
  }
});

test('edits a finalized list without recreating its proforma', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    db.prepare("INSERT INTO customers (id, name) VALUES (2, 'مهدی باقری')").run();
    const draft = service.createDraft(1);
    const saved = service.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 2 }]
    });
    const finalized = service.finalizeDraft(draft.id, saved.version, 1);
    const originalProformaId = service.prepareProforma(draft.id, 1).proforma.id;

    const edited = service.saveDraft(finalized.id, {
      version: finalized.version,
      customer_id: 2,
      delivered_at: '2026-08-24T19:00:00+03:30',
      expected_return_at: '2026-08-27T11:00:00+03:30',
      night_before: true,
      notes: 'ویرایش پس از ثبت',
      items: [
        {
          id: finalized.items[0].id,
          product_id: 1,
          daily_price_toman: 1600000,
          delivered_quantity: 3
        },
        { product_id: 2, daily_price_toman: 800000, delivered_quantity: 1,
          delivered_at: '2026-08-25T10:00:00+03:30' }
      ]
    }, 1);

    assert.equal(edited.status, 'DELIVERED');
    assert.equal(edited.customer_id, 2);
    assert.equal(edited.customer_name, 'مهدی باقری');
    assert.equal(edited.night_before, true);
    assert.equal(edited.items.length, 2);
    assert.equal(edited.items[0].daily_price_toman, 1600000);
    assert.equal(edited.items[0].delivered_quantity, 3);
    assert.equal(edited.items[1].delivered_at, '2026-08-25T10:00:00+03:30');
    assert.equal(edited.proforma.id, originalProformaId);
    assert.ok(edited.change_history[0].item_changes.some((change) =>
      change.type === 'QUANTITY' && change.product_name === edited.items[0].product_name_snapshot
      && change.before === 2 && change.after === 3));
    assert.ok(edited.change_history[0].item_changes.some((change) => change.type === 'PRICE'
      && change.before === 1500000 && change.after === 1600000));
    assert.ok(edited.change_history[0].item_changes.some((change) => change.type === 'ADDED'
      && change.quantity_after === 1));
    assert.equal(edited.change_history[0].before.night_before, false);
    assert.equal(edited.change_history[0].after.night_before, true);
    const historyCount = edited.change_history.length;
    const unchanged = service.saveDraft(draft.id, {
      version: edited.version, customer_id: 2,
      delivered_at: '2026-08-24T19:00:00+03:30',
      expected_return_at: '2026-08-27T11:00:00+03:30',
      night_before: true, notes: 'ویرایش پس از ثبت',
      items: edited.items.map((item) => ({
        id: item.id, product_id: item.product_id,
        daily_price_toman: item.daily_price_toman,
        delivered_quantity: item.delivered_quantity,
        delivered_at: item.delivered_at,
        remaining_expected_return_at: item.remaining_expected_return_at,
        notes: item.notes
      }))
    }, 1);
    assert.equal(unchanged.change_history.length, historyCount);
    assert.equal(db.prepare('SELECT customer_id FROM invoices WHERE id = ?').get(originalProformaId).customer_id, 2);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM invoices').get().count, 1);
    assert.equal(
      db.prepare('SELECT action FROM audit_logs ORDER BY id DESC LIMIT 1').get().action,
      'UPDATE_DELIVERY_LIST'
    );
  } finally {
    db.close();
  }
});

test('does not finalize incomplete drafts or create orphan proformas', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const draft = service.createDraft(1);
    assert.throws(() => service.finalizeDraft(draft.id, draft.version, 1), /مشتری/);
    assert.equal(service.getDraft(draft.id).status, 'DRAFT');
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM invoices').get().count, 0);
  } finally {
    db.close();
  }
});

test('calculates cutoff boundaries and night-before exactly', () => {
  const normal = {
    deliveredAt: '2026-11-21T20:00:00+03:30',
    cutoffMinutes: 660,
    nightBefore: false
  };
  assert.equal(calculateChargedDays({ ...normal, returnedAt: '2026-11-22T11:00:00+03:30' }), 1);
  assert.equal(calculateChargedDays({ ...normal, returnedAt: '2026-11-22T11:01:00+03:30' }), 2);
  assert.equal(calculateChargedDays({ ...normal, returnedAt: '2026-11-23T11:00:00+03:30' }), 2);
  assert.equal(calculateChargedDays({ ...normal, nightBefore: true, returnedAt: '2026-11-23T11:00:00+03:30' }), 1);
  assert.equal(calculateChargedDays({ ...normal, nightBefore: true, returnedAt: '2026-11-23T11:01:00+03:30' }), 2);

  const tenAmCutoff = { ...normal, cutoffMinutes: 600 };
  assert.equal(calculateChargedDays({ ...tenAmCutoff, returnedAt: '2026-11-23T11:00:00+03:30' }), 3);
  assert.equal(calculateChargedDays({ ...tenAmCutoff, returnedAt: '2026-11-23T08:00:00+03:30' }), 2);
});

test('records a partial return after the original estimate without requiring a new date', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const draft = service.createDraft(1);
    const saved = service.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-25T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 3 }]
    });
    const finalized = service.finalizeDraft(draft.id, saved.version, 1);
    const itemId = finalized.items[0].id;

    const partial = service.recordReturn(draft.id, {
      returned_at: '2026-08-26T11:00:00+03:30',
      items: [{ delivery_list_item_id: itemId, healthy_quantity: 1 }]
    }, 1);
    assert.equal(partial.status, 'REMAINING');
    assert.equal(partial.items[0].remaining_quantity, 2);
    assert.equal(partial.items[0].remaining_expected_return_at, null);
    assert.equal(partial.return_events[0].items[0].system_calculated_days, 2);

    const completed = service.recordReturn(draft.id, {
      returned_at: '2026-08-27T11:00:00+03:30',
      items: [{ delivery_list_item_id: itemId, healthy_quantity: 2 }]
    }, 1);
    assert.equal(completed.status, 'COMPLETED');
    assert.equal(completed.items[0].remaining_quantity, 0);
    assert.equal(completed.items[0].remaining_expected_return_at, null);
    assert.equal(completed.items[0].item_status, 'RETURNED');
    assert.equal(completed.return_events.length, 2);
    assert.equal(completed.return_events[0].items[0].final_charged_days, 3);
  } finally {
    db.close();
  }
});

test('keeps seven and three returned units on their own invoice dates and days', () => {
  const db = createDatabase();
  try {
    const lists = createDeliveryListDraftService(db);
    const invoices = createDeliveryInvoiceService(db);
    const draft = lists.createDraft(1);
    const saved = lists.saveDraft(draft.id, {
      version: draft.version, customer_id: 1,
      delivered_at: '2026-08-24T11:00:00+03:30',
      expected_return_at: '2026-08-25T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 100000, delivered_quantity: 10 }]
    });
    const itemId = lists.finalizeDraft(draft.id, saved.version, 1).items[0].id;
    lists.recordReturn(draft.id, {
      returned_at: '2026-08-25T11:00:00+03:30',
      items: [{ delivery_list_item_id: itemId, healthy_quantity: 7 }]
    }, 1);
    lists.recordReturn(draft.id, {
      returned_at: '2026-08-27T11:00:00+03:30',
      items: [{ delivery_list_item_id: itemId, healthy_quantity: 3 }]
    }, 1);
    const preview = invoices.getPreview(draft.id);
    assert.deepEqual(preview.lines.map((line) => [line.quantity, line.billing_to_at, line.charged_days]), [
      [7, '2026-08-25T11:00:00+03:30', 1],
      [3, '2026-08-27T11:00:00+03:30', 3]
    ]);
    const issued = invoices.issueInvoice(draft.id, {
      issued_at: '2026-08-27T14:00:00+03:30',
      lines: preview.lines.map((line, index) => ({
        return_event_item_id: line.return_event_item_id,
        charged_days: index === 0 ? 2 : line.charged_days,
        unit_price_toman: line.unit_price_toman
      }))
    }, 1);
    const stored = invoices.getInvoice(draft.id, issued.id);
    assert.deepEqual(stored.lines.map((line) => [line.quantity, line.charged_days, line.billing_to_at]), [
      [7, 2, '2026-08-25T11:00:00+03:30'],
      [3, 3, '2026-08-27T11:00:00+03:30']
    ]);
    assert.equal(issued.final_amount_toman, 2300000);
  } finally {
    db.close();
  }
});

test('recalculates returned days and issued invoice when night-before changes in either direction', () => {
  const db = createDatabase();
  try {
    const lists = createDeliveryListDraftService(db);
    const invoices = createDeliveryInvoiceService(db);
    const draft = lists.createDraft(1);
    const payload = {
      customer_id: 1,
      delivered_at: '2026-08-24T20:00:00+03:30',
      expected_return_at: '2026-08-25T12:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 1 }]
    };
    const saved = lists.saveDraft(draft.id, { ...payload, version: draft.version });
    const delivered = lists.finalizeDraft(draft.id, saved.version, 1);
    const returned = lists.recordReturn(draft.id, {
      returned_at: '2026-08-25T12:00:00+03:30',
      items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }]
    }, 1);
    assert.equal(returned.return_events[0].items[0].final_charged_days, 2);
    const night = lists.saveDraft(draft.id, { ...payload, version: returned.version, night_before: true }, 1);
    assert.equal(night.return_events[0].items[0].system_calculated_days, 1);
    assert.equal(night.return_events[0].items[0].final_charged_days, 1);
    assert.equal(invoices.getPreview(draft.id).lines[0].charged_days, 1);
    const issued = invoices.issueInvoice(draft.id, {
      lines: invoices.getPreview(draft.id).lines,
      discount_percent_basis_points: 1000
    }, 1);
    assert.equal(issued.final_amount_toman, 1350000);
    invoices.updateSendStatus(draft.id, issued.id, { send_status: 'SENT', channel: 'MANUAL' }, 1);
    const billed = lists.getList(draft.id);
    const day = lists.saveDraft(draft.id, { ...payload, version: billed.version, night_before: false }, 1);
    assert.equal(day.return_events[0].items[0].final_charged_days, 2);
    const updated = invoices.getInvoice(draft.id, issued.id);
    assert.equal(updated.lines[0].charged_days, 2);
    assert.equal(updated.subtotal_toman, 3000000);
    assert.equal(updated.final_amount_toman, 2700000);
    assert.equal(updated.send_status, 'NOT_SENT');
    assert.equal(day.invoice_send_status, 'NOT_SENT');
  } finally {
    db.close();
  }
});

test('edits an unbilled return date and reclassifies healthy items as damaged', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const draft = service.createDraft(1);
    const saved = service.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 2 }]
    });
    const finalized = service.finalizeDraft(draft.id, saved.version, 1);
    const returned = service.recordReturn(draft.id, {
      returned_at: '2026-08-25T11:00:00+03:30',
      items: [{ delivery_list_item_id: finalized.items[0].id, healthy_quantity: 2 }]
    }, 1);
    const event = returned.return_events[0];
    const edited = service.updateReturnEvent(draft.id, event.id, {
      returned_at: '2026-08-26T11:00:00+03:30',
      notes: 'بررسی سلامت با تأخیر انجام شد',
      items: [{
        id: event.items[0].id,
        healthy_quantity: 1,
        damaged_quantity: 1,
        damage_notes: 'شکستگی پایه'
      }]
    }, 1);

    assert.equal(edited.status, 'NEEDS_FOLLOW_UP');
    assert.equal(edited.return_events[0].returned_at, '2026-08-26T11:00:00+03:30');
    assert.equal(edited.return_events[0].items[0].healthy_quantity, 1);
    assert.equal(edited.return_events[0].items[0].damaged_quantity, 1);
    assert.equal(edited.return_events[0].items[0].damage_notes, 'شکستگی پایه');
    assert.equal(edited.return_events[0].items[0].system_calculated_days, 2);
    assert.deepEqual(edited.activity_history.slice(0, 3).map((entry) => entry.action),
      ['UPDATE_RETURN_EVENT', 'RECORD_RETURN', 'FINALIZE_DELIVERY']);
    assert.equal(edited.activity_history[0].actor_name, 'مدیر');
    assert.equal(edited.activity_history[0].after.items[0].product_name_snapshot,
      edited.items[0].product_name_snapshot);
    assert.equal(edited.activity_history[1].after.items[0].healthy_quantity, 2);
    assert.equal(edited.activity_history[2].after.items[0].delivered_quantity, 2);
    assert.throws(() => service.updateReturnEvent(draft.id, event.id, {
      returned_at: '2026-08-26T11:00:00+03:30',
      items: [{ id: event.items[0].id, healthy_quantity: 2, damaged_quantity: 1, damage_notes: 'اضافه' }]
    }, 1), /تعداد کل/);
  } finally {
    db.close();
  }
});

test('saves delivered-list and return edits together and rolls back an invalid return', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const draft = service.createDraft(1);
    const original = {
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 2 }]
    };
    const saved = service.saveDraft(draft.id, { ...original, version: draft.version });
    const delivered = service.finalizeDraft(draft.id, saved.version, 1);
    const returned = service.recordReturn(draft.id, {
      returned_at: '2026-08-25T11:00:00+03:30',
      items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }]
    }, 1);
    const event = returned.return_events[0];
    const draftEdit = { ...original, version: returned.version, notes: 'Checked at shift end' };
    const validReturn = {
      returned_at: event.returned_at,
      items: [{ id: event.items[0].id, healthy_quantity: 0, damaged_quantity: 1, damage_notes: 'Broken' }]
    };
    assert.throws(() => service.saveChanges(draft.id, {
      version: returned.version,
      draft: draftEdit,
      return_edits: [{ id: event.id, payload: { ...validReturn, items: [{ ...validReturn.items[0], healthy_quantity: 1 }] } }]
    }, 1), DeliveryListDraftError);
    assert.equal(service.getList(draft.id).notes, null);
    assert.equal(service.getList(draft.id).return_events[0].items[0].damaged_quantity, 0);

    const result = service.saveChanges(draft.id, {
      version: returned.version,
      draft: draftEdit,
      return_edits: [{ id: event.id, payload: validReturn }]
    }, 1);
    assert.equal(result.notes, 'Checked at shift end');
    assert.equal(result.return_events[0].items[0].damaged_quantity, 1);
    assert.equal(result.return_events[0].items[0].damage_notes, 'Broken');
    assert.throws(() => service.saveChanges(draft.id, {
      version: returned.version,
      return_edits: [{ id: event.id, payload: validReturn }]
    }, 1), (error) => error instanceof DeliveryListDraftError && error.statusCode === 409);
  } finally {
    db.close();
  }
});

test('marks damage for follow-up and requires reasons for issues and day overrides', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const draft = service.createDraft(1);
    const saved = service.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 2 }]
    });
    const finalized = service.finalizeDraft(draft.id, saved.version, 1);
    const itemId = finalized.items[0].id;

    assert.throws(() => service.recordReturn(draft.id, {
      returned_at: '2026-08-26T11:00:00+03:30',
      items: [{ delivery_list_item_id: itemId, damaged_quantity: 1 }]
    }, 1), /توضیحات/);
    assert.throws(() => service.recordReturn(draft.id, {
      returned_at: '2026-08-26T11:00:00+03:30',
      items: [{ delivery_list_item_id: itemId, healthy_quantity: 1, final_charged_days: 5 }]
    }, 1), /دلیل/);

    const result = service.recordReturn(draft.id, {
      returned_at: '2026-08-26T11:00:00+03:30',
      items: [{
        delivery_list_item_id: itemId,
        damaged_quantity: 1,
        final_charged_days: 3,
        day_override_reason: 'توافق با مشتری',
        damage_notes: 'خط روی بدنه',
        remaining_expected_return_at: '2026-08-27T11:00:00+03:30'
      }]
    }, 1);
    assert.equal(result.status, 'NEEDS_FOLLOW_UP');
    assert.equal(result.items[0].item_status, 'DAMAGE');
    assert.equal(result.items[0].remaining_quantity, 1);
    assert.equal(result.return_events[0].items[0].final_charged_days, 3);
    assert.throws(() => service.saveDraft(draft.id, {
      version: result.version,
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-27T11:00:00+03:30',
      items: []
    }, 1), /سابقه خسارت/);
  } finally {
    db.close();
  }
});

test('preserves migrated legacy items when other completed-list fields are edited', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const draft = service.createDraft(1);
    const saved = service.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 1 }]
    });
    const finalized = service.finalizeDraft(draft.id, saved.version, 1);
    const itemId = finalized.items[0].id;
    const returned = service.recordReturn(draft.id, {
      returned_at: '2026-08-26T11:00:00+03:30',
      items: [{ delivery_list_item_id: itemId, healthy_quantity: 1 }]
    }, 1);

    // This is the shape produced by the legacy-account conversion migration.
    db.prepare(`
      UPDATE delivery_list_items
      SET product_id = NULL, product_name_snapshot = ?
      WHERE id = ?
    `).run('Legacy account items', itemId);

    const edited = service.saveDraft(draft.id, {
      version: returned.version,
      customer_id: 1,
      customer_name_snapshot: 'Ignored snapshot',
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30',
      notes: 'Updated customer-facing note',
      items: []
    }, 1);

    assert.equal(edited.notes, 'Updated customer-facing note');
    assert.equal(edited.items.length, 1);
    assert.equal(edited.items[0].id, itemId);
    assert.equal(edited.items[0].product_id, null);
    assert.equal(edited.items[0].healthy_returned_quantity, 1);
  } finally {
    db.close();
  }
});

test('removes a mistaken returned item after deleting its sent invoice', () => {
  const db = createDatabase();
  try {
    const lists = createDeliveryListDraftService(db);
    const invoices = createDeliveryInvoiceService(db);
    const draft = lists.createDraft(1);
    const saved = lists.saveDraft(draft.id, {
      version: draft.version, customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 1 }]
    });
    const delivered = lists.finalizeDraft(draft.id, saved.version, 1);
    lists.recordReturn(draft.id, {
      returned_at: '2026-08-26T11:00:00+03:30',
      items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }]
    }, 1);
    const invoice = invoices.issueInvoice(draft.id, { lines: invoices.getPreview(draft.id).lines }, 1);
    assert.doesNotMatch(createEitaaInvoiceService(db).preview(draft.id, invoice.id).text, /1 عدد/);
    createEitaaInvoiceService(db).confirmManual(draft.id, invoice.id, 1);
    assert.equal(lists.getList(draft.id).invoice_status, 'ISSUED');
    assert.equal(lists.getList(draft.id).invoice_send_status, 'NOT_SENT');
    invoices.updateSendStatus(draft.id, invoice.id, { send_status: 'SENT', channel: 'EITA' }, 1);
    assert.throws(() => lists.saveDraft(draft.id, {
      version: lists.getList(draft.id).version, customer_id: 1,
      delivered_at: delivered.delivered_at, expected_return_at: delivered.expected_return_at,
      items: []
    }, 1), /فاکتور فعال/);
    invoices.deleteInvoice(draft.id, invoice.id, 1);
    const beforeRemoval = lists.getList(draft.id);
    const corrected = lists.saveDraft(draft.id, {
      version: beforeRemoval.version, customer_id: 1,
      delivered_at: beforeRemoval.delivered_at,
      expected_return_at: beforeRemoval.expected_return_at, items: []
    }, 1);
    assert.equal(corrected.items.length, 0);
    assert.equal(corrected.return_events.length, 0);
    assert.equal(corrected.invoices.length, 0);
    assert.equal(corrected.invoice_status, 'NONE');
    assert.ok(corrected.activity_history.some((entry) => entry.action === 'DELETE_INVOICE'));
  } finally { db.close(); }
});

test('restores a deleted workflow invoice with its active lines and adjustments', () => {
  const db = createDatabase();
  try {
    const lists = createDeliveryListDraftService(db);
    const invoices = createDeliveryInvoiceService(db);
    const draft = lists.createDraft(1);
    const saved = lists.saveDraft(draft.id, {
      version: draft.version, customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-25T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 100000, delivered_quantity: 1 }]
    });
    const delivered = lists.finalizeDraft(draft.id, saved.version, 1);
    lists.recordReturn(draft.id, {
      returned_at: '2026-08-25T11:00:00+03:30',
      items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }]
    }, 1);
    const issued = invoices.issueInvoice(draft.id, {
      lines: invoices.getPreview(draft.id).lines,
      extras: [{ type: 'TRANSPORT', description: 'Delivery', amount_toman: 20000 }]
    }, 1);
    invoices.deleteInvoice(draft.id, issued.id, 1);
    const replacement = invoices.issueInvoice(draft.id, {
      lines: invoices.getPreview(draft.id).lines
    }, 1);
    assert.throws(() => invoices.restoreInvoice(draft.id, issued.id, 1), /فاکتور|تداخل|بازیابی/);
    invoices.deleteInvoice(draft.id, replacement.id, 1);
    const restored = invoices.restoreInvoice(draft.id, issued.id, 1);
    assert.equal(restored.lines.length, 1);
    assert.equal(restored.extras.length, 1);
    assert.equal(restored.final_amount_toman, 120000);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'RESTORE_INVOICE'").get().count, 1);
  } finally { db.close(); }
});

test('migrates a former manual Eitaa confirmation from customer-send status to issuance', () => {
  const db = createDatabase();
  try {
    const lists = createDeliveryListDraftService(db);
    const invoices = createDeliveryInvoiceService(db);
    const draft = lists.createDraft(1);
    const saved = lists.saveDraft(draft.id, {
      version: draft.version, customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 1 }]
    });
    const delivered = lists.finalizeDraft(draft.id, saved.version, 1);
    lists.recordReturn(draft.id, {
      returned_at: '2026-08-26T11:00:00+03:30',
      items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }]
    }, 1);
    const invoice = invoices.issueInvoice(draft.id, { lines: invoices.getPreview(draft.id).lines }, 1);
    invoices.updateSendStatus(draft.id, invoice.id, {
      send_status: 'SENT', channel: 'EITA', notes: 'ارسال دستی در گروه ایتا تأیید شد'
    }, 1);
    const secondDraft = lists.createDraft(1);
    const secondSaved = lists.saveDraft(secondDraft.id, {
      version: secondDraft.version, customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 1 }]
    });
    const secondDelivered = lists.finalizeDraft(secondDraft.id, secondSaved.version, 1);
    lists.recordReturn(secondDraft.id, {
      returned_at: '2026-08-26T11:00:00+03:30',
      items: [{ delivery_list_item_id: secondDelivered.items[0].id, healthy_quantity: 1 }]
    }, 1);
    const secondInvoice = invoices.issueInvoice(secondDraft.id, { lines: invoices.getPreview(secondDraft.id).lines }, 1);
    invoices.updateSendStatus(secondDraft.id, secondInvoice.id, { send_status: 'SENT', channel: 'MANUAL' }, 1);
    require('../src/db/migrations/020-separate-eitaa-issuance').up(db);
    const corrected = lists.getList(draft.id);
    assert.equal(corrected.invoice_status, 'ISSUED');
    assert.equal(corrected.invoice_send_status, 'NOT_SENT');
    assert.ok(corrected.invoices[0].eitaa_issued_at);
    const secondCorrected = lists.getList(secondDraft.id);
    assert.equal(secondCorrected.invoice_status, 'ISSUED');
    assert.equal(secondCorrected.invoice_send_status, 'SENT');
    assert.ok(secondCorrected.invoices[0].eitaa_issued_at);
  } finally { db.close(); }
});

test('manager can update collection identity and the cutoff used by new lists', () => {
  const db = createDatabase();
  try {
    const settingsService = createSettingsService(db);
    const updated = settingsService.updateGeneralSettings({
      collection_name: 'مجموعه تصویربرداری آلفا',
      billing_cutoff_time: '10:30'
    }, 1);
    assert.equal(updated.collection_name, 'مجموعه تصویربرداری آلفا');
    assert.equal(updated.billing_cutoff_minutes, 630);
    assert.equal(updated.billing_cutoff_time, '10:30');
    const draft = createDeliveryListDraftService(db).createDraft(1);
    assert.equal(draft.billing_cutoff_minutes_snapshot, 630);
  } finally {
    db.close();
  }
});

test('uses unique Jalali year prefixes for list and invoice numbers', () => {
  const db = createDatabase();
  try {
    assert.equal(getPersianYear('2026-08-24T18:00:00+03:30'), 1405);
    const service = createDeliveryListDraftService(db);
    for (let index = 0; index < 2; index += 1) {
      const draft = service.createDraft(1);
      const saved = service.saveDraft(draft.id, {
        version: draft.version,
        customer_id: 1,
        delivered_at: '2026-08-24T18:00:00+03:30',
        expected_return_at: '2026-08-26T11:00:00+03:30',
        items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 1 }]
      });
      service.finalizeDraft(draft.id, saved.version, 1);
    }
    assert.deepEqual(
      db.prepare('SELECT list_number FROM delivery_lists ORDER BY id').all().map((row) => row.list_number),
      ['051000', '051001']
    );
  } finally {
    db.close();
  }
});

test('does not reuse a delivery-list number after the original list is archived', () => {
  const db = createDatabase();
  try {
    const service = createDeliveryListDraftService(db);
    const createAndFinalize = () => {
      const draft = service.createDraft(1);
      const saved = service.saveDraft(draft.id, {
        version: draft.version,
        customer_id: 1,
        delivered_at: '2026-08-24T18:00:00+03:30',
        expected_return_at: '2026-08-26T11:00:00+03:30',
        items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 1 }]
      });
      return service.finalizeDraft(draft.id, saved.version, 1);
    };

    const first = createAndFinalize();
    service.archiveList(first.id, 1);
    const second = createAndFinalize();

    assert.equal(first.list_number, '051000');
    assert.equal(second.list_number, '051001');
  } finally {
    db.close();
  }
});

test('issues a primary invoice for returned items and a supplement after the remaining return', () => {
  const db = createDatabase();
  try {
    const listService = createDeliveryListDraftService(db);
    const invoiceService = createDeliveryInvoiceService(db);
    const draft = listService.createDraft(1);
    const saved = listService.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-27T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 3 }]
    });
    const delivered = listService.finalizeDraft(draft.id, saved.version, 1);
    const itemId = delivered.items[0].id;

    listService.recordReturn(draft.id, {
      returned_at: '2026-08-25T11:00:00+03:30',
      items: [{
        delivery_list_item_id: itemId,
        healthy_quantity: 1,
        remaining_expected_return_at: '2026-08-26T11:00:00+03:30'
      }]
    }, 1);
    const firstPreview = invoiceService.getPreview(draft.id);
    assert.equal(firstPreview.lines.length, 1);
    assert.equal(firstPreview.lines[0].line_total_toman, 1500000);
    const primary = invoiceService.issueInvoice(draft.id, {
      issued_at: '2026-08-25T12:00:00+03:30',
      lines: firstPreview.lines,
      discount_percent_basis_points: 1000,
      extras: [{ type: 'TRANSPORT', description: 'حمل', amount_toman: 100000 }]
    }, 1);
    assert.equal(primary.invoice_number, '4051000');
    assert.equal(primary.invoice_type, 'PRIMARY');
    assert.equal(primary.final_amount_toman, 1440000);
    assert.equal(listService.getList(draft.id).invoice_status, 'NONE');
    assert.equal(invoiceService.getPreview(draft.id).lines.length, 0);
    assert.equal(listService.listDeliveryLists().find((list) => list.id === draft.id).pending_invoice_item_count, 0);

    const primaryDetail = invoiceService.getInvoice(draft.id, primary.id);
    const editedPrimary = invoiceService.updateInvoice(draft.id, primary.id, {
      lines: primaryDetail.lines.map((line) => ({
        id: line.id,
        charged_days: 2,
        unit_price_toman: 1200000
      })),
      extras: [{ type: 'TRANSPORT', description: 'حمل و نقل ویرایش شده', amount_toman: 200000 }],
      discount_percent_basis_points: 0,
      discount_amount_toman: 100000,
      rounding_adjustment_toman: -50000,
      notes: 'نسخه ویرایش شده پیش از دانلود'
    }, 1);
    assert.equal(editedPrimary.subtotal_toman, 2400000);
    assert.equal(editedPrimary.final_amount_toman, 2450000);
    assert.equal(editedPrimary.lines[0].charged_days, 2);
    assert.equal(editedPrimary.extras[0].amount_toman, 200000);
    assert.equal(editedPrimary.fixed_discount_toman, 100000);
    assert.equal(editedPrimary.notes, 'نسخه ویرایش شده پیش از دانلود');
    assert.equal(editedPrimary.version, 4);
    const primaryListSummary = listService.listDeliveryLists().find((list) => list.id === draft.id);
    assert.equal(primaryListSummary.issued_invoice_count, 1);
    assert.equal(primaryListSummary.invoice_total_toman, 2450000);
    const sentPrimary = invoiceService.updateSendStatus(draft.id, primary.id, {
      send_status: 'SENT',
      channel: 'EITA',
      recipient: '09120000000',
      sent_at: '2026-08-25T13:00:00+03:30'
    }, 1);
    assert.equal(sentPrimary.send_status, 'SENT');
    assert.equal(sentPrimary.send_logs[0].channel, 'EITA');
    assert.equal(sentPrimary.send_logs[0].sent_by_name, 'مدیر');
    assert.equal(listService.getList(draft.id).invoice_send_status, 'SENT');
    assert.equal(listService.getList(draft.id).invoice_status, 'NONE');
    createEitaaInvoiceService(db).confirmManual(draft.id, primary.id, 1);
    assert.equal(listService.getList(draft.id).invoice_status, 'PARTIALLY_ISSUED');

    const history = listService.getList(draft.id).activity_history;
    for (const action of ['FINALIZE_DELIVERY', 'RECORD_RETURN', 'ISSUE_INVOICE', 'UPDATE_INVOICE', 'MARK_INVOICE_SENT']) {
      const event = history.find((entry) => entry.action === action);
      assert.ok(event, `missing ${action} in list history`);
      assert.equal(event.actor_name, 'مدیر');
      assert.equal(event.actor_role, 'MANAGER');
      assert.ok(event.created_at);
    }
    assert.equal(history.find((entry) => entry.action === 'ISSUE_INVOICE').invoice_number, primary.invoice_number);

    listService.recordReturn(draft.id, {
      returned_at: '2026-08-26T11:00:00+03:30',
      items: [{ delivery_list_item_id: itemId, healthy_quantity: 2 }]
    }, 1);
    const secondPreview = invoiceService.getPreview(draft.id);
    assert.equal(secondPreview.lines[0].quantity, 2);
    assert.equal(secondPreview.lines[0].charged_days, 2);
    assert.equal(listService.listDeliveryLists().find((list) => list.id === draft.id).pending_invoice_item_count, 1);
    const supplement = invoiceService.issueInvoice(draft.id, {
      issued_at: '2026-08-27T14:00:00+03:30',
      lines: secondPreview.lines
    }, 1);
    assert.equal(supplement.invoice_number, '4051001');
    assert.equal(supplement.invoice_type, 'SUPPLEMENT');
    assert.equal(supplement.parent_invoice_id, primary.id);
    assert.equal(listService.listDeliveryLists().find((list) => list.id === draft.id).pending_invoice_item_count, 0);
    const completedListSummary = listService.listDeliveryLists().find((list) => list.id === draft.id);
    assert.equal(completedListSummary.issued_invoice_count, 2);
    assert.equal(completedListSummary.invoice_total_toman, 8450000);
    assert.equal(listService.getList(draft.id).invoice_send_status, 'PARTIALLY_SENT');
    invoiceService.updateSendStatus(draft.id, supplement.id, {
      send_status: 'SENT', channel: 'EITA'
    }, 1);
    assert.equal(listService.getList(draft.id).invoice_send_status, 'SENT');
    assert.equal(listService.getList(draft.id).invoice_status, 'PARTIALLY_ISSUED');
    createEitaaInvoiceService(db).confirmManual(draft.id, supplement.id, 1);
    assert.equal(listService.getList(draft.id).invoice_status, 'ISSUED');
    const resetPrimary = invoiceService.updateSendStatus(draft.id, primary.id, {
      send_status: 'NOT_SENT', notes: 'نیاز به ارسال مجدد'
    }, 1);
    assert.equal(resetPrimary.send_status, 'NOT_SENT');
    assert.equal(resetPrimary.send_logs[0].status, 'FAILED');
    assert.equal(listService.getList(draft.id).invoice_send_status, 'PARTIALLY_SENT');
    const supplementPdfData = createInvoicePdfService(db).getInvoicePdfData(draft.id, supplement.id);
    assert.equal(supplementPdfData.invoice.parent_invoice_number, primary.invoice_number);
    const finalList = listService.getList(draft.id);
    assert.equal(finalList.invoice_status, 'ISSUED');
    assert.equal(finalList.invoices.length, 2);
    assert.equal(finalList.invoices[1].lines[0].billing_to_at, '2026-08-26T11:00:00+03:30');
    const priceEditedList = listService.saveDraft(draft.id, {
      version: finalList.version,
      total_price_toman: 8000000,
      customer_id: finalList.customer_id,
      delivered_at: finalList.delivered_at,
      expected_return_at: finalList.expected_return_at,
      night_before: finalList.night_before,
      notes: finalList.notes,
      items: finalList.items.map((item) => ({
        id: item.id,
        product_id: item.product_id,
        daily_price_toman: item.daily_price_toman,
        delivered_quantity: item.delivered_quantity,
        remaining_expected_return_at: item.remaining_expected_return_at,
        notes: item.notes
      }))
    }, 1);
    assert.equal(listService.listDeliveryLists().find((list) => list.id === draft.id).invoice_total_toman, 8000000);
    assert.equal(priceEditedList.change_history[0].actor_role, 'MANAGER');
    assert.deepEqual(priceEditedList.change_history[0].changed_fields, ['TOTAL_PRICE']);
  } finally {
    db.close();
  }
});

test('adds and removes returned invoice lines before settlement and locks a paid invoice', () => {
  const db = createDatabase();
  try {
    const lists = createDeliveryListDraftService(db);
    const invoices = createDeliveryInvoiceService(db);
    const draft = lists.createDraft(1);
    const saved = lists.saveDraft(draft.id, {
      version: draft.version, customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 100000, delivered_quantity: 2 }]
    });
    const delivered = lists.finalizeDraft(draft.id, saved.version, 1);
    lists.recordReturn(draft.id, { returned_at: '2026-08-25T11:00:00+03:30',
      items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }] }, 1);
    const first = invoices.issueInvoice(draft.id, { lines: invoices.getPreview(draft.id).lines }, 1);
    lists.recordReturn(draft.id, { returned_at: '2026-08-26T11:00:00+03:30',
      items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }] }, 1);
    const available = invoices.getPreview(draft.id).lines[0];
    const added = invoices.updateInvoice(draft.id, first.id, {
      lines: [
        ...invoices.getInvoice(draft.id, first.id).lines.map((line) => ({ id: line.id,
          charged_days: line.charged_days, unit_price_toman: line.unit_price_toman })),
        { return_event_item_id: available.return_event_item_id, charged_days: 2, unit_price_toman: 100000 }
      ]
    }, 1);
    assert.equal(added.lines.length, 2);
    assert.equal(added.final_amount_toman, 300000);
    assert.equal(invoices.getPreview(draft.id).lines.length, 0);
    const removed = invoices.updateInvoice(draft.id, first.id, {
      lines: [{ id: added.lines[1].id, charged_days: 2, unit_price_toman: 100000 }]
    }, 1);
    assert.equal(removed.lines.length, 1);
    assert.equal(removed.final_amount_toman, 200000);
    assert.equal(invoices.getPreview(draft.id).lines.length, 1);
    db.prepare("UPDATE invoices SET settlement_status = 'PAID' WHERE id = ?").run(first.id);
    assert.equal(invoices.getInvoice(draft.id, first.id).edit_locked, true);
    assert.throws(() => invoices.updateInvoice(draft.id, first.id, { lines: [] }, 1), /تسویه‌شده/);
    const before = lists.getList(draft.id);
    assert.throws(() => lists.saveDraft(draft.id, {
      version: before.version, customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-26T11:00:00+03:30', night_before: true,
      items: [{ product_id: 1, daily_price_toman: 100000, delivered_quantity: 2 }]
    }, 1), /تسویه‌شده/);
    assert.equal(lists.getList(draft.id).night_before, false);
  } finally { db.close(); }
});

test('excludes a tracked return item from the invoice without removing its return record', () => {
  const db = createDatabase();
  try {
    const listService = createDeliveryListDraftService(db);
    const invoiceService = createDeliveryInvoiceService(db);
    const draft = listService.createDraft(1);
    const saved = listService.saveDraft(draft.id, {
      version: draft.version, customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-25T11:00:00+03:30',
      items: [
        { product_id: 1, daily_price_toman: 1500000, delivered_quantity: 1 },
        { product_id: 2, daily_price_toman: 0, delivered_quantity: 1 }
      ]
    });
    const delivered = listService.finalizeDraft(draft.id, saved.version, 1);
    listService.recordReturn(draft.id, {
      returned_at: '2026-08-25T11:00:00+03:30',
      items: delivered.items.map((item) => ({ delivery_list_item_id: item.id, healthy_quantity: 1 }))
    }, 1);
    const preview = invoiceService.getPreview(draft.id);
    assert.equal(preview.lines.length, 2);
    const included = preview.lines.find((line) => line.unit_price_toman > 0);
    const excluded = preview.lines.find((line) => line.unit_price_toman === 0);
    const invoice = invoiceService.issueInvoice(draft.id, {
      lines: [included], excluded_return_event_item_ids: [excluded.return_event_item_id]
    }, 1);
    assert.equal(invoice.subtotal_toman, 1500000);
    assert.equal(invoiceService.getInvoice(draft.id, invoice.id).lines.length, 1);
    assert.equal(invoiceService.getPreview(draft.id).lines.length, 0);
    const returned = listService.getList(draft.id).return_events.flatMap((event) => event.items);
    assert.ok(returned.find((item) => item.id === excluded.return_event_item_id).invoice_excluded_at);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM return_event_items WHERE id = ?').get(excluded.return_event_item_id).count, 1);
  } finally { db.close(); }
});

test('records a return as nonbillable when no invoice needs to be issued', () => {
  const db = createDatabase();
  try {
    const listService = createDeliveryListDraftService(db);
    const invoiceService = createDeliveryInvoiceService(db);
    const draft = listService.createDraft(1);
    const saved = listService.saveDraft(draft.id, {
      version: draft.version, customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-25T11:00:00+03:30',
      items: [{ product_id: 2, daily_price_toman: 0, delivered_quantity: 1 }]
    });
    const delivered = listService.finalizeDraft(draft.id, saved.version, 1);
    listService.recordReturn(draft.id, {
      returned_at: '2026-08-25T11:00:00+03:30',
      items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }]
    }, 1);
    const id = invoiceService.getPreview(draft.id).lines[0].return_event_item_id;
    invoiceService.excludeReturnItems(draft.id, [id], 1);
    assert.equal(invoiceService.getPreview(draft.id).lines.length, 0);
    assert.ok(listService.getList(draft.id).return_events[0].items[0].invoice_excluded_at);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM invoices WHERE delivery_list_id = ? AND status = 'ISSUED'").get(draft.id).count, 0);
  } finally { db.close(); }
});

test('records deposits, completes settlement after final invoice and recalculates after voiding', () => {
  const db = createDatabase();
  try {
    require('../src/db/migrations/025-settlement-events').up(db);
    const listService = createDeliveryListDraftService(db);
    const invoiceService = createDeliveryInvoiceService(db);
    const settlementService = createDeliverySettlementService(db);
    const draft = listService.createDraft(1);
    const saved = listService.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-25T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 1 }]
    });
    const delivered = listService.finalizeDraft(draft.id, saved.version, 1);

    let summary = settlementService.recordPayment(draft.id, {
      amount_toman: 500000,
      payment_method: 'CARD_TRANSFER',
      reference_number: 'DEP-1',
      paid_at: '2026-08-24T18:30:00+03:30'
    }, 1);
    assert.equal(summary.list.settlement_status, 'PARTIAL');
    assert.equal(summary.total_invoiced_toman, 0);
    assert.equal(summary.payable_total_toman, 1500000);
    assert.equal(summary.balance_toman, 1000000);
    assert.equal(summary.credit_toman, 0);

    listService.recordReturn(draft.id, {
      returned_at: '2026-08-25T11:00:00+03:30',
      items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }]
    }, 1);
    const invoice = invoiceService.issueInvoice(draft.id, {
      issued_at: '2026-08-25T12:00:00+03:30',
      lines: invoiceService.getPreview(draft.id).lines
    }, 1);
    summary = settlementService.getSummary(draft.id);
    assert.equal(summary.list.settlement_status, 'PARTIAL');
    assert.equal(summary.balance_toman, 1000000);

    summary = settlementService.recordPayment(draft.id, {
      invoice_id: invoice.id,
      amount_toman: 1000000,
      payment_method: 'POS',
      paid_at: '2026-08-25T12:30:00+03:30'
    }, 1);
    assert.equal(summary.list.settlement_status, 'PAID');
    assert.equal(summary.balance_toman, 0);
    assert.equal(summary.payments.length, 2);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM settlement_events WHERE delivery_list_id = ?').get(draft.id).count, 1);

    summary = settlementService.voidPayment(draft.id, summary.payments[0].id, 1);
    assert.equal(summary.list.settlement_status, 'PARTIAL');
    assert.equal(summary.total_paid_toman, 500000);
    assert.equal(summary.payments[0].voided_by_name, 'مدیر');
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action IN ('RECORD_PAYMENT', 'VOID_PAYMENT')").get().count, 3);
    summary = settlementService.restorePayment(draft.id, summary.payments[0].id, 1);
    assert.equal(summary.list.settlement_status, 'PAID');
    assert.equal(summary.total_paid_toman, 1500000);
    assert.equal(summary.payments[0].voided_at, null);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM settlement_events WHERE delivery_list_id = ?').get(draft.id).count, 2);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'RESTORE_PAYMENT'").get().count, 1);
  } finally {
    db.close();
  }
});

test('uses the live delivered-list amount for payments before an invoice', () => {
  const db = createDatabase();
  try {
    const lists = createDeliveryListDraftService(db);
    const settlements = createDeliverySettlementService(db);
    const draft = lists.createDraft(1);
    const payload = {
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-25T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 100000, delivered_quantity: 1 }]
    };
    const saved = lists.saveDraft(draft.id, { ...payload, version: draft.version });
    const delivered = lists.finalizeDraft(draft.id, saved.version, 1);
    assert.equal(lists.listDeliveryLists().find(list => list.id === draft.id).payable_total_toman, 100000);

    let summary = settlements.recordPayment(draft.id, {
      amount_toman: 100000,
      payment_method: 'CASH',
      paid_at: '2026-08-24T19:00:00+03:30'
    }, 1);
    assert.equal(summary.list.settlement_status, 'PARTIAL');
    assert.equal(summary.balance_toman, 0);

    const increased = lists.saveDraft(draft.id, {
      ...payload, version: lists.getList(draft.id).version,
      items: [{ product_id: 1, daily_price_toman: 100000, delivered_quantity: 2 }]
    }, 1);
    summary = settlements.getSummary(draft.id);
    assert.equal(summary.payable_total_toman, 200000);
    assert.equal(summary.balance_toman, 100000);
    assert.equal(summary.list.settlement_status, 'PARTIAL');
    assert.equal(lists.listDeliveryLists().find(list => list.id === draft.id).payable_total_toman, 200000);

    lists.saveDraft(draft.id, { ...payload, version: increased.version }, 1);
    summary = settlements.getSummary(draft.id);
    assert.equal(summary.payable_total_toman, 100000);
    assert.equal(summary.list.settlement_status, 'PARTIAL');
  } finally { db.close(); }
});

test('allocates customer payments to the oldest issued debt and keeps excess as credit', () => {
  const db = createDatabase();
  try {
    require('../src/db/migrations/023-customer-payments').up(db);
    require('../src/db/migrations/024-customer-invoice-allocations').up(db);
    require('../src/db/migrations/028-customer-payment-balances').up(db);
    const lists = createDeliveryListDraftService(db);
    const invoices = createDeliveryInvoiceService(db);
    const accounts = require('../src/services/customerPaymentService').createCustomerPaymentService(db);
    const createBilledList = (day) => {
      const draft = lists.createDraft(1);
      const saved = lists.saveDraft(draft.id, {
        version: draft.version, customer_id: 1,
        delivered_at: `2026-08-${day}T18:00:00+03:30`,
        expected_return_at: `2026-08-${Number(day) + 1}T11:00:00+03:30`,
        items: [{ product_id: 1, daily_price_toman: 100000, delivered_quantity: 1 }]
      });
      const delivered = lists.finalizeDraft(draft.id, saved.version, 1);
      lists.recordReturn(draft.id, {
        returned_at: `2026-08-${Number(day) + 1}T11:00:00+03:30`,
        items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }]
      }, 1);
      invoices.issueInvoice(draft.id, { lines: invoices.getPreview(draft.id).lines }, 1);
      return draft.id;
    };
    const first = createBilledList('24');
    const second = createBilledList('26');
    assert.throws(() => createDeliverySettlementService(db).recordPayment(first, {
      amount_toman: 1000, payment_method: 'CARD_TRANSFER', paid_at: '2026-08-28T11:00:00+03:30'
    }, 1), DeliveryListDraftError);
    const account = accounts.record(1, {
      amount_toman: 250000, payment_method: 'CASH', paid_at: '2026-08-28T12:00:00+03:30'
    }, 1);
    assert.equal(account.payments[0].credit_toman, 50000);
    assert.equal(account.payments[0].balance_after_toman, 0);
    assert.equal(account.payments[0].credit_after_toman, 50000);
    const allocations = db.prepare('SELECT delivery_list_id, amount_toman FROM customer_payment_allocations ORDER BY id').all();
    assert.deepEqual(allocations.map(({ delivery_list_id, amount_toman }) => [delivery_list_id, amount_toman]), [[first, 100000], [second, 100000]]);
    db.prepare('UPDATE delivery_lists SET archived_at = CURRENT_TIMESTAMP WHERE id = ?').run(first);
    accounts.voidPayment(1, account.payments[0].id, 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM payments WHERE voided_at IS NOT NULL').get().count, 2);
    const oldAllocatedPayment = db.prepare('SELECT id FROM payments WHERE delivery_list_id = ? AND voided_at IS NOT NULL LIMIT 1').get(first);
    accounts.record(1, {
      amount_toman: 200000, payment_method: 'CASH', paid_at: '2026-08-29T12:00:00+03:30'
    }, 1);
    const restored = accounts.restorePayment(account.payments[0].id, 1);
    assert.equal(restored.payments.find((payment) => payment.id === account.payments[0].id).credit_toman, 250000);
    assert.throws(() => createDeliverySettlementService(db).restorePayment(first, oldAllocatedPayment.id, 1), DeliveryListDraftError);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM customer_payment_allocations WHERE customer_payment_id = ?')
      .get(account.payments[0].id).count, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM payments WHERE voided_at IS NOT NULL').get().count, 2);
  } finally { db.close(); }
});

test('allocates partial customer payments to legacy debt and restores its balance after voiding', () => {
  const db = createDatabase();
  try {
    require('../src/db/migrations/023-customer-payments').up(db);
    require('../src/db/migrations/024-customer-invoice-allocations').up(db);
    require('../src/db/migrations/028-customer-payment-balances').up(db);
    const invoiceId = db.prepare(`INSERT INTO invoices
      (customer_id, date, price, invoice_type, status, settlement_status)
      VALUES (1, '2026-08-20', 100000, 'LEGACY', 'ISSUED', 'UNPAID')`).run().lastInsertRowid;
    const payments = require('../src/services/customerPaymentService').createCustomerPaymentService(db);
    const first = payments.record(1, {
      amount_toman: 40000, payment_method: 'CASH', paid_at: '2026-08-21T10:00:00+03:30'
    }, 1);
    assert.equal(first.payments[0].credit_toman, 0);
    assert.equal(first.payments[0].balance_after_toman, 60000);
    assert.equal(db.prepare('SELECT settlement_status, is_settled FROM invoices WHERE id = ?').get(invoiceId).settlement_status, 'PARTIAL');
    const second = payments.record(1, {
      amount_toman: 80000, payment_method: 'CASH', paid_at: '2026-08-22T10:00:00+03:30'
    }, 1);
    assert.equal(second.payments[0].credit_toman, 20000);
    assert.equal(second.payments[0].credit_after_toman, 20000);
    assert.equal(db.prepare('SELECT is_settled FROM invoices WHERE id = ?').get(invoiceId).is_settled, 1);
    payments.voidPayment(1, second.payments[0].id, 1);
    assert.equal(db.prepare('SELECT settlement_status, is_settled FROM invoices WHERE id = ?').get(invoiceId).settlement_status, 'PARTIAL');
    assert.equal(db.prepare('SELECT is_settled FROM invoices WHERE id = ?').get(invoiceId).is_settled, 0);
    const restored = payments.restorePayment(second.payments[0].id, 1);
    assert.equal(restored.payments.find((entry) => entry.id === second.payments[0].id).credit_toman, 20000);
    assert.equal(db.prepare('SELECT is_settled FROM invoices WHERE id = ?').get(invoiceId).is_settled, 1);
    const lists = createDeliveryListDraftService(db);
    const draft = lists.createDraft(1);
    const saved = lists.saveDraft(draft.id, {
      version: draft.version, customer_id: 1,
      delivered_at: '2026-08-23T18:00:00+03:30',
      expected_return_at: '2026-08-24T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 50000, delivered_quantity: 1 }]
    });
    const delivered = lists.finalizeDraft(draft.id, saved.version, 1);
    lists.recordReturn(draft.id, {
      returned_at: '2026-08-24T11:00:00+03:30',
      items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }]
    }, 1);
    const invoices = createDeliveryInvoiceService(db);
    invoices.issueInvoice(draft.id, { lines: invoices.getPreview(draft.id).lines }, 1);
    assert.equal(payments.getAccount(1).payments.find((entry) => entry.id === second.payments[0].id).credit_toman, 0);
    assert.equal(db.prepare('SELECT SUM(amount_toman) AS total FROM customer_payment_allocations WHERE delivery_list_id = ?')
      .get(draft.id).total, 20000);
    const standaloneId = db.prepare(`INSERT INTO invoices
      (customer_id, date, price, invoice_type, status, settlement_status, final_amount_toman)
      VALUES (1, '2026-08-25', 0, 'SUPPLEMENT', 'ISSUED', 'UNPAID', 70000)`).run().lastInsertRowid;
    payments.record(1, {
      amount_toman: 60000, payment_method: 'CASH', paid_at: '2026-08-26T10:00:00+03:30'
    }, 1);
    assert.equal(db.prepare('SELECT settlement_status FROM invoices WHERE id = ?').get(standaloneId).settlement_status, 'PARTIAL');
    assert.equal(db.prepare('SELECT SUM(amount_toman) AS total FROM customer_invoice_allocations WHERE invoice_id = ?')
      .get(standaloneId).total, 30000);
  } finally { db.close(); }
});

test('lays out A5 invoices in fixed 15-row pages with Persian digits and totals only on the last page', async () => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  for (const [count, expectedPages] of [[1, 1], [15, 1], [16, 2], [25, 2], [30, 2]]) {
    const discount = count === 25 ? 500000 : 0;
    const lines = Array.from({ length: count }, (_, index) => ({
      description: index === 0 ? 'دوربین V1 V8' : `محصول ${index + 1}`, quantity: 1, charged_days: 2,
      unit_price_toman: 100000, line_total_toman: 200000,
      billing_to_at: '2026-12-25T10:00:00+03:30'
    }));
    const buffer = await renderInvoicePdf({
      invoice: {
        invoice_number: '4051000', parent_invoice_number: count === 25 ? '4050000' : null,
        list_number: '4052000', collection_name: 'مؤسسه الهدی',
        customer_name: 'مشتری نمونه', issued_at: '2026-12-25T10:00:00+03:30',
        delivered_at: '2026-12-23T10:00:00+03:30', final_amount_toman: count * 200000 - discount,
        discount_amount_toman: discount
      },
      lines, adjustments: []
    });
    const document = await pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true }).promise;
    assert.equal(document.numPages, expectedPages, `${count} rows`);
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const { width, height } = page.getViewport({ scale: 1 });
      assert.ok(Math.abs(width - 419.53) < 0.1);
      assert.ok(Math.abs(height - 595.28) < 0.1);
      const pageText = (await page.getTextContent()).items.map((item) => item.str).join(' ');
      assert.doesNotMatch(pageText, /[0-9]/);
      if (pageNumber === 1) assert.match(pageText, /V۱.*V۸|V۸.*V۱/u);
      assert.match(pageText, /جمع کل/);
      assert.match(pageText, /تخفیف|تخفيف/);
      if (pageNumber < document.numPages) assert.doesNotMatch(pageText, /تومان/);
    }
    const lastPage = await document.getPage(document.numPages);
    const content = (await lastPage.getTextContent()).items.map((item) => item.str).join(' ');
    assert.match(content, /مؤسسة الهدى/);
    assert.match(content, /تحویل گیرنده|تحويل گيرنده/);
    assert.match(content, /۰۹۳۶۶۲۲۵۹۶۰/);
    if (count === 25) {
      assert.match(content, /پیوست: ۴۰۵۰۰۰۰/);
      assert.match(content, /۵۰۰,۰۰۰ تومان/);
      assert.match(content, /۳۰/);
    } else assert.match(content, /-\s+(?:تخفیف|تخفيف)/);
    await document.destroy();
  }
});

test('generates a downloadable Persian PDF for an issued workflow invoice', async () => {
  const db = createDatabase();
  try {
    db.prepare("UPDATE customers SET phone = '09120000000' WHERE id = 1").run();
    const listService = createDeliveryListDraftService(db);
    const invoiceService = createDeliveryInvoiceService(db);
    const draft = listService.createDraft(1);
    const saved = listService.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2026-08-24T18:00:00+03:30',
      expected_return_at: '2026-08-25T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 1500000, delivered_quantity: 2 }]
    });
    const delivered = listService.finalizeDraft(draft.id, saved.version, 1);
    listService.recordReturn(draft.id, {
      returned_at: '2026-08-25T11:00:00+03:30',
      items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 2 }]
    }, 1);
    const invoice = invoiceService.issueInvoice(draft.id, {
      issued_at: '2026-08-25T12:00:00+03:30',
      lines: invoiceService.getPreview(draft.id).lines,
      extras: [{ type: 'TRANSPORT', description: 'هزینه حمل تجهیزات', amount_toman: 200000 }],
      discount_percent_basis_points: 500,
      rounding_adjustment_toman: -10000,
      notes: 'با تشکر از مشتری گرامی'
    }, 1);

    const result = await createInvoicePdfService(db).generate(draft.id, invoice.id);
    assert.equal(result.filename, 'f4051000-14050602.pdf');
    assert.equal(result.buffer.subarray(0, 5).toString(), '%PDF-');
    assert.ok(result.buffer.length > 10000);
    assert.equal(result.data.lines.length, 1);
    assert.equal(result.data.adjustments.length, 3);
    assert.equal(result.data.invoice.parent_invoice_number, null);
    const eitaa = createEitaaInvoiceService(db);
    const preview = eitaa.preview(draft.id, invoice.id);
    assert.match(preview.text, /2 عدد/);
    assert.match(preview.text, /تجهیزات/);
    assert.match(preview.text, /تومان/);
    assert.match(preview.text, /آقای/);
    assert.match(preview.text, /شماره فاکتور: 4051000/);
    assert.doesNotMatch(preview.text, /شماره لیست/);
    assert.match(eitaa.preview(draft.id, invoice.id, 'MS').text, /تجهیزات خانم/);
    assert.match(eitaa.preview(draft.id, invoice.id, 'MS').caption, /فاکتور خانم «/);
    const pdf = await eitaa.pdfBuffer(draft.id, invoice.id);
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    const png = await eitaa.invoiceFile(draft.id, invoice.id, 'PNG');
    assert.equal(png.mime, 'image/png');
    assert.equal(png.filename, 'f4051000-14050602.png');
    assert.equal(png.buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    const jpeg = await eitaa.invoiceFile(draft.id, invoice.id, 'JPEG');
    assert.equal(jpeg.mime, 'image/jpeg');
    assert.equal(jpeg.filename, 'f4051000-14050602.jpg');
    assert.equal(jpeg.buffer.subarray(0, 2).toString('hex'), 'ffd8');
    assert.match(preview.caption, /^🧾 فاکتور آقای «.+»\n📅 تاریخ [0-9]{4}\/[0-9]{2}\/[0-9]{2}\n🔖 شماره فاکتور: [0-9]+\n🧮 [0-9,]+ تومان$/u);
    const originalFetch = globalThis.fetch;
    const originalToken = process.env.EITAAYAR_TOKEN;
    const originalChat = process.env.EITAAYAR_CHAT_ID;
    try {
      process.env.EITAAYAR_TOKEN = 'test-token';
      process.env.EITAAYAR_CHAT_ID = 'test-chat';
      globalThis.fetch = async (url, options) => {
        if (url.endsWith('/sendFile')) {
          assert.equal(options.body.get('file').type, 'application/pdf');
          assert.equal(options.body.get('file').name, 'f4051000-14050602.pdf');
          assert.equal(options.body.get('caption'), preview.caption);
        }
        else assert.match(options.body.get('text'), /تومان/);
        assert.equal(options.body.get('chat_id'), 'test-chat');
        return { ok: true, json: async () => ({ ok: true, result: { message_id: 123 } }) };
      };
      const imageSent = await eitaa.send(draft.id, invoice.id, 'IMAGE', 1);
      assert.equal(imageSent.dispatch.status, 'AWAITING_CONFIRMATION');
      assert.equal(invoiceService.getInvoice(draft.id, invoice.id).send_status, 'NOT_SENT');
      await assert.rejects(() => eitaa.send(draft.id, invoice.id, 'TEXT', 1), /ابتدا نتیجه ارسال قبلی/);
      const currentBeforeConfirmation = invoiceService.getInvoice(draft.id, invoice.id);
      assert.throws(() => invoiceService.updateInvoice(draft.id, invoice.id, {
        lines: currentBeforeConfirmation.lines, extras: currentBeforeConfirmation.extras,
        discount_percent_basis_points: currentBeforeConfirmation.discount_percent_basis_points,
        discount_amount_toman: currentBeforeConfirmation.fixed_discount_toman,
        rounding_adjustment_toman: currentBeforeConfirmation.rounding_adjustment_toman,
        notes: 'اصلاح در انتظار ارسال'
      }, 1), /ابتدا نتیجه ارسال قبلی/);
      const notDelivered = eitaa.confirm(draft.id, invoice.id, false, 1);
      assert.equal(notDelivered.dispatch.status, 'NOT_DELIVERED');
      globalThis.fetch = async (url, options) => {
        assert.ok(url.endsWith('/sendFile'));
        assert.equal(options.body.get('file').type, 'image/jpeg');
        assert.match(options.body.get('file').name, /\.jpg$/);
        assert.equal(options.body.get('caption'), preview.caption);
        return { ok: true, json: async () => ({ ok: true, result: { message_id: 125 } }) };
      };
      const jpegSent = await eitaa.send(draft.id, invoice.id, 'IMAGE', 1, 'MR', undefined, 'JPEG');
      assert.equal(jpegSent.dispatch.status, 'AWAITING_CONFIRMATION');
      eitaa.confirm(draft.id, invoice.id, false, 1);
      await assert.rejects(() => eitaa.send(draft.id, invoice.id, 'BOTH', 1), /قالب فاکتور نامعتبر/);
      globalThis.fetch = async () => ({ ok: true, status: 200,
        json: async () => ({ ok: false, description: 'chat not found test-chat' }) });
      const rejected = await eitaa.send(draft.id, invoice.id, 'TEXT', 1);
      assert.equal(rejected.dispatch.status, 'FAILED');
      assert.equal(rejected.error, 'chat not found [hidden]');
      assert.equal(eitaa.preview(draft.id, invoice.id).dispatch.error_message, rejected.error);
      globalThis.fetch = async (_url, options) => {
        assert.equal(options.body.get('text'), 'پیام ویرایش‌شده برای گروه');
        return { ok: true, json: async () => ({ ok: true, result: { message_id: 124 } }) };
      };
      const sent = await eitaa.send(draft.id, invoice.id, 'TEXT', 1, 'MR', 'پیام ویرایش‌شده برای گروه');
      assert.equal(sent.dispatch.status, 'AWAITING_CONFIRMATION');
      assert.equal(invoiceService.getInvoice(draft.id, invoice.id).send_status, 'NOT_SENT');
      const confirmed = eitaa.confirm(draft.id, invoice.id, true, 1);
      assert.equal(confirmed.invoice.send_status, 'NOT_SENT');
      assert.ok(confirmed.invoice.eitaa_issued_at);
      assert.equal(confirmed.dispatch.status, 'CONFIRMED');
      globalThis.fetch = async (url, options) => {
        assert.ok(url.endsWith('/sendFile'));
        assert.equal(options.body.get('caption'), eitaa.preview(draft.id, invoice.id, 'MS').caption);
        return { ok: true, json: async () => ({ ok: true, result: { message_id: 126 } }) };
      };
      const laterFile = await eitaa.send(draft.id, invoice.id, 'IMAGE', 1, 'MS');
      assert.equal(laterFile.dispatch.status, 'AWAITING_CONFIRMATION');
      eitaa.confirm(draft.id, invoice.id, true, 1);
      const current = invoiceService.getInvoice(draft.id, invoice.id);
      const revised = invoiceService.updateInvoice(draft.id, invoice.id, {
        lines: current.lines.map((line) => ({ ...line, unit_price_toman: Number(line.unit_price_toman) + 100000 })),
        extras: current.extras,
        discount_percent_basis_points: current.discount_percent_basis_points,
        discount_amount_toman: current.fixed_discount_toman,
        rounding_adjustment_toman: current.rounding_adjustment_toman,
        notes: 'نسخه اصلاح‌شده'
      }, 1);
      assert.equal(revised.eitaa_issued_at, null);
      assert.notEqual(revised.final_amount_toman, current.final_amount_toman);
      globalThis.fetch = async (url, options) => {
        assert.ok(url.endsWith('/sendMessage'));
        assert.equal(options.body.get('text'), eitaa.preview(draft.id, invoice.id).text);
        return { ok: true, json: async () => ({ ok: true, result: { message_id: 127 } }) };
      };
      const revisedSend = await eitaa.send(draft.id, invoice.id, 'TEXT', 1);
      assert.equal(revisedSend.dispatch.status, 'AWAITING_CONFIRMATION');
      eitaa.confirm(draft.id, invoice.id, true, 1);
      const actions = createDeliveryListDraftService(db).getList(draft.id).activity_history.map((entry) => entry.action);
      assert.ok(actions.includes('EITAA_SEND_ATTEMPT'));
      assert.ok(actions.includes('EITAA_SEND_REJECTED'));
      assert.ok(actions.includes('CONFIRM_EITAA_ISSUE'));
    } finally {
      globalThis.fetch = originalFetch;
      if (originalToken === undefined) delete process.env.EITAAYAR_TOKEN;
      else process.env.EITAAYAR_TOKEN = originalToken;
      if (originalChat === undefined) delete process.env.EITAAYAR_CHAT_ID;
      else process.env.EITAAYAR_CHAT_ID = originalChat;
    }
  } finally {
    db.close();
  }
});

test('builds reports from workflow lists, issued invoices and active payments', () => {
  const db = createDatabase();
  try {
    db.prepare("INSERT INTO customers (id, name) VALUES (2, 'مریم محمدی')").run();
    const insertList = db.prepare(`
      INSERT INTO delivery_lists (
        list_number, customer_id, customer_name_snapshot, status,
        invoice_status, invoice_send_status, settlement_status,
        delivered_at, completed_at, created_by_user_id, delivered_by_user_id
      ) VALUES (?, ?, ?, ?, 'ISSUED', ?, ?, ?, ?, 1, 1)
    `);
    const firstList = Number(insertList.run(
      '051000', 1, 'علی حیدری', 'COMPLETED', 'SENT', 'PARTIAL',
      '2026-08-01T10:00:00+03:30', '2026-08-02T10:00:00+03:30'
    ).lastInsertRowid);
    const secondList = Number(insertList.run(
      '051001', 2, 'مریم محمدی', 'REMAINING', 'NOT_SENT', 'PAID',
      '2026-08-03T10:00:00+03:30', null
    ).lastInsertRowid);
    const insertInvoice = db.prepare(`
      INSERT INTO invoices (
        customer_id, date, price, delivery_list_id, invoice_number,
        invoice_type, status, settlement_status, send_status,
        subtotal_toman, final_amount_toman, issued_at, issued_by_user_id
      ) VALUES (?, ?, ?, ?, ?, 'PRIMARY', 'ISSUED', ?, ?, ?, ?, ?, 1)
    `);
    const firstInvoice = Number(insertInvoice.run(
      1, '2026-08-02', 1500000, firstList, '4051000', 'PARTIAL', 'SENT',
      1500000, 1500000, '2026-08-02T12:00:00+03:30'
    ).lastInsertRowid);
    const secondInvoice = Number(insertInvoice.run(
      2, '2026-08-04', 2000000, secondList, '4051001', 'PAID', 'NOT_SENT',
      2000000, 2000000, '2026-08-04T12:00:00+03:30'
    ).lastInsertRowid);
    const insertPayment = db.prepare(`
      INSERT INTO payments (
        delivery_list_id, invoice_id, amount_toman, payment_method,
        paid_at, received_by_user_id
      ) VALUES (?, ?, ?, 'OTHER', ?, 1)
    `);
    insertPayment.run(firstList, firstInvoice, 500000, '2026-08-02T13:00:00+03:30');
    insertPayment.run(secondList, secondInvoice, 2000000, '2026-08-04T13:00:00+03:30');

    const service = createReportService(db);
    const allYears = service.getOverview();
    const reportYear = getPersianYear('2026-08-02T12:00:00+03:30');
    const selectedYear = service.getOverview({ persianYear: reportYear });

    assert.equal(allYears.summary.total_invoiced_toman, 3500000);
    assert.equal(allYears.summary.total_paid_toman, 2500000);
    assert.equal(allYears.summary.outstanding_toman, 1000000);
    assert.equal(allYears.summary.invoice_count, 2);
    assert.equal(allYears.summary.list_count, 2);
    assert.equal(allYears.operational.invoice_send.SENT, 1);
    assert.equal(allYears.operational.invoice_send.NOT_SENT, 1);
    assert.equal(allYears.operational.settlement.PARTIAL, 1);
    assert.equal(allYears.operational.settlement.PAID, 1);
    assert.equal(allYears.operational.list_status.COMPLETED, 1);
    assert.equal(allYears.operational.list_status.REMAINING, 1);
    assert.equal(allYears.top_customers[0].customer_name, 'مریم محمدی');
    assert.equal(allYears.top_customers[0].average_invoice_toman, 2000000);
    assert.equal(allYears.top_customers[0].outstanding_toman, 0);
    assert.equal(allYears.top_customers.find((customer) => customer.customer_id === 1).outstanding_toman, 1000000);
    assert.equal(allYears.dashboard.customer_count, 2);
    assert.equal(allYears.dashboard.product_count, 2);
    assert.equal(allYears.dashboard.category_count, 0);
    assert.equal(allYears.dashboard.recent_lists.length, 2);
    assert.equal(allYears.dashboard.recent_lists[0].list_number, '051001');
    assert.equal(allYears.dashboard.recent_payments.length, 2);
    assert.equal(allYears.dashboard.recent_payments[0].delivery_list_id, secondList);
    assert.deepEqual(allYears.available_years, [reportYear]);
    assert.equal(selectedYear.period_rows.length, 1);
    assert.equal(selectedYear.period_rows[0].invoice_count, 2);
    assert.equal(selectedYear.period_rows[0].list_count, 2);
    assert.equal(selectedYear.period_rows[0].total_invoiced_toman, 3500000);
  } finally {
    db.close();
  }
});

test('attributes delivered and received lists to their responsible internal users', () => {
  const db = createDatabase();
  try {
    db.prepare("INSERT INTO users (id, username, display_name) VALUES (2, 'admin', 'ادمین دریافت')").run();
    const listService = createDeliveryListDraftService(db);
    const draft = listService.createDraft(1);
    const saved = listService.saveDraft(draft.id, {
      version: draft.version,
      customer_id: 1,
      delivered_at: '2026-08-27T10:00:00+03:30',
      expected_return_at: '2026-08-27T11:00:00+03:30',
      items: [{ product_id: 1, daily_price_toman: 100000, delivered_quantity: 1 }]
    });
    const delivered = listService.finalizeDraft(draft.id, saved.version, 1);
    listService.recordReturn(draft.id, {
      returned_at: '2026-08-27T11:00:00+03:30',
      items: [{ delivery_list_item_id: delivered.items[0].id, healthy_quantity: 1 }]
    }, 2);

    const keys = periodKeys('2026-08-27T12:00:00+03:30');
    assert.equal(keys.year, '1405');
    assert.equal(keys.month, '1405-06');
    assert.equal(keys.week, '2026-08-22');
    const performanceService = createInternalUserPerformanceService(db);
    const deliveryPerformance = performanceService.getUserPerformance(1, new Date('2026-08-27T12:00:00+03:30'));
    const returnPerformance = performanceService.getUserPerformance(2, new Date('2026-08-27T12:00:00+03:30'));
    ['day', 'week', 'month', 'year'].forEach((period) => {
      assert.equal(deliveryPerformance[period].delivered, 1);
      assert.equal(deliveryPerformance[period].received, 0);
      assert.equal(returnPerformance[period].delivered, 0);
      assert.equal(returnPerformance[period].received, 1);
    });
    const selectedDay = keys.day.replaceAll('-', '/');
    assert.deepEqual(performanceService.getUserPerformanceRange(1, { from: selectedDay, to: selectedDay }), {
      delivered: 1,
      received: 0
    });
    assert.deepEqual(performanceService.getUserPerformanceRange(2, { from: selectedDay, to: selectedDay }), {
      delivered: 0,
      received: 1
    });
    assert.deepEqual(performanceService.getUserPerformanceRange(1, { from: '1405/01/01', to: '1405/01/02' }), {
      delivered: 0,
      received: 0
    });
    const overview = performanceService.getUserPerformanceOverview(
      1,
      '1405',
      new Date('2026-08-27T12:00:00+03:30')
    );
    assert.equal(overview.rows.find((row) => row.key === 'today').delivered, 1);
    assert.equal(overview.rows.find((row) => row.key === 'yesterday').delivered, 0);
    assert.equal(overview.rows.find((row) => row.key === 'last_7_days').received, 0);
    assert.equal(overview.rows.find((row) => row.key === 'month_06').delivered, 1);
    assert.equal(overview.rows.find((row) => row.key === 'year_total').received, 0);
    assert.equal(overview.rows.filter((row) => row.type === 'month').length, 6);
    const returnOverview = performanceService.getUserPerformanceOverview(
      2,
      '1405',
      new Date('2026-08-27T12:00:00+03:30')
    );
    assert.equal(returnOverview.rows.find((row) => row.key === 'last_7_days').received, 1);
    assert.equal(returnOverview.rows.find((row) => row.key === 'year_total').received, 1);
  } finally {
    db.close();
  }
});
