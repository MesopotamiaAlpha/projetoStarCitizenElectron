import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, BellRing, ChevronsDownUp, ChevronsUpDown, Copy, Inbox, Loader2, Pencil, Plus, RefreshCw, Search, Timer, Trash2, TrendingDown, X,
} from 'lucide-react';
import {
  MARKET_ALERT_SETTINGS_UPDATED_EVENT, MARKET_ALERTS_CHECKED_EVENT, MARKET_ALERTS_UPDATED_EVENT,
  checkMarketAlerts, consumeMarketAlertFocus, dismissMarketAlertEvent, loadMarketAlertEvents, loadMarketAlertFocus, loadMarketAlertSettings, loadMarketAlerts,
  marketAlertDefaults, removeMarketAlert, removeMarketAlertEventsByGroup, saveMarketAlertSettings, saveMarketAlerts, shouldCheckMarketAlertAutomatically, upsertMarketAlert,
} from '../data/uexMarketAlerts';
import { loadUexItemsDB } from '../data/uexItemsDB';
import {
  INTERVAL_PRESETS, alertStatus, bestOpportunityOf, clampIntervalMinutes, countAlertsByStatus, describeAlertCriteria, describeInterval, filterAlerts,
  formatCountdown, formatNumberPt, groupIdOf, groupMarketAlertEvents, manualModeShortLabel,
} from '../data/marketAlertsView';
import MarketAlertForm from '../components/MarketAlertForm';
import { OfferDetailsModal, OfferGroup, MARKET_FALLBACK_URL } from '../components/MarketAlertOffers';
import '../marketAlerts.css';

// ── utilidades de interface ──────────────────────────────────────────────────
function useNow(intervalMs, enabled = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs, enabled]);
  return now;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function useToasts() {
  const [toasts, setToasts] = useState([]);
  const counter = useRef(0);
  const timers = useRef(new Map());

  const dismissToast = useCallback(id => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts(current => current.filter(toast => toast.id !== id));
  }, []);

  const pushToast = useCallback((message, tone = 'info', action = null) => {
    counter.current += 1;
    const id = counter.current;
    setToasts(current => [...current.slice(-3), { id, message, tone, action }]);
    timers.current.set(id, window.setTimeout(() => dismissToast(id), action ? 10000 : 6000));
    return id;
  }, [dismissToast]);

  useEffect(() => {
    const active = timers.current;
    return () => active.forEach(timer => window.clearTimeout(timer));
  }, []);
  return { toasts, pushToast, dismissToast };
}

function ToastHost({ toasts, onDismiss }) {
  if (!toasts.length) return null;
  return createPortal(
    <div className="ma-portal ma-toasts" role="status" aria-live="polite">
      {toasts.map(toast => (
        <div key={toast.id} className={`ma-toast is-${toast.tone}`}>
          <span>{toast.message}</span>
          {toast.action && <button type="button" className="ma-btn is-small is-accent" onClick={() => { toast.action.onClick(); onDismiss(toast.id); }}>{toast.action.label}</button>}
          <button type="button" className="ma-icon-btn" onClick={() => onDismiss(toast.id)} aria-label="Fechar aviso"><X size={14} /></button>
        </div>
      ))}
    </div>,
    document.body,
  );
}

function Switch({ checked, onChange, label, disabled = false }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="ma-switch" disabled={disabled} onClick={() => onChange(!checked)}>
      <span className="ma-switch-track" aria-hidden="true" />
      {label}
    </button>
  );
}

