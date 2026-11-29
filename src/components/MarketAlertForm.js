import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, ChevronRight, X } from 'lucide-react';
import {
  DEFAULT_MARKET_ALERT_MAX_RESULTS, MARKET_ALERT_AVAILABILITIES, MARKET_ALERT_MANUAL_MATCH_MODES, MARKET_ALERT_SOURCES,
  MAX_MARKET_ALERT_MAX_RESULTS, MIN_MARKET_ALERT_MAX_RESULTS, marketAlertDefaults,
} from '../data/uexMarketAlerts';
import {
  PRICE_MODES, QUALITY_PRESETS, RESULT_SORT_OPTIONS, blankAlertForm, countAdvancedFilters, formatUec, parseLooseNumber, suggestCatalogItems,
  summarizeAlertSentence, validateAlertForm,
} from '../data/marketAlertsView';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const numberText = value => (Number(value) > 0 ? String(value) : '');
const wholeNumber = value => Math.max(0, Math.round(Number(value) || 0));
const FIELD_ORDER = ['item', 'maxPrice', 'quality', 'stock', 'referencePrice'];
const FIELD_IDS = { item: 'ma-f-item', maxPrice: 'ma-f-max-price', quality: 'ma-f-quality-min', stock: 'ma-f-stock-min', referencePrice: 'ma-f-reference' };

function Switch({ checked, onChange, label, id }) {
  return (
    <button type="button" id={id} role="switch" aria-checked={checked} className="ma-switch" onClick={() => onChange(!checked)}>
      <span className="ma-switch-track" aria-hidden="true" />
      {label}
    </button>
  );
}

function FieldError({ message, id }) {
  if (!message) return null;
  return <div className="ma-field-error" id={id} role="alert"><AlertTriangle size={12} /> {message}</div>;
}

/**
 * Gaveta de criação/edição. `initialAlert` null = alerta novo.
 * `mode`: 'create' (também para duplicar) ou 'edit' (preserva o estado ativo/pausado).
 */
