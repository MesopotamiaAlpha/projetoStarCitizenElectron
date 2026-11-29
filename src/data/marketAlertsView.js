// Lógica de apresentação da tela "Alertas de Compra" (sem React, testável).
//
// Tudo aqui é derivado dos dados de uexMarketAlerts.js: nenhuma regra de busca muda.
import {
  MARKET_ALERT_SOURCES, MARKET_ALERT_AVAILABILITIES, MARKET_ALERT_MANUAL_MATCH_MODES,
  MIN_MARKET_ALERT_MAX_RESULTS, MAX_MARKET_ALERT_MAX_RESULTS, DEFAULT_MARKET_ALERT_MAX_RESULTS,
  MIN_MARKET_ALERT_INTERVAL_MINUTES, MAX_MARKET_ALERT_INTERVAL_MINUTES, marketAlertDefaults,
} from './uexMarketAlerts';

export const INTERVAL_PRESETS = Object.freeze([5, 15, 30, 60, 180]);

export const PRICE_MODES = Object.freeze([
  { value: 'lowest', label: 'Menor preço', hint: 'Traz os mais baratos disponíveis' },
  { value: 'limit', label: 'Até um valor', hint: 'Só anúncios até o preço máximo' },
  { value: 'range', label: 'Faixa de preço', hint: 'Entre um mínimo e um máximo' },
]);

export const RESULT_SORT_OPTIONS = Object.freeze([
  { value: 'price', label: 'Menor preço primeiro' },
  { value: 'quality', label: 'Maior qualidade primeiro' },
  { value: 'value', label: 'Melhor oportunidade (vs. referência)' },
  { value: 'newest', label: 'Anúncio mais recente primeiro' },
]);

export const QUALITY_PRESETS = Object.freeze([500, 700, 900, 1000]);

// ── Números e tempo ──────────────────────────────────────────────────────────
export function formatNumberPt(value, maximumFractionDigits = 2) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString('pt-BR', { maximumFractionDigits }) : '—';
}

export function formatUec(value) {
  const number = Number(value);
  return Number.isFinite(number) ? `${formatNumberPt(number)} UEC` : '—';
}

// Aceita ISO, milissegundos ou segundos (a API da UEX usa segundos).
export function toTimestampMs(value) {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return numeric < 1e11 ? numeric * 1000 : numeric;
  const parsed = Date.parse(String(value));
  return Number.isNaN(parsed) ? null : parsed;
}

export function formatRelativeTime(value, now = Date.now()) {
  const timestamp = toTimestampMs(value);
  if (!timestamp) return '';
  const seconds = Math.round((now - timestamp) / 1000);
  if (seconds < 45) return 'agora';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `há ${days} d`;
  return new Date(timestamp).toLocaleDateString('pt-BR');
}

