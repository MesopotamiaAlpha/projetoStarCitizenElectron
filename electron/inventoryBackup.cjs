'use strict';

const INVENTORY_BACKUP_VERSION = 1;

/**
 * Mantém todos os campos da tabela, inclusive imagem, reservas, craft e datas.
 * A cópia superficial evita que o objeto do banco seja alterado pelo chamador.
 */
function normalizeInventoryRecord(record = {}) {
  return { ...record };
}

function buildInventoryBackup(records = [], exportedAt = new Date().toISOString()) {
  return {
    version: INVENTORY_BACKUP_VERSION,
    exported_at: exportedAt,
    table: 'inventory_items',
    records: Array.isArray(records) ? records.map(normalizeInventoryRecord) : [],
  };
}

function inventoryBackupCount(section) {
  return Array.isArray(section?.records) ? section.records.length : 0;
}

module.exports = {
  INVENTORY_BACKUP_VERSION,
  normalizeInventoryRecord,
  buildInventoryBackup,
  inventoryBackupCount,
};
