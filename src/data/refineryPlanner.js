import { normalizeCargoUnit, isCargoUnit, toCargoBase, fromCargoBase, roundCargo } from './cargoUnits';

export function normalizeRefineryText(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function refineryCommodityName(row) {
  const commodity = row?.commodity;
  return row?.commodity_name
    || (typeof commodity === 'string' ? commodity : commodity?.name || commodity?.commodity_name)
    || row?.item_name
    || row?.name_commodity
    || row?.commodityName
    || row?.mineral_name
    || row?.name
    || '';
}

export function isOreOrRawCommodity(rowOrName) {
  const row = rowOrName && typeof rowOrName === 'object' ? rowOrName : null;
  const name = normalizeRefineryText(row ? refineryCommodityName(row) : rowOrName);
  // category/commodity_category são classificações amplas da UEX e podem ser
  // "Raw" mesmo em uma linha de rendimento válida. Só campos específicos de
  // tipo podem eliminar uma variante raw; type=ore é preservado.
  const type = normalizeRefineryText(row?.type || row?.item_type || row?.commodity_type);
  // Na UEX, o minério refinável normal costuma vir com type=ore.
  // Esse campo sozinho não identifica uma duplicata e deve ser preservado.
  if (type === 'raw') return true;
  return /(?:^|\s|\()ore\)?$/.test(name) || /(?:^|\s|\()raw\)?$/.test(name);
}

export function refineryTerminalName(row) {
  return row?.terminal_name || row?.terminal || row?.refinery_name || row?.location || row?.name_terminal || row?.terminalName || '—';
}

export function refineryMethodId(row) {
  return row?.id_refinery_method ?? row?.refinery_method_id ?? row?.method_id ?? row?.id_method ?? '';
}

export function refineryMethodName(row, methods = []) {
  const direct = row?.method_name || row?.refinery_method_name || row?.method || row?.name_method;
  if (direct) return direct;
  const id = String(refineryMethodId(row));
  const match = methods.find(method => String(method?.id ?? method?.id_refinery_method ?? method?.method_id ?? '') === id);
  return match?.name || match?.method_name || match?.code || (id ? `Método ${id}` : 'Método não informado');
}

function parseRefineryNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const text = String(value)
    .trim()
    .replace(/[−–—]/g, '-')
    .replace(/%/g, '')
    .replace(',', '.');
  const parsed = Number(text);
  if (Number.isFinite(parsed)) return parsed;
  const fallback = Number.parseFloat(text);
  return Number.isFinite(fallback) ? fallback : null;
}

function firstNumber(row, keys) {
  for (const key of keys) {
    const value = parseRefineryNumber(row?.[key]);
    if (value !== null) return value;
  }
  return 0;
}

export function refineryBonus(row) {
  return firstNumber(row, ['value', 'yield', 'value_current', 'yield_current', 'current_yield', 'bonus', 'bonus_percent', 'yield_bonus', 'percentage', 'value_percent', 'yield_percent', 'bonus_value']);
}

export function refineryRating(row, kind) {
  return firstNumber(row, [`rating_${kind}`, `${kind}_rating`, `score_${kind}`]);
}

export function filterRefineryYields({ yields = [], methods = [], ore = '', terminal = 'all', method = 'all', positiveOnly = false } = {}) {
  const target = normalizeRefineryText(ore);
  return yields
    .filter(row => {
      // O endpoint oficial refineries_yields já retorna somente combinações
      // refináveis e identifica cada linha por id_commodity/id_terminal. Não
      // aplicar a heurística do sufixo "Ore" nesse formato, pois a UEX pode
      // nomear o commodity como "Titanium Ore". A regra antiga continua útil
      // para snapshots auxiliares sem os IDs oficiais.
      const officialUexYield = row?.id_commodity != null || row?.id_terminal != null;
      if (!officialUexYield && isOreOrRawCommodity(row)) return false;
      const commodity = normalizeRefineryText(refineryCommodityName(row));
      if (target && commodity !== target && !commodity.includes(target)) return false;
      if (terminal !== 'all' && refineryTerminalName(row) !== terminal) return false;
      const methodName = refineryMethodName(row, methods);
      if (method !== 'all' && methodName !== method) return false;
      return !positiveOnly || refineryBonus(row) > 0;
    })
    .map(row => ({
      ...row,
      commodity: refineryCommodityName(row) || ore,
      terminal: refineryTerminalName(row),
      method: refineryMethodName(row, methods),
      bonus: refineryBonus(row),
      ratingYield: refineryRating(row, 'yield'),
      ratingCost: refineryRating(row, 'cost'),
      ratingSpeed: refineryRating(row, 'speed'),
    }));
}

export function sortRefineryRecommendations(rows, sort = 'bonus') {
  return [...rows].sort((a, b) => {
    if (sort === 'speed') return b.ratingSpeed - a.ratingSpeed || b.bonus - a.bonus;
    if (sort === 'cost') return b.ratingCost - a.ratingCost || b.bonus - a.bonus;
    if (sort === 'yieldRating') return b.ratingYield - a.ratingYield || b.bonus - a.bonus;
    return b.bonus - a.bonus || b.ratingYield - a.ratingYield;
  });
}

export function calculateRefineEstimate(quantity, unit, bonusPercent, pricePerScu = 0) {
  const normalized = normalizeCargoUnit(unit);
  const input = Number(quantity) || 0;
  if (!input || !isCargoUnit(normalized)) return { input: 0, output: 0, unit: normalized || unit, outputScu: 0, value: 0, multiplier: 1 };
  const baseInput = toCargoBase(input, normalized);
  const multiplier = 1 + Math.max(0, Number(bonusPercent) || 0) / 100;
  const outputBase = roundCargo(baseInput * multiplier);
  const output = fromCargoBase(outputBase, normalized);
  const outputScu = fromCargoBase(outputBase, 'SCU');
  return {
    input,
    unit: normalized,
    inputBase: baseInput,
    output: roundCargo(output),
    outputBase,
    outputScu,
    multiplier,
    bonusAmount: roundCargo(outputBase - baseInput),
    value: roundCargo(outputScu * (Number(pricePerScu) || 0)),
  };
}