export function formatCountdown(remainingMs) {
  const totalSeconds = Math.max(0, Math.ceil((Number(remainingMs) || 0) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}min`;
  return `${minutes}min ${String(seconds).padStart(2, '0')}s`;
}

// Campos de preço aceitam "180000", "180.000", "1.250.000", "1,5" e "180 000".
export function parseLooseNumber(text) {
  const raw = String(text ?? '').trim().replace(/\s+/g, '');
  if (!raw) return null;
  let normalized = raw;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)) normalized = raw.replace(/\./g, '').replace(',', '.');
  else if (/^\d+,\d+$/.test(raw)) normalized = raw.replace(',', '.');
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

export function qualityTone(quality) {
  const value = Number(quality);
  if (quality === null || quality === undefined || quality === '' || !Number.isFinite(value)) return 'unknown';
  if (value >= 900) return 'top';
  if (value >= 800) return 'high';
  if (value >= 500) return 'mid';
  return 'low';
}

// ── Rótulos ──────────────────────────────────────────────────────────────────
const labelOf = (list, value) => list.find(option => option.value === value)?.label || '';

export function sourceLabel(value) {
  return value ? (labelOf(MARKET_ALERT_SOURCES, value) || String(value)) : '';
}

export function availabilityLabel(value) {
  return value ? (labelOf(MARKET_ALERT_AVAILABILITIES, value) || String(value)) : '';
}

export function manualModeShortLabel(value) {
  return value === 'broad' ? 'Ampla' : 'Específica';
}

export function matchModeDescription(value) {
  return MARKET_ALERT_MANUAL_MATCH_MODES.find(mode => mode.value === value)?.description || '';
}

// ── Critérios do alerta (só o que foge do padrão) ───────────────────────────
function priceChip(alert) {
  if (alert.priceMode === 'lowest') return { id: 'price', label: 'Menor preço', tone: 'price' };
  if (alert.priceMode === 'range') return { id: 'price', label: `${formatNumberPt(alert.minPrice)}–${formatNumberPt(alert.maxPrice)} UEC`, tone: 'price' };
  return { id: 'price', label: `Até ${formatUec(alert.maxPrice)}`, tone: 'price' };
}

function qualityChip(alert) {
  if (alert.qualityAny !== false) return null;
  const min = Number(alert.qualityMin) || 0;
  const max = Number.isFinite(Number(alert.qualityMax)) ? Number(alert.qualityMax) : 1000;
  if (min > 0 && max >= 1000) return { id: 'quality', label: `Q ≥ ${min}`, tone: 'quality' };
  if (min <= 0 && max < 1000) return { id: 'quality', label: `Q ≤ ${max}`, tone: 'quality' };
  return { id: 'quality', label: `Q ${min}–${max}`, tone: 'quality' };
}

function stockChip(alert) {
  const min = Number(alert.minListingStock) || 0;
  const max = Number(alert.maxListingStock) || 0;
  if (min > 0 && max > 0) return { id: 'stock', label: `Estoque ${min}–${max}` };
  if (min > 0) return { id: 'stock', label: `Estoque ≥ ${min}` };
  if (max > 0) return { id: 'stock', label: `Estoque ≤ ${max}` };
  return null;
}

export function describeAlertCriteria(alert = {}) {
  const sortLabel = { quality: 'Ordem: qualidade', value: 'Ordem: oportunidade', newest: 'Ordem: mais recente' }[alert.resultSort];
  return [
    priceChip(alert),
    qualityChip(alert),
    alert.qualityKnownOnly ? { id: 'known', label: 'Qualidade identificada' } : null,
    alert.source ? { id: 'source', label: sourceLabel(alert.source) } : null,
    alert.availability ? { id: 'availability', label: availabilityLabel(alert.availability) } : null,
    Number(alert.maxListingAgeDays) > 0 ? { id: 'age', label: `Anúncio ≤ ${alert.maxListingAgeDays} d` } : null,
    Number(alert.maxSellerActivityDays) > 0 ? { id: 'activity', label: `Vendedor ativo ≤ ${alert.maxSellerActivityDays} d` } : null,
    stockChip(alert),
    sortLabel ? { id: 'sort', label: sortLabel } : null,
  ].filter(Boolean);
}

// Frase única usada no rodapé do formulário.
export function summarizeAlertSentence(alert = {}, itemName = '') {
  const name = String(itemName || alert.itemName || '').trim() || 'um item';
  const criteria = describeAlertCriteria(alert).map(chip => chip.label.replace(/^Ordem: /, 'ordem por '));
  const limit = Math.max(MIN_MARKET_ALERT_MAX_RESULTS, Math.min(MAX_MARKET_ALERT_MAX_RESULTS, Math.round(Number(alert.maxResults) || DEFAULT_MARKET_ALERT_MAX_RESULTS)));
  return `Avisar quando ${name} aparecer — ${criteria.join(' · ')} · até ${limit} anúncio${limit === 1 ? '' : 's'}`;
}

// ── Status do alerta ─────────────────────────────────────────────────────────
export function alertStatus(alert = {}, now = Date.now()) {
  if (alert.lastError) return { state: 'error', label: 'Falha na última verificação', tone: 'error', detail: String(alert.lastError) };
  if (alert.enabled === false) return { state: 'paused', label: 'Pausado', tone: 'paused' };
  const checkedAt = toTimestampMs(alert.lastCheckedAt);
  if (!checkedAt) return { state: 'never', label: 'Ainda não verificado', tone: 'idle' };
  const count = Number(alert.lastMatchCount) || 0;
  return {
    state: count > 0 ? 'matches' : 'waiting',
    label: `Verificado ${formatRelativeTime(checkedAt, now)}`,
    tone: count > 0 ? 'ok' : 'idle',
  };
}

export function filterAlerts(alerts = [], { query = '', status = 'all' } = {}, now = Date.now()) {
  const text = String(query || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  return (Array.isArray(alerts) ? alerts : []).filter(alert => {
    if (text) {
      const haystack = String(alert.itemName || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      if (!haystack.includes(text)) return false;
    }
    const state = alertStatus(alert, now).state;
    if (status === 'active') return alert.enabled !== false && state !== 'error';
    if (status === 'paused') return alert.enabled === false;
    if (status === 'error') return state === 'error';
    return true;
  });
}

export function countAlertsByStatus(alerts = [], now = Date.now()) {
  const list = Array.isArray(alerts) ? alerts : [];
  return {
    all: list.length,
    active: filterAlerts(list, { status: 'active' }, now).length,
    paused: filterAlerts(list, { status: 'paused' }, now).length,
    error: filterAlerts(list, { status: 'error' }, now).length,
  };
}

// ── Formulário ───────────────────────────────────────────────────────────────
export function blankAlertForm(overrides = {}) {
  return marketAlertDefaults({ itemMode: 'catalog', qualityAny: true, priceMode: 'lowest', manualMatchMode: 'title', ...overrides });
}

// Filtros avançados já preenchidos (para o selo "N ativos" da seção recolhida).
// "Qualidade identificada" fica na seção de qualidade, então não entra aqui.
export function countAdvancedFilters(form = {}) {
  return [
    form.source,
    form.availability,
    Number(form.maxListingAgeDays) > 0,
    Number(form.maxSellerActivityDays) > 0,
    Number(form.minListingStock) > 0,
    Number(form.maxListingStock) > 0,
  ].filter(Boolean).length;
}

/**
 * Mesmas regras da tela antiga, agora associadas ao campo certo.
 * `values` guarda o que foi digitado como TEXTO para os campos numéricos livres.
 * Retorna { errors: { campo: mensagem }, list: [mensagens na ordem dos campos] }.
 */
export function validateAlertForm(form = {}, { entryMode = 'catalog', itemQuery = '' } = {}) {
  const errors = {};
  const number = value => (Number.isFinite(Number(value)) ? Number(value) : 0);

  if (entryMode === 'catalog' && !form.itemId) errors.item = 'Selecione um item do catálogo UEX ou altere o modo para Item manual.';
  if (entryMode === 'manual' && String(itemQuery || '').trim().length < 2) errors.item = 'Informe pelo menos 2 caracteres para o item manual.';
  if (form.priceMode === 'limit' && number(form.maxPrice) <= 0) errors.maxPrice = 'Informe um preço máximo maior que zero ou escolha Menor preço.';
  if (form.priceMode === 'range') {
    if (number(form.minPrice) <= 0 || number(form.maxPrice) <= 0) errors.maxPrice = 'Na faixa de preço, informe valores maiores que zero.';
    else if (number(form.minPrice) > number(form.maxPrice)) errors.maxPrice = 'O preço mínimo não pode superar o máximo.';
  }
  if (!form.qualityAny && number(form.qualityMin) > number(form.qualityMax)) errors.quality = 'A qualidade mínima não pode ser maior que a máxima.';
  if (number(form.minListingStock) > 0 && number(form.maxListingStock) > 0 && number(form.minListingStock) > number(form.maxListingStock)) errors.stock = 'O estoque mínimo não pode superar o estoque máximo.';
  if (form.resultSort === 'value' && number(form.referencePrice) <= 0) errors.referencePrice = 'Informe um preço de referência para ordenar por oportunidade.';

  const order = ['item', 'maxPrice', 'quality', 'stock', 'referencePrice'];
  return { errors, list: order.filter(field => errors[field]).map(field => errors[field]) };
}

export function clampIntervalMinutes(value, fallback = 15) {
  const parsed = Number(value);
  const safe = Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  return Math.max(MIN_MARKET_ALERT_INTERVAL_MINUTES, Math.min(MAX_MARKET_ALERT_INTERVAL_MINUTES, Math.round(safe)));
}

export function describeInterval(minutes) {
  const value = Number(minutes) || 0;
  if (value >= 60 && value % 60 === 0) return `${value / 60} h`;
  return `${value} min`;
}

/** Sugestões do catálogo: sem acento/caixa, todas as palavras, começo do nome primeiro. */
export function suggestCatalogItems(items = [], query = '', limit = 8) {
  const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length || fold(query).length < 2) return [];
  return (Array.isArray(items) ? items : [])
    .map(item => ({ item, name: fold(item?.name) }))
    .filter(entry => entry.name && words.every(word => entry.name.includes(word)))
    .sort((a, b) => Number(b.name.startsWith(words[0])) - Number(a.name.startsWith(words[0])) || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(entry => entry.item);
}

// ── Ofertas encontradas ──────────────────────────────────────────────────────
export function groupIdOf(event = {}) {
  const name = String(event.groupName || event.alertName || event.itemName || 'Item UEX').trim() || 'Item UEX';
  return String(event.groupKey || `name:${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
}

export function groupMarketAlertEvents(events = [], { alertId = '', sort = 'recent' } = {}) {
  const groups = new Map();
  (Array.isArray(events) ? events : []).forEach(event => {
    if (alertId && String(event.alertId || '') !== String(alertId)) return;
    const key = groupIdOf(event);
    const name = String(event.groupName || event.alertName || event.itemName || 'Item UEX').trim() || 'Item UEX';
    const group = groups.get(key) || { key, name, events: [] };
    group.events.push(event);
    groups.set(key, group);
  });
  const result = Array.from(groups.values()).map(group => {
    const offers = [...group.events].sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0) || (Number(b.quality) || -1) - (Number(a.quality) || -1));
    const opportunities = offers.map(event => Number(event.opportunityScore)).filter(Number.isFinite);
    return {
      ...group,
      events: offers,
      cheapest: offers[0] || null,
      latestFoundAt: Math.max(0, ...offers.map(event => Number(event.dateAdded) || 0)),
      bestOpportunity: opportunities.length ? Math.max(...opportunities) : null,
      currency: offers[0]?.currency || 'UEC',
    };
  });
  return result.sort(sort === 'price'
    ? (a, b) => (Number(a.cheapest?.price) || 0) - (Number(b.cheapest?.price) || 0) || a.name.localeCompare(b.name, 'pt-BR')
    : (a, b) => b.latestFoundAt - a.latestFoundAt || a.name.localeCompare(b.name, 'pt-BR'));
}

export function bestOpportunityOf(events = []) {
  let best = null;
  (Array.isArray(events) ? events : []).forEach(event => {
    const score = Number(event.opportunityScore);
    if (!Number.isFinite(score) || score <= 0) return;
    if (!best || score > best.score) best = { score, event };
  });
  return best;
}
