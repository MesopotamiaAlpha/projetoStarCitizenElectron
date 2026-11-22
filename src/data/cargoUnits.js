// Conversões de carga do Star Citizen.
// A unidade-base interna é cSCU para manter compatibilidade com o Tracking
// existente, que já persistia coletas SCU/cSCU nessa unidade.

export const CARGO_UNITS = ['SCU', 'cSCU', 'mSCU', 'μSCU'];

const UNIT_ALIASES = {
  scu: 'SCU',
  cscu: 'cSCU',
  mscu: 'mSCU',
  μscu: 'μSCU',
  µscu: 'μSCU',
  uscu: 'μSCU',
  'micro scu': 'μSCU',
  'micro-scu': 'μSCU',
};

// Fator para cSCU: 1 SCU = 100 cSCU = 1.000 mSCU = 1.000.000 μSCU.
const TO_CSCU = {
  SCU: 100,
  cSCU: 1,
  mSCU: 0.1,
  μSCU: 0.0001,
};

export function normalizeCargoUnit(unit) {
  const raw = String(unit || '').trim();
  return UNIT_ALIASES[raw.toLowerCase()] || raw;
}

export function isCargoUnit(unit) {
  return Object.prototype.hasOwnProperty.call(TO_CSCU, normalizeCargoUnit(unit));
}

export function areCargoUnitsCompatible(first, second) {
  const a = normalizeCargoUnit(first);
  const b = normalizeCargoUnit(second);
  return isCargoUnit(a) && isCargoUnit(b);
}

function cleanNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

// Arredondamento controlado: evita resíduos binários como 12.910999999999998
// sem limitar a precisão necessária para μSCU.
export function roundCargo(value, decimals = 9) {
  const n = cleanNumber(value);
  const factor = 10 ** decimals;
  return Math.round((n + Number.EPSILON) * factor) / factor;
}

export function toCargoBase(amount, unit) {
  const normalized = normalizeCargoUnit(unit);
  const factor = TO_CSCU[normalized];
  if (factor === undefined) return cleanNumber(amount);
  return roundCargo(cleanNumber(amount) * factor);
}

export function fromCargoBase(amount, unit) {
  const normalized = normalizeCargoUnit(unit);
  const factor = TO_CSCU[normalized];
  if (factor === undefined || factor === 0) return cleanNumber(amount);
  return roundCargo(cleanNumber(amount) / factor);
}

export function cargoToScu(amount, unit) {
  return fromCargoBase(toCargoBase(amount, unit), 'SCU');
}

export function cargoToCscu(amount, unit) {
  return toCargoBase(amount, unit);
}

/**
 * Divide uma carga em SCU inteiros e o restante fracionário em SCU.
 * Exemplo: 754,3 cSCU = 7 SCU + 0,543 SCU = 7,543 SCU.
 * A aritmética continua sendo feita na unidade-base cSCU.
 */
export function splitCargoBase(amount) {
  let base = roundCargo(amount);
  let wholeScu = Math.floor((base + 1e-9) / 100);
  let remainderCscu = roundCargo(base - (wholeScu * 100));
  if (remainderCscu >= 100) {
    wholeScu += 1;
    remainderCscu = roundCargo(remainderCscu - 100);
  }
  if (remainderCscu < 0) remainderCscu = 0;
  return {
    base,
    wholeScu,
    remainderCscu,
    scu: fromCargoBase(base, 'SCU'),
  };
}