// ── Automação (popover) ──────────────────────────────────────────────────────
function AutomationControl({ settings, automaticCount, manualOnlyCount, onChange }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState('');
  const rootRef = useRef(null);
  const now = useNow(1000, settings.automaticEnabled);
  const remaining = settings.automaticEnabled && settings.nextCheckAt ? Math.max(0, settings.nextCheckAt - now) : null;
  const isPreset = INTERVAL_PRESETS.includes(settings.intervalMinutes);

  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = event => { if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false); };
    const onKeyDown = event => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => { document.removeEventListener('mousedown', onMouseDown); window.removeEventListener('keydown', onKeyDown, true); };
  }, [open]);

  function commitCustom() {
    const text = custom.trim();
    if (!text) return;
    const minutes = clampIntervalMinutes(text, settings.intervalMinutes);
    setCustom('');
    if (minutes !== settings.intervalMinutes) onChange({ intervalMinutes: minutes });
  }

  return (
    <div className="ma-auto" ref={rootRef}>
      <button
        type="button"
        className={`ma-auto-trigger${settings.automaticEnabled ? ' is-on' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
        title="Configurar a verificação automática"
      >
        <Timer size={15} />
        {settings.automaticEnabled ? 'Automático' : 'Automático desligado'}
        <small>{settings.automaticEnabled ? `${describeInterval(settings.intervalMinutes)}${remaining !== null ? ` · ${formatCountdown(remaining)}` : ''}` : 'pausado'}</small>
      </button>

      {open && (
        <div className="ma-popover" role="dialog" aria-label="Verificação automática">
          <div>
            <h3>Verificação automática</h3>
            <p>Com o monitor ligado, os alertas incluídos são verificados sozinhos no intervalo escolhido, e você é avisado pelo sininho.</p>
          </div>
          <Switch checked={settings.automaticEnabled} onChange={value => onChange({ automaticEnabled: value })} label={settings.automaticEnabled ? 'Monitor ligado' : 'Monitor desligado'} />
          <div>
            <span className="ma-field-label">Verificar a cada</span>
            <div className="ma-presets" role="group" aria-label="Intervalo da verificação">
              {INTERVAL_PRESETS.map(minutes => (
                <button key={minutes} type="button" className="ma-preset" aria-pressed={settings.intervalMinutes === minutes} onClick={() => onChange({ intervalMinutes: minutes })}>{describeInterval(minutes)}</button>
              ))}
            </div>
            <div className="ma-inline-field" style={{ marginTop: 8 }}>
              <input
                className="ma-input is-mono"
                inputMode="numeric"
                aria-label="Outro intervalo, em minutos"
                placeholder={isPreset ? 'outro' : String(settings.intervalMinutes)}
                value={custom}
                onChange={event => setCustom(event.target.value.replace(/[^\d]/g, ''))}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commitCustom(); } }}
                onBlur={commitCustom}
              />
              <span>minutos (1 a 1440){!isPreset ? ` · atual: ${settings.intervalMinutes}` : ''}</span>
            </div>
          </div>
          <p>
            <strong style={{ color: 'var(--ma-text)' }}>{automaticCount}</strong> alerta{automaticCount === 1 ? '' : 's'} na pesquisa automática
            {manualOnlyCount > 0 ? ` · ${manualOnlyCount} só pelo botão Verificar agora` : ''}. A moeda é sempre UEC.
          </p>
        </div>
      )}
    </div>
  );
}

// ── Cartão de alerta ─────────────────────────────────────────────────────────
function AlertCard({ alert, offerCount, selected, now, onSelect, onToggleEnabled, onToggleAutomatic, onEdit, onDuplicate, onDelete }) {
  const status = alertStatus(alert, now);
  const chips = describeAlertCriteria(alert);
  const paused = alert.enabled === false;
  const kind = alert.itemMode === 'manual' ? `Item manual · busca ${manualModeShortLabel(alert.manualMatchMode).toLowerCase()}` : 'Catálogo UEX';

  return (
    <li className={`ma-alert tone-${status.tone}${selected ? ' is-selected' : ''}${paused ? ' is-paused' : ''}`} data-alert-id={alert.id}>
      <button type="button" className="ma-alert-main" aria-pressed={selected} onClick={() => onSelect(alert)} title="Ver só as ofertas deste alerta">
        <span className={`ma-dot tone-${status.tone}`} aria-hidden="true" />
        <strong className="ma-alert-name" title={alert.itemName}>{alert.itemName}</strong>
        <span className={`ma-badge${offerCount ? ' is-accent' : ''}`} title={`${offerCount} oferta(s) encontrada(s)`}>{offerCount}</span>
        <span className="ma-alert-kind">{kind}{paused ? ' · pausado' : ''}</span>
      </button>

      <div className="ma-chips">
        {chips.map(chip => <span key={chip.id} className={`ma-chip${chip.tone ? ` is-${chip.tone}` : ''}`}>{chip.label}</span>)}
      </div>

      <div className="ma-alert-meta">
        {status.state === 'error' ? 'Não verificado por falha' : status.label}
        {` · até ${alert.maxResults} anúncio${alert.maxResults === 1 ? '' : 's'}`}
      </div>

      {status.state === 'error' && (
        <div className="ma-alert-error" role="alert"><AlertTriangle size={13} /><span>{status.detail}</span></div>
      )}

      <div className="ma-alert-actions">
        <Switch checked={!paused} onChange={() => onToggleEnabled(alert)} label="Ativo" />
        <Switch checked={shouldCheckMarketAlertAutomatically(alert)} disabled={paused} onChange={() => onToggleAutomatic(alert)} label="Automático" />
        <span className="ma-icon-group">
          <button type="button" className="ma-icon-btn" onClick={() => onEdit(alert)} title="Editar alerta" aria-label={`Editar o alerta de ${alert.itemName}`}><Pencil size={14} /></button>
          <button type="button" className="ma-icon-btn" onClick={() => onDuplicate(alert)} title="Duplicar alerta" aria-label={`Duplicar o alerta de ${alert.itemName}`}><Copy size={14} /></button>
          <button type="button" className="ma-icon-btn is-danger" onClick={() => onDelete(alert)} title="Excluir alerta" aria-label={`Excluir o alerta de ${alert.itemName}`}><Trash2 size={14} /></button>
        </span>
      </div>
    </li>
  );
}

// ── Página ───────────────────────────────────────────────────────────────────
export default function MarketAlertsPage() {
  const [alerts, setAlerts] = useState(() => loadMarketAlerts());
  const [events, setEvents] = useState(() => loadMarketAlertEvents());
  const [settings, setSettings] = useState(() => loadMarketAlertSettings());
  const now = useNow(30000);
  const [selectedAlertId, setSelectedAlertId] = useState('');
  const [alertQuery, setAlertQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [formState, setFormState] = useState(null); // { mode, alert }
  const [detailsEvent, setDetailsEvent] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [groupSort, setGroupSort] = useState('recent');
  const [highlightKey, setHighlightKey] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [checking, setChecking] = useState(false);
  const [tab, setTab] = useState('offers');
  const [confirmClear, setConfirmClear] = useState(false);
  const { toasts, pushToast, dismissToast } = useToasts();
  const catalogItems = useMemo(() => loadUexItemsDB()?.items || [], []);

  const reloadAll = useCallback(() => {
    setAlerts(loadMarketAlerts());
    setEvents(loadMarketAlertEvents());
    setSettings(loadMarketAlertSettings());
  }, []);

  useEffect(() => {
    const refresh = () => { setAlerts(loadMarketAlerts()); setEvents(loadMarketAlertEvents()); };
    const refreshSettings = () => setSettings(loadMarketAlertSettings());
    window.addEventListener(MARKET_ALERTS_UPDATED_EVENT, refresh);
    window.addEventListener(MARKET_ALERTS_CHECKED_EVENT, refresh);
    window.addEventListener(MARKET_ALERT_SETTINGS_UPDATED_EVENT, refreshSettings);
    return () => {
      window.removeEventListener(MARKET_ALERTS_UPDATED_EVENT, refresh);
      window.removeEventListener(MARKET_ALERTS_CHECKED_EVENT, refresh);
      window.removeEventListener(MARKET_ALERT_SETTINGS_UPDATED_EVENT, refreshSettings);
    };
  }, []);

  // Foco vindo do sininho: abre o grupo da oferta, destaca a linha e consome o foco (é transitório).
  useEffect(() => {
    const focus = loadMarketAlertFocus();
    if (!focus?.eventKey) return undefined;
    const focused = events.find(event => event.key === focus.eventKey);
    if (!focused) return undefined;
    consumeMarketAlertFocus();
    setSelectedAlertId('');
    setTab('offers');
    setExpanded(previous => ({ ...previous, [groupIdOf(focused)]: true }));
    setHighlightKey(focused.key);
    const timer = window.setTimeout(() => setHighlightKey(current => (current === focused.key ? '' : current)), 5000);
    return () => window.clearTimeout(timer);
  }, [events]);

  // ── derivados ──
  const activeAlerts = useMemo(() => alerts.filter(alert => alert.enabled !== false), [alerts]);
  const automaticCount = useMemo(() => activeAlerts.filter(shouldCheckMarketAlertAutomatically).length, [activeAlerts]);
  const manualOnlyCount = activeAlerts.length - automaticCount;
  const statusCounts = useMemo(() => countAlertsByStatus(alerts, now), [alerts, now]);
  const visibleAlerts = useMemo(() => filterAlerts(alerts, { query: alertQuery, status: statusFilter }, now), [alerts, alertQuery, statusFilter, now]);
  const offerCountByAlert = useMemo(() => {
    const counts = {};
    events.forEach(event => { counts[event.alertId] = (counts[event.alertId] || 0) + 1; });
    return counts;
  }, [events]);
  const groups = useMemo(() => groupMarketAlertEvents(events, { alertId: selectedAlertId, sort: groupSort }), [events, selectedAlertId, groupSort]);
  const allGroups = useMemo(() => groupMarketAlertEvents(events), [events]);
  const selectedAlert = alerts.find(alert => alert.id === selectedAlertId) || null;
  const bestOpportunity = useMemo(() => bestOpportunityOf(events), [events]);
  const visibleOfferCount = groups.reduce((total, group) => total + group.events.length, 0);
  const showFilters = alerts.length >= 4;

  const isExpanded = (group, index) => expanded[group.key] ?? (groups.length <= 3 || index === 0);
  const allExpanded = groups.length > 0 && groups.every((group, index) => isExpanded(group, index));

  // ── ações: verificação e automação ──
  async function checkNow() {
    setChecking(true);
    try {
      const result = await checkMarketAlerts({ silent: false });
      reloadAll();
      const found = result?.newEvents?.length || 0;
      pushToast(found > 0 ? `${found} oferta${found === 1 ? ' nova encontrada' : 's novas encontradas'}.` : 'Verificação concluída: nenhuma oferta nova.', found > 0 ? 'success' : 'info');
    } catch (error) {
      reloadAll();
      pushToast(error?.message || 'Não foi possível verificar os alertas.', 'error');
    }
    setChecking(false);
  }

  function applySettings({ intervalMinutes = settings.intervalMinutes, automaticEnabled = settings.automaticEnabled }) {
    const next = saveMarketAlertSettings({
      intervalMinutes,
      automaticEnabled,
      lastCheckAt: settings.lastCheckAt,
      nextCheckAt: automaticEnabled ? Date.now() + intervalMinutes * 60 * 1000 : null,
    });
    setSettings(next);
  }

  // ── ações: alertas ──
  function persistAlerts(next) {
    setAlerts(Array.isArray(next) ? next : loadMarketAlerts());
  }

  function selectAlert(alert) {
    setSelectedAlertId(current => (current === alert.id ? '' : alert.id));
    setTab('offers');
  }

  function toggleEnabled(alert) {
    persistAlerts(upsertMarketAlert({ ...alert, enabled: alert.enabled === false }));
  }

  function toggleAutomatic(alert) {
    persistAlerts(upsertMarketAlert({ ...alert, automaticEnabled: !shouldCheckMarketAlertAutomatically(alert) }));
  }

  function saveFromForm(payload) {
    const creating = formState?.mode !== 'edit';
    persistAlerts(upsertMarketAlert(payload));
    setFormState(null);
    pushToast(
      creating ? `Alerta "${payload.itemName}" criado.` : `Alerta "${payload.itemName}" atualizado.`,
      'success',
      creating ? { label: 'Verificar agora', onClick: checkNow } : null,
    );
  }

  function deleteAlert(alert) {
    const previous = loadMarketAlerts();
    removeMarketAlert(alert.id);
    persistAlerts(loadMarketAlerts());
    if (selectedAlertId === alert.id) setSelectedAlertId('');
    pushToast(`Alerta "${alert.itemName}" excluído.`, 'info', {
      label: 'Desfazer',
      onClick: () => { saveMarketAlerts(previous); persistAlerts(loadMarketAlerts()); },
    });
  }

  // ── ações: ofertas ──
  function toggleGroup(key) {
    setExpanded(previous => {
      const index = groups.findIndex(group => group.key === key);
      const current = previous[key] ?? (groups.length <= 3 || index === 0);
      return { ...previous, [key]: !current };
    });
  }

  function toggleAllGroups() {
    const next = {};
    groups.forEach(group => { next[group.key] = !allExpanded; });
    setExpanded(previous => ({ ...previous, ...next }));
  }

  async function copyOfferLink(event) {
    const ok = await copyText(event.listingUrl || MARKET_FALLBACK_URL);
    if (ok) {
      setCopiedKey(event.key);
      window.setTimeout(() => setCopiedKey(current => (current === event.key ? '' : current)), 1800);
      pushToast('Link do anúncio copiado.', 'success');
    } else {
      pushToast('Não foi possível copiar o link.', 'error');
    }
  }

  function dismissOffer(event) {
    dismissMarketAlertEvent(event.key);
    setEvents(loadMarketAlertEvents());
    setDetailsEvent(current => (current?.key === event.key ? null : current));
  }

  function dismissGroup(group) {
    setEvents(removeMarketAlertEventsByGroup(group.key));
  }

  function clearVisibleOffers() {
    groups.forEach(group => removeMarketAlertEventsByGroup(group.key));
    setEvents(loadMarketAlertEvents());
    setConfirmClear(false);
    pushToast('Ofertas dispensadas.', 'info');
  }

  const openCreate = () => setFormState({ mode: 'create', alert: null });
  const noAlerts = alerts.length === 0;

  return (
    <div className="ma-page">
      <div className="ma-shell">
        {/* ── Barra de comando ── */}
        <header className="ma-bar">
          <div className="ma-bar-title">
            <span className="ma-eyebrow">UEX Corp · Mercado</span>
            <h1 className="ma-title">Alertas de Compra</h1>
            <div className="ma-stats" aria-label="Resumo">
              <span className="ma-stat"><strong>{activeAlerts.length}</strong> alerta{activeAlerts.length === 1 ? '' : 's'} ativo{activeAlerts.length === 1 ? '' : 's'}{alerts.length !== activeAlerts.length ? ` de ${alerts.length}` : ''}</span>
              <span className="ma-stat"><strong>{events.length}</strong> oferta{events.length === 1 ? '' : 's'} em {allGroups.length} {allGroups.length === 1 ? 'item' : 'itens'}</span>
              {bestOpportunity && (
                <span className="ma-stat is-good" title={`Maior desconto sobre o preço de referência: ${bestOpportunity.event.itemName || bestOpportunity.event.groupName}`}>
                  <TrendingDown size={12} /> até <strong>{formatNumberPt(bestOpportunity.score, 1)}%</strong> abaixo da ref.
                </span>
              )}
              {statusCounts.error > 0 && (
                <button type="button" className="ma-stat is-warn" style={{ cursor: 'pointer' }} onClick={() => { setStatusFilter('error'); setTab('alerts'); }} title="Ver os alertas com falha">
                  <AlertTriangle size={12} /> <strong>{statusCounts.error}</strong> com falha
                </button>
              )}
            </div>
          </div>

          <div className="ma-bar-actions">
            <button type="button" className="ma-btn is-accent" onClick={openCreate}><Plus size={15} /> Novo alerta</button>
            <div className="ma-auto-wrap ma-grow">
              <AutomationControl settings={settings} automaticCount={automaticCount} manualOnlyCount={manualOnlyCount} onChange={applySettings} />
            </div>
            <button
              type="button"
              className="ma-btn is-primary"
              onClick={checkNow}
              disabled={checking || activeAlerts.length === 0}
              title={activeAlerts.length === 0 ? 'Crie ou ative um alerta para verificar' : 'Verificar todos os alertas ativos agora'}
            >
              {checking ? <Loader2 size={15} className="ma-spin" /> : <RefreshCw size={15} />} {checking ? 'Verificando…' : 'Verificar agora'}
            </button>
          </div>
        </header>

        {/* ── Abas (telas estreitas) ── */}
        <div className="ma-tabs">
          <div className="ma-segmented" role="tablist" aria-label="Seção">
            <button type="button" role="tab" aria-selected={tab === 'offers'} onClick={() => setTab('offers')}>Ofertas <span className="ma-badge">{events.length}</span></button>
            <button type="button" role="tab" aria-selected={tab === 'alerts'} onClick={() => setTab('alerts')}>Alertas <span className="ma-badge">{alerts.length}</span></button>
          </div>
        </div>

        <div className="ma-workspace" data-tab={tab}>
          {/* ── Meus alertas ── */}
          <section className="ma-pane ma-pane-alerts" aria-label="Meus alertas">
            <div className="ma-pane-head">
              <h2 className="ma-pane-title"><BellRing size={15} /> Meus alertas <span className="ma-badge">{alerts.length}</span></h2>
            </div>
            {showFilters && (
              <div className="ma-pane-tools ma-filter-row">
                <div className="ma-search">
                  <Search size={14} />
                  <input className="ma-input" type="search" value={alertQuery} onChange={event => setAlertQuery(event.target.value)} placeholder="Buscar alerta pelo item" aria-label="Buscar alerta pelo item" />
                </div>
                <div className="ma-filter-chips" role="group" aria-label="Filtrar alertas">
                  {[['all', 'Todos'], ['active', 'Ativos'], ['paused', 'Pausados'], ['error', 'Com falha']].map(([value, label]) => (
                    (value === 'all' || statusCounts[value] > 0 || statusFilter === value) && (
                      <button key={value} type="button" className={`ma-filter-chip${value === 'error' ? ' is-error' : ''}`} aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>
                        {label} <span className="ma-badge">{statusCounts[value]}</span>
                      </button>
                    )
                  ))}
                </div>
              </div>
            )}
            <div className="ma-pane-body">
              {noAlerts ? (
                <div className="ma-empty">
                  <BellRing size={30} />
                  <h3>Nenhum alerta ainda</h3>
                  <p>Crie um alerta para ser avisado quando um item aparecer no mercado da UEX com o preço e a qualidade que você quer.</p>
                  <button type="button" className="ma-btn is-primary" onClick={openCreate}><Plus size={15} /> Criar o primeiro alerta</button>
                </div>
              ) : visibleAlerts.length === 0 ? (
                <div className="ma-empty">
                  <Search size={26} />
                  <h3>Nenhum alerta corresponde ao filtro</h3>
                  <button type="button" className="ma-btn is-small" onClick={() => { setAlertQuery(''); setStatusFilter('all'); }}>Limpar filtros</button>
                </div>
              ) : (
                <ul className="ma-alert-list">
                  {visibleAlerts.map(alert => (
                    <AlertCard
                      key={alert.id}
                      alert={alert}
                      offerCount={offerCountByAlert[alert.id] || 0}
                      selected={selectedAlertId === alert.id}
                      now={now}
                      onSelect={selectAlert}
                      onToggleEnabled={toggleEnabled}
                      onToggleAutomatic={toggleAutomatic}
                      onEdit={target => setFormState({ mode: 'edit', alert: target })}
                      onDuplicate={target => setFormState({ mode: 'create', alert: marketAlertDefaults({ ...target }) })}
                      onDelete={deleteAlert}
                    />
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* ── Ofertas encontradas ── */}
          <section className="ma-pane ma-pane-offers" aria-label="Ofertas encontradas">
            <div className="ma-pane-head">
              <h2 className="ma-pane-title"><Inbox size={15} /> Ofertas encontradas <span className="ma-badge is-accent">{visibleOfferCount}</span></h2>
              {selectedAlert && (
                <span className="ma-filter-pill">
                  Só: {selectedAlert.itemName}
                  <button type="button" onClick={() => setSelectedAlertId('')} aria-label="Mostrar as ofertas de todos os alertas" title="Mostrar todas"><X size={12} /></button>
                </span>
              )}
              {groups.length > 0 && (
                <span className="ma-grow" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <select className="ma-select" style={{ width: 'auto', minHeight: 30, padding: '4px 8px', fontSize: 12 }} value={groupSort} onChange={event => setGroupSort(event.target.value)} aria-label="Ordenar os itens">
                    <option value="recent">Mais recentes primeiro</option>
                    <option value="price">Menor preço primeiro</option>
                  </select>
                  <button type="button" className="ma-btn is-small" onClick={toggleAllGroups} title={allExpanded ? 'Recolher todos os itens' : 'Expandir todos os itens'}>
                    {allExpanded ? <ChevronsDownUp size={13} /> : <ChevronsUpDown size={13} />} {allExpanded ? 'Recolher' : 'Expandir'}
                  </button>
                  {confirmClear ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                      Dispensar {visibleOfferCount}?
                      <button type="button" className="ma-btn is-small is-danger" onClick={clearVisibleOffers}>Sim</button>
                      <button type="button" className="ma-btn is-small" onClick={() => setConfirmClear(false)}>Não</button>
                    </span>
                  ) : (
                    <button type="button" className="ma-btn is-small is-ghost" onClick={() => setConfirmClear(true)}><Trash2 size={13} /> Limpar</button>
                  )}
                </span>
              )}
            </div>
            <div className="ma-pane-body">
              {groups.length === 0 ? (
                noAlerts ? (
                  <div className="ma-empty">
                    <Inbox size={30} />
                    <h3>As ofertas aparecem aqui</h3>
                    <p>Crie um alerta e verifique o mercado. Cada item mostra as melhores ofertas, com preço, qualidade, vendedor e local.</p>
                  </div>
                ) : (
                  <div className="ma-empty">
                    <Inbox size={30} />
                    <h3>{selectedAlert ? 'Este alerta ainda não encontrou ofertas' : 'Nenhuma oferta encontrada ainda'}</h3>
                    <p>{selectedAlert ? 'Verifique o mercado agora ou ajuste os critérios (preço, qualidade ou filtros) do alerta.' : 'Quando um anúncio bater com algum alerta ativo, ele aparece aqui. Você pode verificar o mercado agora.'}</p>
                    <button type="button" className="ma-btn is-primary" onClick={checkNow} disabled={checking || activeAlerts.length === 0}><RefreshCw size={14} /> Verificar agora</button>
                  </div>
                )
              ) : (
                <div className="ma-groups">
                  {groups.map((group, index) => (
                    <OfferGroup
                      key={group.key}
                      group={group}
                      expanded={isExpanded(group, index)}
                      highlightKey={highlightKey}
                      copiedKey={copiedKey}
                      now={now}
                      onToggle={toggleGroup}
                      onCopy={copyOfferLink}
                      onDetails={setDetailsEvent}
                      onDismiss={dismissOffer}
                      onDismissGroup={dismissGroup}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {formState && (
        <MarketAlertForm
          mode={formState.mode}
          initialAlert={formState.alert}
          catalogItems={catalogItems}
          onSave={saveFromForm}
          onClose={() => setFormState(null)}
        />
      )}
      {detailsEvent && <OfferDetailsModal event={detailsEvent} now={now} onClose={() => setDetailsEvent(null)} onCopy={copyOfferLink} onDismiss={dismissOffer} />}
      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
