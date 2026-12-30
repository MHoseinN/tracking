const deliveryWorkflowMigration = require('./001-delivery-workflow');
const removeLegacyReservationsMigration = require('./002-remove-legacy-reservations');
const convertLegacyAccountsMigration = require('./003-convert-legacy-accounts');
const internalUserProfilesMigration = require('./004-internal-user-profiles');
const internalUserNamesMigration = require('./005-internal-user-names');
const productPriceVersionsMigration = require('./006-product-price-versions');
const removeLostItemConceptMigration = require('./007-remove-lost-item-concept');
const itemReturnFollowUpMigration = require('./008-item-return-follow-up');
const damagedAssetsMigration = require('./009-damaged-assets');
const syncDamagedAssetsMigration = require('./010-sync-damaged-assets');
const softDeleteDamagedAssetsMigration = require('./011-soft-delete-damaged-assets');
const removeManagerCustomerStatusMigration = require('./012-remove-manager-customer-status');
const returnItemInvoiceExclusionMigration = require('./013-return-item-invoice-exclusion');
const eitaaInvoiceDispatchesMigration = require('./014-eitaa-invoice-dispatches');
const eitaaDispatchErrorMigration = require('./015-eitaa-dispatch-error');
const deliveryRecipientMigration = require('./016-delivery-recipient');
const productTagMigration = require('./017-product-tag');
const permanentInvoiceNumbersMigration = require('./018-permanent-invoice-numbers');
const recalculateInvoiceIssueStatusMigration = require('./019-recalculate-invoice-issue-status');
const separateEitaaIssuanceMigration = require('./020-separate-eitaa-issuance');
const invoiceSendChannelsMigration = require('./021-invoice-send-channels');
const persianProductDigitsMigration = require('./022-persian-product-digits');
const customerPaymentsMigration = require('./023-customer-payments');
const customerInvoiceAllocationsMigration = require('./024-customer-invoice-allocations');
const settlementEventsMigration = require('./025-settlement-events');
const itemDeliveredAtMigration = require('./026-item-delivered-at');
const repeatDeliveryItemsMigration = require('./027-repeat-delivery-items');
const customerPaymentBalancesMigration = require('./028-customer-payment-balances');

const migrations = [
  deliveryWorkflowMigration,
  removeLegacyReservationsMigration,
  convertLegacyAccountsMigration,
  internalUserProfilesMigration,
  internalUserNamesMigration,
  productPriceVersionsMigration,
  removeLostItemConceptMigration,
  itemReturnFollowUpMigration,
  damagedAssetsMigration,
  syncDamagedAssetsMigration,
  softDeleteDamagedAssetsMigration,
  removeManagerCustomerStatusMigration,
  returnItemInvoiceExclusionMigration,
  eitaaInvoiceDispatchesMigration,
  eitaaDispatchErrorMigration,
  deliveryRecipientMigration,
  productTagMigration,
  permanentInvoiceNumbersMigration,
  recalculateInvoiceIssueStatusMigration,
  separateEitaaIssuanceMigration,
  invoiceSendChannelsMigration,
  persianProductDigitsMigration,
  customerPaymentsMigration,
  customerInvoiceAllocationsMigration,
  settlementEventsMigration,
  itemDeliveredAtMigration,
  repeatDeliveryItemsMigration,
  customerPaymentBalancesMigration
];

function ensureMigrationTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

function runMigrations(db) {
  ensureMigrationTable(db);
  const applied = new Set(
    db.prepare('SELECT id FROM schema_migrations').all().map((row) => row.id)
  );

  migrations.forEach((migration) => {
    if (applied.has(migration.id)) {
      return;
    }

    const apply = db.transaction(() => {
      migration.up(db);
      db.prepare('INSERT INTO schema_migrations (id) VALUES (?)').run(migration.id);
    });

    if (migration.foreignKeysOff) {
      db.pragma('foreign_keys = OFF');
      try {
        apply();
      } finally {
        db.pragma('foreign_keys = ON');
      }
    } else {
      apply();
    }
    console.log(`[database] Applied migration ${migration.id}`);
  });

  const foreignKeyErrors = db.prepare('PRAGMA foreign_key_check').all();
  if (foreignKeyErrors.length > 0) {
    throw new Error(`Database foreign-key check failed: ${JSON.stringify(foreignKeyErrors)}`);
  }
}

module.exports = {
  migrations,
  runMigrations
};
