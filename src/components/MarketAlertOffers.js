import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronRight, Clock, Copy, Eye, ExternalLink, MapPin, Package, Store, TrendingDown, X, Zap, Check,
} from 'lucide-react';
import { listingDateAddedMs } from '../data/uexMarketAlerts';
import {
  formatNumberPt, formatRelativeTime, matchModeDescription, qualityTone, sourceLabel,
} from '../data/marketAlertsView';

export const MARKET_FALLBACK_URL = 'https://uexcorp.space/marketplace/';

function priceText(event) {
  return `${formatNumberPt(event.price)} ${event.currency || 'UEC'}`;
}

function hasQuality(event) {
  return event.quality !== null && event.quality !== undefined && event.quality !== '' && Number.isFinite(Number(event.quality));
}

function listingPublishedLabel(event, now) {
  const added = listingDateAddedMs(event.listing || {});
  return added ? formatRelativeTime(added, now) : '';
}

// Campos mostrados no modal de detalhes (mesma informação da tela antiga, em ordem de importância).
export function offerDetails(event, now = Date.now()) {
  const listing = event?.listing || {};
  const published = listingPublishedLabel(event, now);
  return [
    ['Preço', priceText(event)],
    ['Vendedor', event.seller || listing.user_username || listing.user_name || 'Não informado'],
    ['Local', event.location || listing.location || listing.terminal_name || listing.station_name || 'Não informado'],
    ['Qualidade', hasQuality(event) ? `Q${event.quality}` : 'Não informada'],
    ['Estoque', event.stock !== null && event.stock !== undefined ? `${event.stock} unidade(s)` : 'Não informado'],
    ['Origem', event.source ? sourceLabel(event.source) : (listing.source ? sourceLabel(listing.source) : 'Não informada')],
    ['Atividade do vendedor', event.sellerActivityDays !== null && event.sellerActivityDays !== undefined ? `${formatNumberPt(event.sellerActivityDays, 1)} dia(s)` : 'Não informada'],
    ['Oportunidade', event.opportunityScore !== null && event.opportunityScore !== undefined ? `${formatNumberPt(event.opportunityScore, 1)}% abaixo da referência` : 'Sem referência'],
    ['Publicado', published || 'Não informado'],
    ['Encontrado', event.dateAdded ? formatRelativeTime(event.dateAdded, now) : 'Não informado'],
    ['Correspondência', event.matchReason || (event.matchMode === 'broad' ? 'Busca ampla' : event.matchMode === 'title' ? 'Nome/título do anúncio' : 'Catálogo UEX por ID')],
    ['Anúncio', event.listingId || listing.id || listing.id_listing || 'ID não informado'],
  ];
}

// ── Linha de oferta ──────────────────────────────────────────────────────────
function OfferRow({ event, isBest, highlighted, copied, now, onCopy, onDetails, onDismiss }) {
  const ref = useRef(null);
  const published = listingPublishedLabel(event, now);
  const score = Number(event.opportunityScore);

  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [highlighted]);

  return (
    <li ref={ref} className={`ma-offer${isBest ? ' is-best' : ''}${highlighted ? ' is-highlighted' : ''}`} data-offer-key={event.key}>
      <div className="ma-offer-price">
        <strong>{priceText(event)}</strong>
        <div className="ma-offer-tags">
          {isBest && <span className="ma-best-tag">Menor preço</span>}
          {Number.isFinite(score) && score > 0 && <span className="ma-delta" title="Abaixo do preço de referência do alerta"><TrendingDown size={11} style={{ verticalAlign: '-1px' }} /> {formatNumberPt(score, 1)}% abaixo da ref.</span>}
        </div>
      </div>

      <div className="ma-offer-meta">
        {hasQuality(event) && <span className={`ma-quality is-${qualityTone(event.quality)}`} title="Qualidade do anúncio">Q{event.quality}</span>}
        <span className="ma-seller" title="Vendedor"><Store size={12} />{event.seller || 'Vendedor não informado'}</span>
        {event.location && <span title="Local de retirada"><MapPin size={12} />{event.location}</span>}
        {event.stock !== null && event.stock !== undefined && <span title="Unidades em estoque"><Package size={12} />×{event.stock}</span>}
        {event.source && <span className="ma-faint" title="Origem do item">{sourceLabel(event.source)}</span>}
        {event.sellerActivityDays !== null && event.sellerActivityDays !== undefined && (
          <span className="ma-faint" title="Última atividade do vendedor"><Zap size={11} />ativo há {Number(event.sellerActivityDays) < 1 ? '< 1' : Math.round(Number(event.sellerActivityDays))} d</span>
        )}
        {published && <span className="ma-faint" title="Quando o anúncio foi publicado na UEX"><Clock size={11} />publicado {published}</span>}
        {event.matchReason === 'Descrição do anúncio' && <span className="ma-chip" title={matchModeDescription('broad')}>achado pela descrição</span>}
      </div>

      <div className="ma-offer-actions">
        <a className="ma-link-btn" href={event.listingUrl || MARKET_FALLBACK_URL} target="_blank" rel="noreferrer" title="Abrir o anúncio na UEX">
          <ExternalLink size={13} /> Abrir
        </a>
        <button type="button" className="ma-icon-btn" onClick={() => onCopy(event)} title="Copiar link do anúncio" aria-label={`Copiar link do anúncio de ${event.seller || 'vendedor'}`}>
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </button>
        <button type="button" className="ma-icon-btn" onClick={() => onDetails(event)} title="Ver todos os detalhes" aria-label={`Ver detalhes da oferta de ${event.seller || 'vendedor'}`}>
          <Eye size={14} />
        </button>
        <button type="button" className="ma-icon-btn is-danger" onClick={() => onDismiss(event)} title="Dispensar esta oferta (não avisa de novo)" aria-label={`Dispensar a oferta de ${event.seller || 'vendedor'}`}>
          <X size={14} />
        </button>
      </div>
    </li>
  );
}

