import { normalizeCargoUnit, isCargoUnit, toCargoBase, fromCargoBase, roundCargo } from './cargoUnits';
import { normalizeQualityOperator, numericQuality, qualityMeetsRequirement } from './oreVault';

function textKey(value, fallback = '—') {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function normalizedOre(value) {
  return textKey(value, '').toLocaleLowerCase();
}

function quantityInBase(entry) {
  const unit = normalizeCargoUnit(entry?.unit || 'un');
  const quantity = Number(entry?.quantity) || 0;
  return isCargoUnit(unit) ? toCargoBase(quantity, unit) : quantity;
}

function displayTotal(entries, unit) {
  const total = entries.reduce((sum, entry) => sum + quantityInBase(entry), 0);
  return {
    base: roundCargo(total),
    quantity: isCargoUnit(unit) ? roundCargo(fromCargoBase(total, unit)) : roundCargo(total),
    unit,
  };
}

/**
 * Resume o Baú sem somar silenciosamente lotes incompatíveis.
 * A unidade faz parte da chave do lote: SCU e cSCU aparecem separados,
 * mesmo sendo unidades conversíveis, para o usuário conferir a origem.
 */
export function summarizeOreVaultEntries(entries = []) {
  const list = Array.isArray(entries) ? entries.filter(Boolean) : [];
  const groups = new Map();

  list.forEach(entry => {
    const oreName = textKey(entry.ore_name, 'Minério sem nome');
    const unit = normalizeCargoUnit(entry.unit || 'un');
    const quality = textKey(entry.quality);
    const location = textKey(entry.location);
    const refined = Boolean(entry.refined);
    const key = [normalizedOre(oreName), quality.toLocaleLowerCase(), unit, location.toLocaleLowerCase(), refined ? 'refined' : 'raw'].join('|');
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        ore_name: oreName,
        quality,
        quality_value: numericQuality(quality),
        unit,
        location,
        refined,
        entries: [],
        quantity: 0,
        quantity_base: 0,
      });
    }
    groups.get(key).entries.push(entry);
  });

  return [...groups.values()].map(group => {
    const total = displayTotal(group.entries, group.unit);
    return { ...group, quantity: total.quantity, quantity_base: total.base, entry_count: group.entries.length };
  });
}

export function summarizeOreVaultByOre(entries = []) {
  const groups = summarizeOreVaultEntries(entries);
  const byOre = new Map();
  groups.forEach(group => {
    if (!byOre.has(group.ore_name)) byOre.set(group.ore_name, []);
    byOre.get(group.ore_name).push(group);
  });
  return [...byOre.entries()].map(([ore_name, lots]) => ({
    ore_name,
    lots,
    qualities: [...new Set(lots.map(lot => lot.quality))],
    units: [...new Set(lots.map(lot => lot.unit))],
    locations: [...new Set(lots.map(lot => lot.location))],
    mixed_quality: new Set(lots.map(lot => lot.quality.toLocaleLowerCase())).size > 1,
    mixed_unit: new Set(lots.map(lot => lot.unit)).size > 1,
    mixed_location: new Set(lots.map(lot => lot.location.toLocaleLowerCase())).size > 1,
    refined_lots: lots.filter(lot => lot.refined).length,
    total_entries: lots.reduce((sum, lot) => sum + lot.entry_count, 0),
  }));
}

/** Divide os lotes em elegíveis e não elegíveis para uma exigência de blueprint. */
export function summarizeOreEligibility(entries = [], requirement = {}) {
  const qualityMin = Number(requirement.quality_min) || 0;
  const operator = normalizeQualityOperator(requirement.quality_operator || requirement.operator || '>=');
  const materialName = normalizedOre(requirement.material_name || requirement.ore_name);
  const filtered = (Array.isArray(entries) ? entries : []).filter(entry => normalizedOre(entry.ore_name) === materialName && (Number(entry.quantity) || 0) > 0);
  const eligible = filtered.filter(entry => qualityMeetsRequirement(entry.quality, qualityMin, operator));
  const ineligible = filtered.filter(entry => !qualityMeetsRequirement(entry.quality, qualityMin, operator));
  const summarize = bucket => summarizeOreVaultEntries(bucket);
  return {
    material_name: requirement.material_name || requirement.ore_name || '',
    quality_min: qualityMin,
    quality_operator: operator,
    eligible: summarize(eligible),
    ineligible: summarize(ineligible),
    eligible_entries: eligible.length,
    ineligible_entries: ineligible.length,
  };
}

export function findMixedOreUnits(entries = []) {
  return summarizeOreVaultByOre(entries).filter(summary => summary.mixed_unit);
}
