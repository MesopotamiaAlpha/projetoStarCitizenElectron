'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildInventoryBackup, inventoryBackupCount, normalizeInventoryRecord } = require('./inventoryBackup.cjs');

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
  assert.equal(backup.version, 2);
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

test('desfaz camadas repetidas de JSON sem gerar string infinita', () => {
  let corrupted = '[]';
  for (let index = 0; index < 10; index += 1) corrupted = JSON.stringify(corrupted);
  const record = normalizeInventoryRecord({ id: 7, name: 'Item recuperável', craft_status: corrupted });
  assert.equal(record.craft_status, '[]');
  assert.equal(record.name, 'Item recuperável');
  assert.match(record._inventory_repairs.craft_status, /unwrapped-/);
});

test('um campo inválido é isolado e os demais 52 registros continuam no backup', () => {
  const records = Array.from({ length: 52 }, (_, id) => ({
    id: id + 1,
    name: `Item ${id + 1}`,
    craft_materials: id === 17 ? '\\"\\\\\\"[]\\\\\\"\\"' : '[]',
  }));
  const backup = buildInventoryBackup(records);
  assert.equal(inventoryBackupCount(backup), 52);
  assert.equal(backup.records[0].name, 'Item 1');
  assert.equal(backup.records[17].craft_materials, '[]');
  assert.doesNotThrow(() => JSON.stringify(backup));
});