// ── Grupo (um item, várias ofertas) ──────────────────────────────────────────
export function OfferGroup({ group, expanded, highlightKey, copiedKey, now, onToggle, onCopy, onDetails, onDismiss, onDismissGroup }) {
  const panelId = `ma-group-${String(group.key).replace(/[^a-z0-9_-]/gi, '')}`;
  const best = group.cheapest;
  const count = group.events.length;

  return (
    <section className="ma-group" data-group-key={group.key}>
      <div className="ma-group-head">
        <button type="button" className="ma-group-toggle" aria-expanded={expanded} aria-controls={panelId} onClick={() => onToggle(group.key)}>
          <ChevronRight className="ma-chevron" size={16} />
          <span className="ma-group-name" title={group.name}>{group.name}</span>
          <span className="ma-group-best">
            <small>Menor preço</small>
            <strong>{best ? priceText(best) : '—'}</strong>
          </span>
          <span className="ma-group-sub">
            {count} oferta{count === 1 ? '' : 's'}
            {group.latestFoundAt ? ` · encontrada ${formatRelativeTime(group.latestFoundAt, now)}` : ''}
            {group.bestOpportunity ? ` · até ${formatNumberPt(group.bestOpportunity, 1)}% abaixo da ref.` : ''}
          </span>
        </button>
        <button type="button" className="ma-icon-btn is-danger" onClick={() => onDismissGroup(group)} title="Dispensar todas as ofertas deste item" aria-label={`Dispensar todas as ofertas de ${group.name}`}>
          <X size={15} />
        </button>
      </div>
      {expanded && (
        <ul className="ma-offers" id={panelId}>
          {group.events.map((event, index) => (
            <OfferRow
              key={event.key}
              event={event}
              isBest={count > 1 && index === 0}
              highlighted={highlightKey === event.key}
              copied={copiedKey === event.key}
              now={now}
              onCopy={onCopy}
              onDetails={onDetails}
              onDismiss={onDismiss}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

// ── Modal com todos os dados de uma oferta ───────────────────────────────────
export function OfferDetailsModal({ event, now, onClose, onCopy, onDismiss }) {
  const closeRef = useRef(null);

  useEffect(() => {
    closeRef.current?.focus();
    const handleKeyDown = keyEvent => {
      if (keyEvent.key !== 'Escape') return;
      keyEvent.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  if (!event) return null;
  const title = event.itemName || event.groupName || 'Oferta';

  return createPortal(
    <div className="ma-portal ma-modal-backdrop" onMouseDown={keyEvent => { if (keyEvent.target === keyEvent.currentTarget) onClose(); }}>
      <div className="ma-modal" role="dialog" aria-modal="true" aria-labelledby="ma-modal-title">
        <div className="ma-modal-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="ma-modal-title">{title}</h2>
            <p>{priceText(event)} · {event.seller || 'Vendedor não informado'}</p>
          </div>
          <button ref={closeRef} type="button" className="ma-icon-btn" onClick={onClose} aria-label="Fechar detalhes" title="Fechar (Esc)"><X size={16} /></button>
        </div>
        <div className="ma-modal-body">
          <div className="ma-detail-grid">
            {offerDetails(event, now).map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
          </div>
          <details className="ma-raw">
            <summary>Ver todos os dados recebidos da UEX</summary>
            <pre>{JSON.stringify(event.listing || event, null, 2)}</pre>
          </details>
        </div>
        <div className="ma-modal-foot">
          <a className="ma-link-btn" href={event.listingUrl || MARKET_FALLBACK_URL} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Abrir anúncio na UEX</a>
          <button type="button" className="ma-btn is-small" onClick={() => onCopy(event)}><Copy size={13} /> Copiar link</button>
          <button type="button" className="ma-btn is-small is-danger" onClick={() => onDismiss(event)} style={{ marginLeft: 'auto' }}><X size={13} /> Dispensar oferta</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