export default function MarketAlertForm({ mode = 'create', initialAlert = null, catalogItems = [], onSave, onClose }) {
  const [form, setForm] = useState(() => (initialAlert ? { ...marketAlertDefaults(initialAlert), ...initialAlert } : blankAlertForm()));
  const [entryMode, setEntryMode] = useState(() => (initialAlert?.itemMode === 'manual' ? 'manual' : 'catalog'));
  const [itemQuery, setItemQuery] = useState(() => initialAlert?.itemName || '');
  const [prices, setPrices] = useState(() => ({ min: numberText(initialAlert?.minPrice), max: numberText(initialAlert?.maxPrice), reference: numberText(initialAlert?.referencePrice) }));
  const [advancedOpen, setAdvancedOpen] = useState(() => countAdvancedFilters(initialAlert || {}) > 0);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [discardPrompt, setDiscardPrompt] = useState(false);
  const bodyRef = useRef(null);
  const itemInputRef = useRef(null);

  // Valores já interpretados (preços digitados como texto livre).
  const effective = useMemo(() => ({
    ...form,
    minPrice: parseLooseNumber(prices.min) || 0,
    maxPrice: parseLooseNumber(prices.max) || 0,
    referencePrice: parseLooseNumber(prices.reference) || 0,
  }), [form, prices]);

  const validation = useMemo(() => validateAlertForm(effective, { entryMode, itemQuery }), [effective, entryMode, itemQuery]);
  const errors = submitted ? validation.errors : {};
  const suggestions = useMemo(() => suggestCatalogItems(catalogItems, itemQuery, 8), [catalogItems, itemQuery]);
  const showSuggestions = suggestOpen && suggestions.length > 0 && !(entryMode === 'catalog' && form.itemId);
  const advancedCount = countAdvancedFilters(form);
  const summary = summarizeAlertSentence({ ...effective, resultSort: form.resultSort }, itemQuery);

  function update(patch) {
    setForm(previous => ({ ...previous, ...patch }));
    setDirty(true);
  }

  function requestClose() {
    if (dirty) setDiscardPrompt(true);
    else onClose();
  }

  useEffect(() => {
    itemInputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key !== 'Escape' || showSuggestions) return;
      event.stopPropagation();
      if (dirty) setDiscardPrompt(true);
      else onClose();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [dirty, onClose, showSuggestions]);

  function chooseSuggestion(item) {
    const name = item.name || '';
    setItemQuery(name);
    setSuggestOpen(false);
    setDirty(true);
    if (entryMode === 'catalog') update({ itemId: String(item.id || item.id_item || ''), itemName: name });
  }

  function handleItemChange(value) {
    setItemQuery(value);
    setSuggestOpen(true);
    setActiveIndex(0);
    setDirty(true);
    // Digitar depois de escolher um item do catálogo desfaz a escolha.
    if (entryMode === 'catalog' && form.itemId && value !== form.itemName) update({ itemId: '', itemName: '' });
  }

  function handleItemKeyDown(event) {
    if (!showSuggestions) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setSuggestOpen(false); return; }
    if (event.key === 'ArrowDown') { event.preventDefault(); setActiveIndex(index => (index + 1) % suggestions.length); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActiveIndex(index => (index - 1 + suggestions.length) % suggestions.length); }
    else if (event.key === 'Enter') { event.preventDefault(); chooseSuggestion(suggestions[activeIndex] || suggestions[0]); }
  }

  function switchEntryMode(next) {
    if (next === entryMode) return;
    setEntryMode(next);
    setDirty(true);
    setForm(previous => ({ ...previous, itemMode: next, itemId: next === 'manual' ? '' : previous.itemId }));
  }

  function clearSelectedItem() {
    setItemQuery('');
    update({ itemId: '', itemName: '' });
    window.setTimeout(() => itemInputRef.current?.focus(), 0);
  }

  function buildPayload() {
    const priceMode = form.priceMode;
    const qualityAny = Boolean(form.qualityAny);
    return {
      ...form,
      itemMode: entryMode,
      manualMatchMode: entryMode === 'manual' ? (form.manualMatchMode || 'title') : 'title',
      itemId: entryMode === 'catalog' ? form.itemId : '',
      itemName: itemQuery.trim(),
      enabled: mode === 'edit' ? form.enabled !== false : true,
      qualityAny,
      qualityMin: qualityAny ? 0 : clamp(wholeNumber(form.qualityMin), 0, 1000),
      qualityMax: qualityAny ? 1000 : clamp(Number.isFinite(Number(form.qualityMax)) && form.qualityMax !== '' ? wholeNumber(form.qualityMax) : 1000, 0, 1000),
      minPrice: priceMode === 'range' ? effective.minPrice : 0,
      maxPrice: priceMode === 'lowest' ? 0 : effective.maxPrice,
      referencePrice: effective.referencePrice,
      maxResults: clamp(Math.round(Number(form.maxResults) || DEFAULT_MARKET_ALERT_MAX_RESULTS), MIN_MARKET_ALERT_MAX_RESULTS, MAX_MARKET_ALERT_MAX_RESULTS),
      maxListingAgeDays: wholeNumber(form.maxListingAgeDays),
      maxSellerActivityDays: wholeNumber(form.maxSellerActivityDays),
      minListingStock: wholeNumber(form.minListingStock),
      maxListingStock: wholeNumber(form.maxListingStock),
    };
  }

  function handleSubmit() {
    setSubmitted(true);
    if (validation.list.length) {
      const first = FIELD_ORDER.find(field => validation.errors[field]);
      window.setTimeout(() => {
        const target = document.getElementById(FIELD_IDS[first]);
        if (target) { target.scrollIntoView?.({ block: 'center' }); target.focus(); }
      }, 0);
      return;
    }
    onSave(buildPayload());
  }

  const priceInvalid = Boolean(errors.maxPrice);

  return createPortal(
    <div className="ma-portal ma-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !dirty) onClose(); }}>
      <div className="ma-drawer" role="dialog" aria-modal="true" aria-labelledby="ma-drawer-title">
        <div className="ma-drawer-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="ma-drawer-title">{mode === 'edit' ? 'Editar alerta' : 'Novo alerta de compra'}</h2>
            <p>Avisa quando um anúncio ativo de venda bater com o que você procura.</p>
          </div>
          <button type="button" className="ma-icon-btn" onClick={requestClose} aria-label="Fechar formulário" title="Fechar (Esc)"><X size={16} /></button>
        </div>

        {discardPrompt && (
          <div className="ma-discard" role="alertdialog" aria-label="Descartar alterações">
            <span>Há alterações não salvas. Deseja descartá-las?</span>
            <button type="button" className="ma-btn is-small is-danger" onClick={onClose}>Descartar</button>
            <button type="button" className="ma-btn is-small" onClick={() => setDiscardPrompt(false)}>Continuar editando</button>
          </div>
        )}

        <div className="ma-drawer-body" ref={bodyRef}>
          {submitted && validation.list.length > 0 && (
            <div className="ma-form-error" role="alert">
              <strong>Corrija {validation.list.length === 1 ? 'o campo abaixo' : `os ${validation.list.length} campos abaixo`} para salvar:</strong>
              {validation.list.map(message => <span key={message}>• {message}</span>)}
            </div>
          )}

          {/* 1 · Item */}
          <fieldset className="ma-section">
            <legend><span className="ma-step">1</span> O que procurar</legend>
            <div className="ma-fields">
              <div className="ma-segmented" role="group" aria-label="Como escolher o item" style={{ width: 'fit-content' }}>
                <button type="button" aria-pressed={entryMode === 'catalog'} onClick={() => switchEntryMode('catalog')}>Catálogo UEX</button>
                <button type="button" aria-pressed={entryMode === 'manual'} onClick={() => switchEntryMode('manual')}>Item manual</button>
              </div>

              <div className="ma-field">
                <label htmlFor="ma-f-item">{entryMode === 'catalog' ? 'Item do catálogo' : 'Nome do item'}</label>
                {entryMode === 'catalog' && form.itemId ? (
                  <div className="ma-selected-item">
                    <Check size={15} /> {itemQuery}
                    <small>ID {form.itemId}</small>
                    <button type="button" className="ma-icon-btn ma-grow" onClick={clearSelectedItem} aria-label="Trocar item" title="Trocar item"><X size={14} /></button>
                  </div>
                ) : (
                  <div className="ma-combo">
                    <input
                      id="ma-f-item"
                      ref={itemInputRef}
                      className={`ma-input${errors.item ? ' is-invalid' : ''}`}
                      value={itemQuery}
                      onChange={event => handleItemChange(event.target.value)}
                      onFocus={() => setSuggestOpen(true)}
                      onBlur={() => window.setTimeout(() => setSuggestOpen(false), 140)}
                      onKeyDown={handleItemKeyDown}
                      placeholder={entryMode === 'catalog' ? 'Pesquise e selecione um item do catálogo' : 'Ex.: Carinite (Pure), Sadaryx, Yormandi Eye…'}
                      role="combobox"
                      aria-expanded={showSuggestions}
                      aria-controls="ma-suggestions"
                      aria-autocomplete="list"
                      aria-invalid={Boolean(errors.item)}
                      aria-describedby={errors.item ? 'ma-err-item' : undefined}
                      autoComplete="off"
                    />
                    {showSuggestions && (
                      <ul className="ma-listbox" id="ma-suggestions" role="listbox">
                        {suggestions.map((item, index) => (
                          <li key={`${item.id}-${item.name}`} role="option" aria-selected={index === activeIndex} className="ma-option" onMouseDown={event => { event.preventDefault(); chooseSuggestion(item); }} onMouseEnter={() => setActiveIndex(index)}>
                            <span>{item.name}</span>
                            <small>{item.category || item.company_name || (item.id ? `ID ${item.id}` : '')}</small>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                <FieldError id="ma-err-item" message={errors.item} />
                {entryMode === 'catalog' && catalogItems.length === 0 && (
                  <span className="ma-help">O catálogo UEX ainda não foi carregado neste computador. Use <strong>Item manual</strong> ou carregue o catálogo na tela de Insights.</span>
                )}
                {entryMode === 'manual' && <span className="ma-help">Sugestões do catálogo ajudam a digitar o nome exato; a busca tolera caixa, pontuação e uma letra errada.</span>}
              </div>

              {entryMode === 'manual' && (
                <div className="ma-field">
                  <span className="ma-label" id="ma-precision-label">Precisão da busca</span>
                  <div className="ma-radio-cards" role="radiogroup" aria-labelledby="ma-precision-label">
                    {MARKET_ALERT_MANUAL_MATCH_MODES.map(option => (
                      <button key={option.value} type="button" role="radio" aria-checked={(form.manualMatchMode || 'title') === option.value} className="ma-radio-card" onClick={() => update({ manualMatchMode: option.value })}>
                        <strong>{option.label}</strong>
                        <small>{option.description}</small>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </fieldset>

          {/* 2 · Preço */}
          <fieldset className="ma-section">
            <legend><span className="ma-step">2</span> Preço</legend>
            <div className="ma-fields">
              <div className="ma-segmented" role="group" aria-label="Critério de preço" style={{ width: 'fit-content' }}>
                {PRICE_MODES.map(option => (
                  <button key={option.value} type="button" aria-pressed={form.priceMode === option.value} onClick={() => update({ priceMode: option.value })}>{option.label}</button>
                ))}
              </div>
              <span className="ma-help">{PRICE_MODES.find(option => option.value === form.priceMode)?.hint}. A moeda é sempre UEC.</span>

              {form.priceMode !== 'lowest' && (
                <div className={`ma-fields${form.priceMode === 'range' ? ' is-two' : ''}`} style={{ paddingBottom: 0 }}>
                  {form.priceMode === 'range' && (
                    <div className="ma-field">
                      <label htmlFor="ma-f-min-price">Preço mínimo</label>
                      <div className="ma-suffix">
                        <input id="ma-f-min-price" className={`ma-input is-mono${priceInvalid ? ' is-invalid' : ''}`} inputMode="numeric" value={prices.min} onChange={event => { setPrices(previous => ({ ...previous, min: event.target.value })); setDirty(true); }} placeholder="50.000" />
                        <span>UEC</span>
                      </div>
                      {parseLooseNumber(prices.min) > 0 && <span className="ma-preview">{formatUec(parseLooseNumber(prices.min))}</span>}
                    </div>
                  )}
                  <div className="ma-field">
                    <label htmlFor="ma-f-max-price">Preço máximo</label>
                    <div className="ma-suffix">
                      <input id="ma-f-max-price" className={`ma-input is-mono${priceInvalid ? ' is-invalid' : ''}`} inputMode="numeric" value={prices.max} onChange={event => { setPrices(previous => ({ ...previous, max: event.target.value })); setDirty(true); }} placeholder="180.000" aria-invalid={priceInvalid} aria-describedby={errors.maxPrice ? 'ma-err-price' : undefined} />
                      <span>UEC</span>
                    </div>
                    {parseLooseNumber(prices.max) > 0 && <span className="ma-preview">{formatUec(parseLooseNumber(prices.max))}</span>}
                  </div>
                </div>
              )}
              <FieldError id="ma-err-price" message={errors.maxPrice} />
            </div>
          </fieldset>

          {/* 3 · Qualidade */}
          <fieldset className="ma-section">
            <legend><span className="ma-step">3</span> Qualidade</legend>
            <div className="ma-fields">
              <Switch id="ma-f-quality-any" checked={Boolean(form.qualityAny)} onChange={value => update({ qualityAny: value })} label="Qualquer qualidade" />
              {!form.qualityAny && (
                <>
                  <div className="ma-fields is-two" style={{ paddingBottom: 0 }}>
                    <div className="ma-field">
                      <label htmlFor="ma-f-quality-min">Mínima (0–1000)</label>
                      <input id="ma-f-quality-min" type="number" min="0" max="1000" className={`ma-input is-mono${errors.quality ? ' is-invalid' : ''}`} value={form.qualityMin} onChange={event => update({ qualityMin: event.target.value })} aria-invalid={Boolean(errors.quality)} aria-describedby={errors.quality ? 'ma-err-quality' : undefined} />
                    </div>
                    <div className="ma-field">
                      <label htmlFor="ma-f-quality-max">Máxima (0–1000)</label>
                      <input id="ma-f-quality-max" type="number" min="0" max="1000" className={`ma-input is-mono${errors.quality ? ' is-invalid' : ''}`} value={form.qualityMax} onChange={event => update({ qualityMax: event.target.value })} />
                    </div>
                  </div>
                  <div className="ma-chips" role="group" aria-label="Atalhos de qualidade mínima">
                    {QUALITY_PRESETS.map(preset => (
                      <button key={preset} type="button" className="ma-preset" onClick={() => update({ qualityMin: preset, qualityMax: 1000 })}>{preset === 1000 ? 'Q 1000' : `≥ ${preset}`}</button>
                    ))}
                  </div>
                  <FieldError id="ma-err-quality" message={errors.quality} />
                </>
              )}
              <label className="ma-check">
                <input type="checkbox" checked={Boolean(form.qualityKnownOnly)} onChange={event => update({ qualityKnownOnly: event.target.checked })} />
                <span>Só anúncios com qualidade informada<br /><span className="ma-help">Ignora anúncios que não dizem a qualidade do item.</span></span>
              </label>
            </div>
          </fieldset>

          {/* 4 · Resultados */}
          <fieldset className="ma-section">
            <legend><span className="ma-step">4</span> Resultados</legend>
            <div className="ma-fields is-two">
              <div className="ma-field">
                <label htmlFor="ma-f-max-results">Quantos anúncios mostrar</label>
                <input id="ma-f-max-results" type="number" min={MIN_MARKET_ALERT_MAX_RESULTS} max={MAX_MARKET_ALERT_MAX_RESULTS} className="ma-input is-mono" value={form.maxResults} onChange={event => update({ maxResults: event.target.value })} />
                <span className="ma-help">Os N melhores, em vez de parar no primeiro (1 a {MAX_MARKET_ALERT_MAX_RESULTS}).</span>
              </div>
              <div className="ma-field">
                <label htmlFor="ma-f-sort">Ordenar por</label>
                <select id="ma-f-sort" className="ma-select" value={form.resultSort} onChange={event => update({ resultSort: event.target.value })}>
                  {RESULT_SORT_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </div>
              {form.resultSort === 'value' && (
                <div className="ma-field" style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="ma-f-reference">Preço de referência</label>
                  <div className="ma-suffix">
                    <input id="ma-f-reference" className={`ma-input is-mono${errors.referencePrice ? ' is-invalid' : ''}`} inputMode="numeric" value={prices.reference} onChange={event => { setPrices(previous => ({ ...previous, reference: event.target.value })); setDirty(true); }} placeholder="200.000" aria-invalid={Boolean(errors.referencePrice)} aria-describedby={errors.referencePrice ? 'ma-err-reference' : undefined} />
                    <span>UEC</span>
                  </div>
                  <span className="ma-help">A oportunidade é o quanto cada anúncio está abaixo deste valor.</span>
                  <FieldError id="ma-err-reference" message={errors.referencePrice} />
                </div>
              )}
            </div>
          </fieldset>

          {/* 5 · Filtros avançados */}
          <fieldset className="ma-section">
            <button type="button" className="ma-adv-toggle" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen(open => !open)}>
              <span className="ma-step" style={{ display: 'inline-flex', width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: '50%', background: 'rgba(56,189,248,0.16)', color: 'var(--ma-accent)', fontFamily: 'var(--ma-mono)', fontSize: 11 }}>5</span>
              Filtros avançados
              {advancedCount > 0 && <span className="ma-badge is-accent">{advancedCount}</span>}
              <small>{advancedOpen ? 'recolher' : 'origem, disponibilidade, idade, vendedor, estoque'}</small>
              <ChevronRight className="ma-chevron" size={15} />
            </button>
            {advancedOpen && (
              <div className="ma-fields is-two">
                <div className="ma-field">
                  <label htmlFor="ma-f-source">Origem</label>
                  <select id="ma-f-source" className="ma-select" value={form.source} onChange={event => update({ source: event.target.value })}>
                    {MARKET_ALERT_SOURCES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </div>
                <div className="ma-field">
                  <label htmlFor="ma-f-availability">Disponibilidade</label>
                  <select id="ma-f-availability" className="ma-select" value={form.availability} onChange={event => update({ availability: event.target.value })}>
                    {MARKET_ALERT_AVAILABILITIES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </div>
                <div className="ma-field">
                  <label htmlFor="ma-f-age">Idade máxima do anúncio (dias)</label>
                  <input id="ma-f-age" type="number" min="0" className="ma-input is-mono" value={form.maxListingAgeDays} onChange={event => update({ maxListingAgeDays: event.target.value })} />
                  <span className="ma-help">0 = qualquer idade.</span>
                </div>
                <div className="ma-field">
                  <label htmlFor="ma-f-activity">Última atividade do vendedor (dias)</label>
                  <input id="ma-f-activity" type="number" min="0" className="ma-input is-mono" value={form.maxSellerActivityDays} onChange={event => update({ maxSellerActivityDays: event.target.value })} />
                  <span className="ma-help">0 = qualquer vendedor; exige data de atividade quando preenchido.</span>
                </div>
                <div className="ma-field">
                  <label htmlFor="ma-f-stock-min">Estoque mínimo</label>
                  <input id="ma-f-stock-min" type="number" min="0" className={`ma-input is-mono${errors.stock ? ' is-invalid' : ''}`} value={form.minListingStock} onChange={event => update({ minListingStock: event.target.value })} aria-invalid={Boolean(errors.stock)} aria-describedby={errors.stock ? 'ma-err-stock' : undefined} />
                </div>
                <div className="ma-field">
                  <label htmlFor="ma-f-stock-max">Estoque máximo</label>
                  <input id="ma-f-stock-max" type="number" min="0" className={`ma-input is-mono${errors.stock ? ' is-invalid' : ''}`} value={form.maxListingStock} onChange={event => update({ maxListingStock: event.target.value })} />
                </div>
                <div style={{ gridColumn: '1 / -1' }}><FieldError id="ma-err-stock" message={errors.stock} /></div>
              </div>
            )}
          </fieldset>

          {/* 6 · Automação */}
          <fieldset className="ma-section">
            <legend><span className="ma-step">6</span> Automação</legend>
            <div className="ma-fields">
              <Switch id="ma-f-auto" checked={form.automaticEnabled !== false} onChange={value => update({ automaticEnabled: value })} label="Incluir na pesquisa automática" />
              <span className="ma-help">Desligado, o alerta continua salvo e só é verificado quando você usa <strong>Verificar agora</strong>.</span>
            </div>
          </fieldset>
        </div>

        <div className="ma-drawer-foot">
          <div className="ma-summary"><strong>Resumo · </strong>{summary}</div>
          <div className="ma-foot-actions">
            <button type="button" className="ma-btn" onClick={requestClose}>Cancelar</button>
            <button type="button" className="ma-btn is-primary" onClick={handleSubmit}><Check size={14} /> {mode === 'edit' ? 'Salvar alterações' : 'Criar alerta'}</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
