'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildInventoryBackup, inventoryBackupCount } = require('./inventoryBackup.cjs');

test('backup do inventário preserva imagem, reservas, craft e timestamps', () => {
  const record = {
    id: 42,
    name: 'FR-66',
    item_image: 'data:image/png;base64,abc',
    reservations: '[{"blueprint":"FR-66"}]',
    craft_status: '[{"status":"completed"}]',
    craft_materials: '[{"name":"Iron","quantity":2}]',
    craft_attachments: '[{"name":"módulo"}]',
    created_at: '2026-11-20 10:00:00',
    updated_at: '2026-11-21 10:00:00',
  };
  const backup = buildInventoryBackup([record], '2026-11-21T00:00:00.000Z');
  assert.equal(backup.table, 'inventory_items');
  assert.equal(backup.version, 1);
  assert.equal(backup.exported_at, '2026-11-21T00:00:00.000Z');
  assert.deepEqual(backup.records[0], record);
  assert.equal(inventoryBackupCount(backup), 1);
  assert.notEqual(backup.records, [record]);
});

test('backup vazio e formato antigo não quebram a contagem', () => {
  assert.equal(inventoryBackupCount({}), 0);
  assert.equal(inventoryBackupCount({ records: null }), 0);
  assert.equal(inventoryBackupCount(null), 0);
});