export function cargoComposition(amount, unit) {
  const parsedAmount = typeof amount === 'string' ? parseCargoInput(amount, unit) : amount;
  const base = toCargoBase(parsedAmount, unit);
  const split = splitCargoBase(base);
  const fractionScu = fromCargoBase(split.remainderCscu, 'SCU');
  const formattedTotal = formatCargoNumber(split.scu, 9);
  const formattedWhole = formatCargoNumber(split.wholeScu, 0);
  const formattedFraction = formatCargoNumber(fractionScu, 9);
  const formattedRemainder = formatCargoNumber(split.remainderCscu, 9);
  const fractionText = normalizeCargoUnit(unit) === 'cSCU'
    ? `${formattedRemainder} cSCU`
    : `${formattedFraction} SCU`;
  return {
    ...split,
    unit: normalizeCargoUnit(unit),
    fractionScu,
    // Fórmula principal: a parte fracionária continua sendo expressa em SCU.
    // Ex.: 754,3 cSCU = 7 SCU + 0,543 SCU = 7,543 SCU.
    text: `${formattedWhole} SCU + ${fractionText}`,
    formulaText: `${formattedWhole} SCU + ${fractionText} = ${formattedTotal} SCU`,
    cscuText: `${formatCargoNumber(split.base, 9)} cSCU interno`,
    totalText: `${formattedTotal} SCU total · ${formatCargoNumber(split.base, 9)} cSCU`,
  };
}

/**
 * Normaliza uma quantidade digitada para o formato canônico do Baú.
 * Exemplo: 0.5456 SCU => 54.56 cSCU.
 * O valor original continua podendo ser exibido na interface, mas o
 * armazenamento fica consistente e independente da unidade escolhida.
 */
export function cargoInputToStorage(value, inputUnit = 'cSCU') {
  const normalized = normalizeCargoUnit(inputUnit);
  return {
    quantity: toCargoBase(parseCargoInput(value, normalized), normalized),
    unit: 'cSCU',
    inputUnit: normalized,
  };
}

export function formatCargoBreakdown(amount, unit) {
  const normalized = normalizeCargoUnit(unit);
  if (!isCargoUnit(normalized)) return `${formatCargoNumber(amount, 6)} ${normalized || 'un'}`;
  const composition = cargoComposition(amount, normalized);
  return `${formatCargoNumber(composition.scu, 9)} SCU (${composition.text}) · ${formatCargoNumber(composition.base, 9)} cSCU`;
}

export function parseCargoInput(value, unit = '') {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const raw = String(value ?? '').trim().replace(/\s+/g, '');
  if (!raw) return 0;

  // Quando os dois separadores aparecem, o último é tratado como decimal.
  if (raw.includes(',') && raw.includes('.')) {
    const decimalSeparator = raw.lastIndexOf(',') > raw.lastIndexOf('.') ? ',' : '.';
    const thousandsSeparator = decimalSeparator === ',' ? '.' : ',';
    const normalized = raw.split(thousandsSeparator).join('').replace(decimalSeparator, '.');
    return Number(normalized) || 0;
  }

  // O jogo normalmente exibe SCU, mSCU e μSCU com ponto decimal:
  // "1.960 SCU" significa 1,960 SCU, não 1.960 SCU (mil novecentos e sessenta).
  // Mantemos a heurística de milhar somente para cSCU, cuja entrada legada
  // "12.911 cSCU" representa doze mil novecentos e onze cSCU.
  if (raw.includes('.') && normalizeCargoUnit(unit) === 'cSCU') {
    const parts = raw.split('.');
    const looksLikeThousands = parts.length > 1
      && parts[0] !== '0'
      && parts.slice(1).every(part => part.length === 3);
    if (looksLikeThousands) return Number(parts.join('')) || 0;
  }

  return Number(raw.replace(',', '.')) || 0;
}

