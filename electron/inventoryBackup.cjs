'use strict';

const INVENTORY_BACKUP_VERSION = 2;
const MAX_STRUCTURED_FIELD_LENGTH = 2 * 1024 * 1024;
const MAX_IMAGE_FIELD_LENGTH = 8 * 1024 * 1024;
const MAX_JSON_UNWRAP_DEPTH = 12;

function safeString(value) {
  return typeof value === 'string' ? value : String(value ?? '');
}

/**
 * Desfaz somente um número limitado de camadas de JSON.stringify acidental.
 * Nunca tenta crescer o valor nem faz parse recursivo sem limite.
 */
function unwrapRepeatedJson(value, maxLength = MAX_STRUCTURED_FIELD_LENGTH) {
  let current = value;
  let depth = 0;
  while (typeof current === 'string' && depth < MAX_JSON_UNWRAP_DEPTH) {
    const raw = current.trim();
    if (!raw || raw.length > maxLength) return { value: null, repaired: true, reason: 'empty-or-too-large' };
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { break; }
    current = parsed;
    depth += 1;
  }
  return { value: current, repaired: depth > 1, depth };
}

function safeJsonField(value, fallback = [], maxLength = MAX_STRUCTURED_FIELD_LENGTH) {
  const result = unwrapRepeatedJson(value, maxLength);
  const candidate = result.value;
  if (!Array.isArray(candidate) && (!candidate || typeof candidate !== 'object')) {
    return { text: JSON.stringify(fallback), repaired: true, reason: result.reason || 'invalid-json-shape' };
  }
  try {
    const text = JSON.stringify(candidate);
    if (text.length > maxLength) return { text: JSON.stringify(fallback), repaired: true, reason: 'normalized-value-too-large' };
    return { text, repaired: Boolean(result.repaired), depth: result.depth };
  } catch (_) {
    return { text: JSON.stringify(fallback), repaired: true, reason: 'stringify-failed' };
  }
}

function safeImageField(value) {
  if (value === null || value === undefined || value === '') return { text: '', repaired: false };
  if (typeof value === 'object') {
    try {
      const text = JSON.stringify(value);
      return text.length <= MAX_IMAGE_FIELD_LENGTH
        ? { text, repaired: false }
        : { text: '', repaired: true, reason: 'image-too-large' };
    } catch (_) { return { text: '', repaired: true, reason: 'image-stringify-failed' }; }
  }
  const raw = safeString(value).trim();
  if (!raw || raw.length > MAX_IMAGE_FIELD_LENGTH) return { text: '', repaired: true, reason: 'image-too-large' };
  const result = unwrapRepeatedJson(raw, MAX_IMAGE_FIELD_LENGTH);
  const candidate = result.value;
  try {
    if (candidate && typeof candidate === 'object') {
      const text = JSON.stringify(candidate);
      if (text.length <= MAX_IMAGE_FIELD_LENGTH) return { text, repaired: Boolean(result.repaired), depth: result.depth };
    }
  } catch (_) { /* cai para vazio seguro */ }
  if (typeof candidate === 'string' && candidate.startsWith('data:image/') && candidate.length <= MAX_IMAGE_FIELD_LENGTH) {
    return { text: candidate, repaired: Boolean(result.repaired), depth: result.depth };
  }
  return { text: '', repaired: true, reason: 'invalid-image-json' };
}

/**
 * Converte um registro vindo do SQLite/renderer para uma forma segura.
 * Campos estruturados sempre retornam JSON canônico, nunca JSON serializado em camadas.
 */
function normalizeInventoryRecord(record = {}) {
  const normalized = { ...record };
  const repairs = {};
  for (const field of ['craft_status', 'craft_materials', 'craft_attachments', 'reservations']) {
    const result = safeJsonField(record[field], []);
    normalized[field] = result.text;
    if (result.repaired) repairs[field] = result.reason || `unwrapped-${result.depth || 1}-layers`;
  }
  const image = safeImageField(record.item_image);
  normalized.item_image = image.text;
  if (image.repaired) repairs.item_image = image.reason || `unwrapped-${image.depth || 1}-layers`;
  if (Object.keys(repairs).length) normalized._inventory_repairs = repairs;
  return normalized;
}

function buildInventoryBackup(records = [], exportedAt = new Date().toISOString()) {
  const normalizedRecords = Array.isArray(records) ? records.map(normalizeInventoryRecord) : [];
  return {
    version: INVENTORY_BACKUP_VERSION,
    exported_at: exportedAt,
    table: 'inventory_items',
    records: normalizedRecords,
    repairs: normalizedRecords.reduce((total, record) => total + (record._inventory_repairs ? 1 : 0), 0),
  };
}

function inventoryBackupCount(section) {
  return Array.isArray(section?.records) ? section.records.length : 0;
}

module.exports = {
  INVENTORY_BACKUP_VERSION,
  MAX_STRUCTURED_FIELD_LENGTH,
  MAX_IMAGE_FIELD_LENGTH,
  unwrapRepeatedJson,
  safeJsonField,
  safeImageField,
  normalizeInventoryRecord,
  buildInventoryBackup,
  inventoryBackupCount,
};