export function normalizeCargoQuantity(value, unit) {
  const normalized = normalizeCargoUnit(unit);
  if (isCargoUnit(normalized)) {
    // Valores numéricos internos não devem passar pela heurística de milhar
    // usada para texto brasileiro (ex.: "2.000.000"). Sem esta distinção,
    // 109.891 SCU poderia ser interpretado como 109.891 unidades.
    if (typeof value === 'number') return roundCargo(Number.isFinite(value) ? value : 0);
    return roundCargo(parseCargoInput(value, normalized));
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

export function cargoInputStep(unit) {
  const normalized = normalizeCargoUnit(unit);
  if (normalized === 'SCU') return '0.000001';
  if (normalized === 'cSCU') return '0.0001';
  if (normalized === 'mSCU') return '0.001';
  if (normalized === 'μSCU') return '1';
  return '1';
}

export function formatCargoNumber(value, maximumFractionDigits = 6) {
  return Number(value || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits,
  });
}

export function cargoEquivalentTotal(entries = [], preferredUnit = '') {
  if (!entries.length) return { total: 0, unit: normalizeCargoUnit(preferredUnit) || 'un' };
  const units = entries.map(entry => normalizeCargoUnit(entry.unit || 'un'));
  const allCargo = units.every(isCargoUnit);
  const unit = normalizeCargoUnit(preferredUnit || units[0]);
  if (!allCargo) {
    return {
      total: entries.reduce((sum, entry) => sum + cleanNumber(entry.quantity), 0),
      unit,
    };
  }
  const base = entries.reduce((sum, entry) => sum + toCargoBase(entry.quantity, entry.unit), 0);
  return { total: fromCargoBase(base, unit), unit };
}

/**
 * Analisa uma quantidade digitada no Baú sem bloquear o usuário.
 * A intenção é detectar o erro comum de informar uma fração de SCU em SCU
 * ou uma quantidade grande de cSCU/mSCU que provavelmente foi pensada em SCU.
 */
export function analyzeCargoQuantityInput(value, unit) {
  const normalizedUnit = normalizeCargoUnit(unit);
  if (!isCargoUnit(normalizedUnit)) return { applicable: false };
  const parsed = parseCargoInput(value, normalizedUnit);
  if (!Number.isFinite(parsed) || parsed <= 0) return { applicable: true, valid: false };

  const scu = cargoToScu(parsed, normalizedUnit);
  const cscu = cargoToCscu(parsed, normalizedUnit);
  const units = cscu;
  const result = {
    applicable: true,
    valid: true,
    unit: normalizedUnit,
    input: roundCargo(parsed),
    scu: roundCargo(scu),
    cscu: roundCargo(cscu),
    units: roundCargo(units),
    formula: `${formatCargoNumber(parsed, 9)} ${normalizedUnit} = ${formatCargoNumber(cscu, 9)} cSCU = ${formatCargoNumber(scu, 9)} SCU = ${formatCargoNumber(units, 9)} Units`,
    severity: 'info',
    warning: '',
    suggestedUnit: '',
    suggestedValue: '',
  };

  if (normalizedUnit === 'SCU' && !Number.isInteger(parsed)) {
    result.severity = 'warning';
    result.warning = `A quantidade é menor que 1 SCU e parece mais clara em cSCU. ${formatCargoNumber(parsed, 9)} SCU correspondem a ${formatCargoNumber(cscu, 9)} cSCU.`;
    result.suggestedUnit = 'cSCU';
    result.suggestedValue = String(roundCargo(cscu));
  } else if (normalizedUnit === 'cSCU' && parsed > 0 && parsed < 1) {
    result.severity = 'warning';
    result.warning = `${formatCargoNumber(parsed, 9)} cSCU é uma quantidade muito pequena. Se este número veio da tela do jogo, provavelmente era ${formatCargoNumber(parsed, 9)} SCU, que equivale a ${formatCargoNumber(parsed * 100, 9)} cSCU.`;
    result.suggestedUnit = 'SCU';
    result.suggestedValue = String(roundCargo(parsed));
  } else if (normalizedUnit === 'mSCU' && parsed >= 1000) {
    result.severity = 'warning';
    result.warning = `${formatCargoNumber(parsed, 9)} mSCU equivalem a ${formatCargoNumber(scu, 9)} SCU. Confira a unidade escolhida.`;
    result.suggestedUnit = 'SCU';
    result.suggestedValue = String(roundCargo(scu));
  } else if (normalizedUnit === 'μSCU' && parsed >= 1000000) {
    result.severity = 'warning';
    result.warning = `${formatCargoNumber(parsed, 9)} μSCU equivalem a ${formatCargoNumber(scu, 9)} SCU. Confira a unidade escolhida.`;
    result.suggestedUnit = 'SCU';
    result.suggestedValue = String(roundCargo(scu));
  }

  return result;
}
