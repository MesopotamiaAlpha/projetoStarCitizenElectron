import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { getMissionAdminOptions, loadMissionAdmin, MISSION_ADMIN_UPDATED_EVENT } from '../data/missionAdmin';
import { ENABLE_MISSION_MONITOR_DEBUG } from '../config/debugFlags';
import {
  appendMissionAutoMonitorEvent,
  upsertAutomaticMissionRecord,
  clearMissionAutoMonitorEvents,
  getMissionAutoMonitorStats,
  loadMissionAutoMonitor,
  MISSION_AUTO_MONITOR_UPDATED_EVENT,
  saveMissionAutoMonitor,
  setMissionAutoMonitorStatus,
  rememberDeletedAutomaticMission,
  rememberMissionRewardPreferences,
} from '../data/missionAutoMonitor';
import { markMissionScripFailed, isMissionScripFailureStatus, getMissionScripStatus, missionScripStatusLabel, normalizeScripType, scripTypeToName } from '../data/unknownVault';
import { dispatchMissionRewardsToDefaultInventory, SECURE_DRIVE_ITEM_NAME, getMissionRewardStatus } from '../data/missionRewardDispatch';
import { groupRecurringMissions, missionBelongsToGroup } from '../data/missionGrouping';
import { getMissionTimerElapsed, missionTimerStartMs, startMissionTimer, stopMissionTimer } from '../data/missionTimer';
import { preserveMissionCreatedAt } from '../data/missionPersistence';
import {
  Plus, Trash2, Check, CheckCircle2, Clock, AlertTriangle,
  Search, MapPin, Users, Package, Crosshair, Edit3, X, Save,
  Play, Square, TrendingUp, TrendingDown, DollarSign,
  BarChart3, Calendar, Bug, ChevronDown, ChevronUp,
  Lightbulb, Minus, RefreshCw, Star, ArrowLeft, ArrowRight,
  Gift, Divide, Radio, FolderOpen, FileSearch, Tag
} from 'lucide-react';

// ── Estoque ───────────────────────────────────────────────────────────────────
const MISSIONS_KEY   = 'sc_missions_v2';
const OBJECTIVES_KEY = 'sc_obj_library_v1';
const LOSSES_KEY     = 'sc_daily_losses_v1';

function load(key, def) { try { return JSON.parse(localStorage.getItem(key)) ?? def; } catch { return def; } }
function save(key, v)   { localStorage.setItem(key, JSON.stringify(v)); }

// ── Constants ─────────────────────────────────────────────────────────────────
const DIFFICULTIES  = ['Easy','Médio','Hard','Very Hard','Elite'];
const STATUSES      = ['Active','Completed','Failed','Abandoned','Pending','Bugged','Saiu da carteira'];
const MONTHS_PT     = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

const STATUS_COLORS = { Active:'#38bdf8', Completed:'#34d399', Failed:'#fb7185', Abandoned:'#a78bfa', Pending:'#fbbf24', Bugged:'#ef4444', 'Saiu da carteira':'#f97316' };
const STATUS_SURFACES = {
  Active: { background:'rgba(56,189,248,0.045)', border:'rgba(56,189,248,0.22)' },
  Completed: { background:'rgba(52,211,153,0.04)', border:'rgba(52,211,153,0.24)' },
  Failed: { background:'rgba(251,113,133,0.035)', border:'rgba(251,113,133,0.24)' },
  Abandoned: { background:'rgba(167,139,250,0.045)', border:'rgba(167,139,250,0.25)' },
  Pending: { background:'rgba(251,191,36,0.045)', border:'rgba(251,191,36,0.25)' },
  Bugged: { background:'rgba(239,68,68,0.045)', border:'rgba(239,68,68,0.3)' },
  'Saiu da carteira': { background:'rgba(249,115,22,0.045)', border:'rgba(249,115,22,0.28)' },
};
const DIFF_COLORS   = { Easy:'var(--accent-green)',Médio:'var(--accent-primary)',Hard:'var(--accent-gold)','Very Hard':'#fb923c',Elite:'var(--accent-red)' };
const TYPE_ICONS    = { 'Bounty Hunt':Crosshair,'FPS Combat':Crosshair,'Delivery':Package,'Carga Run':Package,'Mining':Star,'Salvage':Star,'Escort':Users,'Investigation':Search,'PVP':Crosshair,'Base Assault':AlertTriangle,'Drug Run':Package,'Mercenary':Users,'Blockade Run':Crosshair };

// ── Helpers ───────────────────────────────────────────────────────────────────
function todayStr() {
  // Usa o fuso horário LOCAL do computador do usuário — sem forçar fuso fixo
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm   = String(d.getMonth() + 1).padStart(2, '0');
  const dd   = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// Gera ISO string no fuso LOCAL (não UTC) para evitar virada de dia
function localISOString(date) {
  const d = date || new Date();
  const yyyy = d.getFullYear();
  const mm   = String(d.getMonth() + 1).padStart(2, '0');
  const dd   = String(d.getDate()).padStart(2, '0');
  const hh   = String(d.getHours()).padStart(2, '0');
  const min  = String(d.getMinutes()).padStart(2, '0');
  const ss   = String(d.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}`;
}

// Extrai data local (YYYY-MM-DD) de qualquer string ISO
function localDateStr(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  const yyyy = d.getFullYear();
  const mm   = String(d.getMonth() + 1).padStart(2, '0');
  const dd   = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}
function ptData(iso)  {
  const [y,m,d] = iso.split('-');
  const wday = new Date(iso+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'long'});
  return `${wday.charAt(0).toUpperCase()+wday.slice(1)}, ${d}/${m}/${y}`;
}
function ptShortData(iso) { const [y,m,d]=iso.split('-'); return `${d}/${m}/${y}`; }
function ptMonthYear(iso) { const [y,m]=iso.split('-'); return `${MONTHS_PT[Number(m)-1]} ${y}`; }
function fmtHora(iso) { return iso ? new Date(iso).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}) : '—'; }
function fmtDuration(ms) {
  if (!ms||ms<=0) return '—';
  const s=Math.floor(ms/1000),m=Math.floor(s/60),h=Math.floor(m/60);
  return h>0?`${h}h ${m%60}m`:m>0?`${m}m ${s%60}s`:`${s}s`;
}
function ptMoney(v) {
  if (!v && v!==0) return '0';
  return Number(v).toLocaleString('pt-BR',{minimumFractionDigits:0,maximumFractionDigits:3});
}
function ptWholeMoney(v) {
  return Math.round(Number(v) || 0).toLocaleString('pt-BR');
}
function normalizeMissionAnalysisTitle(title) {
  return String(title || 'Missão sem título')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\[(?:bp\??|auto|manual)\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}
function displayMissionAnalysisTitle(title) {
  const cleaned = String(title || 'Missão sem título')
    .replace(/\[(?:bp\??|auto|manual)\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'Missão sem título';
}
function isWalletOut(mission) { return mission?.status === 'Saiu da carteira'; }
function walletOutAmount(mission) { return isWalletOut(mission) ? Math.abs(Number(mission.reward) || 0) : 0; }
function missionAccessCost(mission) {
  const explicit = Math.abs(Number(mission?.access_cost) || 0);
  if (explicit > 0) return explicit;
  return Number(mission?.reward) < 0 ? Math.abs(Number(mission?.reward) || 0) : 0;
}
function missionCashOutAmount(mission) { return walletOutAmount(mission) + missionAccessCost(mission); }
function hasPendingAutoReward(mission) {
  const reward = Number(mission?.reward);
  return Boolean(mission?.auto)
    && mission?.auto_reward_status !== 'filled'
    && (!Number.isFinite(reward) || reward === 0);
}
function earnedAmount(mission) { return mission?.status === 'Completed' ? Math.max(0, Number(mission.reward) || 0) : 0; }
function financialDateStr(mission) { return isWalletOut(mission) ? localDateStr(mission.wallet_out_at || mission.created_at) : localDateStr(mission.created_at); }
function missionBelongsToDate(mission, date) {
  return financialDateStr(mission) === date;
}
function parseMoney(str) {
  if (!str) return 0;
  const raw = String(str).replace(/\./g,'').replace(',','.');
  const n = parseFloat(raw);
  return isNaN(n) ? 0 : n;
}

function roundLootValue(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function equalLootPercentages(memberCount) {
  if (!memberCount) return {};
  const base = Math.floor((100 / memberCount) * 100) / 100;
  return Array.from({ length: memberCount }).reduce((result, _, index) => {
    result[index] = index === memberCount - 1
      ? roundLootValue(100 - base * (memberCount - 1))
      : roundLootValue(base);
    return result;
  }, {});
}

function normalizeLootMode(loot) {
  const savedMode = loot?.divisionMode || loot?.distribution_mode;
  if (loot?.distribution_version === 2) {
    if (savedMode === 'equal' || savedMode === 'split') return 'equal';
    if (savedMode === 'percentage') return 'percentage';
    if (savedMode === 'manual' || savedMode === 'free' || savedMode === 'manual-free') return 'manual';
  }
  if (savedMode === 'equal' || savedMode === 'split') return 'equal';
  if (savedMode === 'percentage') return 'percentage';
  if (savedMode === 'free' || savedMode === 'manual-free') return 'manual';
  if (savedMode === 'manual') {
    const hasPercentageData = (loot?.members || []).some(member => member.loot_share_pct !== null && member.loot_share_pct !== undefined)
      || (loot?.items || []).some(item => item.percentages && Object.keys(item.percentages).length > 0);
    return hasPercentageData ? 'percentage' : 'manual';
  }
  const hasLegacyManualAssignments = (loot?.items || []).some(item => item.assignMode === 'manual' && item.assignments && Object.keys(item.assignments).length > 0);
  return hasLegacyManualAssignments ? 'manual' : 'equal';
}

function getLootPercentages(item, members) {
  if (!members.length) return {};
  if (item?.assignMode === 'equal' || item?.assignMode === 'split') {
    const equal = equalLootPercentages(members.length);
    return members.reduce((result, member, index) => {
      result[member.id] = equal[index] || 0;
      return result;
    }, {});
  }

  if (item?.assignMode === 'manual' || item?.assignMode === 'free') {
    const quantity = Number(item.qty) || 0;
    return members.reduce((result, member) => {
      const amount = Math.max(0, Math.min(quantity, Number(item.assignments?.[member.id]) || 0));
      result[member.id] = quantity > 0 ? roundLootValue(amount / quantity * 100) : 0;
      return result;
    }, {});
  }

  const hasMemberPercentages = members.some(member => member.loot_share_pct !== null && member.loot_share_pct !== undefined);
  if (hasMemberPercentages) {
    return members.reduce((result, member) => {
      result[member.id] = Math.max(0, Math.min(100, Number(member.loot_share_pct) || 0));
      return result;
    }, {});
  }

  const stored = item.percentages && typeof item.percentages === 'object' ? item.percentages : null;
  if (stored) {
    return members.reduce((result, member) => {
      result[member.id] = Math.max(0, Math.min(100, Number(stored[member.id]) || 0));
      return result;
    }, {});
  }

  // Compatibilidade: versões anteriores salvavam valores absolutos em assignments.
  const legacyAssignments = item.assignments && typeof item.assignments === 'object' ? item.assignments : {};
  const legacyTotal = Object.values(legacyAssignments).reduce((sum, value) => sum + (Number(value) || 0), 0);
  if (legacyTotal > 0 && Number(item.qty) > 0) {
    return members.reduce((result, member) => {
      result[member.id] = roundLootValue((Number(legacyAssignments[member.id]) || 0) / Number(item.qty) * 100);
      return result;
    }, {});
  }

  return members.reduce((result, member) => { result[member.id] = 0; return result; }, {});
}

function calculateItemShares(item, members) {
  if (!members.length) return [];
  const quantity = Number(item.qty) || 0;
  if (item?.assignMode === 'manual' || item?.assignMode === 'free') {
    return members.map(member => {
      const amount = item.type === 'unit'
        ? Math.max(0, Math.min(quantity, Math.floor(Number(item.assignments?.[member.id]) || 0)))
        : Math.max(0, Math.min(quantity, roundLootValue(Number(item.assignments?.[member.id]) || 0)));
      return { memberId: member.id, percentage: quantity > 0 ? roundLootValue(amount / quantity * 100) : 0, quantity: amount };
    });
  }
  const percentages = getLootPercentages(item, members);
  const totalPct = members.reduce((sum, member) => sum + (Number(percentages[member.id]) || 0), 0);
  let assignedBeforeLast = 0;

  return members.map((member, index) => {
    const percentage = Number(percentages[member.id]) || 0;
    const raw = quantity * percentage / 100;
    const isLastAndValid = index === members.length - 1 && Math.abs(totalPct - 100) <= 0.01;
    const share = isLastAndValid
      ? (item.type === 'unit' ? Math.max(0, Math.round(quantity - assignedBeforeLast)) : roundLootValue(quantity - assignedBeforeLast))
      : (item.type === 'unit' ? Math.max(0, Math.floor(raw)) : roundLootValue(raw));
    assignedBeforeLast += share;
    return { memberId: member.id, percentage, quantity: Math.max(0, share) };
  });
}

function calculateLootDistribution(items, members) {
  const totals = members.map(member => ({ id: member.id, name: member.name, totalAuec: 0, items: [] }));
  for (const item of items || []) {
    const shares = calculateItemShares(item, members);
    shares.forEach(share => {
      const target = totals.find(member => String(member.id) === String(share.memberId));
      if (!target || share.quantity <= 0) return;
      if (item.type === 'auec') target.totalAuec = roundLootValue(target.totalAuec + share.quantity);
      target.items.push({ itemId: item.id, name: item.name, type: item.type, quantity: share.quantity, percentage: share.percentage });
    });
  }
  return totals;
}

// ── Objective Library ─────────────────────────────────────────────────────────
function useObjLibrary() {
  const [lib, setLib] = useState(()=>load(OBJECTIVES_KEY,[]));
  const addToLib = useCallback((texts)=>{
    setLib(prev=>{
      const set=new Set(prev.map(o=>o.text.toLowerCase()));
      const newItens=texts.map(t=>t.trim()).filter(t=>t&&!set.has(t.toLowerCase()))
        .map(t=>({text:t,usedCount:1,lastUsed:new Date().toISOString()}));
      const updated=[...prev,...newItens]
        .map(o=>texts.map(t=>t.toLowerCase()).includes(o.text.toLowerCase())?{...o,usedCount:(o.usedCount||0)+1,lastUsed:new Date().toISOString()}:o)
        .sort((a,b)=>(b.usedCount||0)-(a.usedCount||0));
      save(OBJECTIVES_KEY,updated);
      return updated;
    });
  },[]);
  return {lib,addToLib};
}

// ── Loot Distribution Modal ───────────────────────────────────────────────────
function LootDistributionModal({ mission, initialLoot, onSave, onSkip }) {
  // Tripulantes nomeados
  const [members, setMembers] = useState(() => {
    if (!initialLoot?.members) return [];
    const legacyItem = (initialLoot.items || []).find(item => item.assignMode === 'manual' && Number(item.qty) > 0);
    return initialLoot.members.map(member => {
      const storedPct = member.loot_share_pct !== undefined && member.loot_share_pct !== null
        ? Number(member.loot_share_pct)
        : legacyItem?.percentages?.[member.id] !== undefined
        ? Number(legacyItem.percentages[member.id])
        : legacyItem?.assignments?.[member.id] !== undefined
        ? (Number(legacyItem.assignments[member.id]) / Number(legacyItem.qty) * 100)
        : null;
      return {...member, loot_share_pct: storedPct === null ? null : roundLootValue(storedPct)};
    });
  });
  const [memberInput, setMemberInput] = useState('');
  const [validationError, setValidationError] = useState('');
  const [divisionMode, setDivisionMode] = useState(() => normalizeLootMode(initialLoot));

  // Itens de loot
  const [items, setItems] = useState(() =>
    initialLoot?.items ? initialLoot.items.map(i=>({...i, id:i.id||Date.now()+Math.random()})) :
    [{ id: Date.now(), name: '', type: 'auec', qty: 0, qtyDisplay: '', assignMode: 'split', assignments: {}, hasQuality: false, quality: '' }]
  );

  const IS = {width:'100%',padding:'8px 10px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:13,outline:'none'};
  const BTN = {display:'flex',alignItems:'center',justifyContent:'center',gap:4,padding:'5px 10px',borderRadius:5,cursor:'pointer',fontFamily:'"Exo 2",sans-serif',fontSize:11,fontWeight:700,textTransform:'uppercase'};

  // ── Tripulantes ──
  function addMember() {
    const name = memberInput.trim();
    if (!name || members.find(m=>m.name.toLowerCase()===name.toLowerCase())) return;
    const member = { id: Date.now(), name, delivered: false, loot_share_pct: divisionMode === 'percentage' ? 0 : null };
    setMembers(prev => [...prev, member]);
    setMemberInput('');
  }
  function removeMember(id) {
    setMembers(prev => prev.filter(m => m.id !== id));
    // Remover assignments deste membro dos itens
    setItems(prev => prev.map(it => {
      const a = {...(it.assignments||{})};
      const p = {...(it.percentages||{})};
      delete a[id];
      delete p[id];
      return {...it, assignments: a, percentages: p};
    }));
  }

  // ── Itens ──
  function addItem() {
    setItems(prev => [...prev, { id: Date.now(), name: '', type: 'auec', qty: 0, qtyDisplay: '', assignMode: 'split', assignments: {}, hasQuality: false, quality: '' }]);
  }
  function removeItem(id) { setItems(prev => prev.filter(i => i.id !== id)); }
  function updateItem(id, field, val) {
    setItems(prev => prev.map(i => {
      if (i.id !== id) return i;
      if (field === 'qty') {
        const parsed = i.type === 'auec' ? parseMoney(val) : (parseInt(val,10)||0);
        return {...i, qty: parsed, qtyDisplay: val};
      }
      if (field === 'type') return {...i, type: val, qty: 0, qtyDisplay: '', assignments: {}};
      if (field === 'hasQuality') return {...i, hasQuality: val, quality: val ? i.quality : ''};
      return {...i, [field]: val};
    }));
  }
  function blurQty(id) {
    setItems(prev => prev.map(i => {
      if (i.id !== id) return i;
      const disp = i.qty > 0 ? (i.type==='auec' ? ptMoney(i.qty) : String(i.qty)) : '';
      return {...i, qtyDisplay: disp};
    }));
  }
  function setManualAssignment(itemId, memberId, val, type) {
    const parsed = type === 'auec' ? parseMoney(val) : Math.max(0, parseInt(val, 10) || 0);
    setValidationError('');
    setItems(prev => prev.map(item => item.id === itemId ? {
      ...item,
      assignMode: 'manual',
      assignments: {...(item.assignments || {}), [memberId]: parsed},
    } : item));
  }
  function setMemberPercentage(memberId, val) {
    const parsed = Math.max(0, Math.min(100, Number(String(val).replace(',', '.')) || 0));
    setValidationError('');
    setMembers(prev => prev.map(member => member.id === memberId ? {...member, loot_share_pct: parsed} : member));
    setItems(prev => prev.map(item => item.assignMode === 'percentage' ? {
      ...item,
      percentages: {...(item.percentages||{}), [memberId]: parsed},
    } : item));
  }
  function applyEqualDivision() {
    setValidationError('');
    setDivisionMode('equal');
    setMembers(prev => prev.map(member => ({...member, loot_share_pct: null})));
    setItems(prev => prev.map(item => ({...item, assignMode:'equal', assignments:{}, percentages:{}})));
  }
  function activatePercentageDivision() {
    setValidationError('');
    const current = members.length > 0 && members.some(member => member.loot_share_pct !== null && member.loot_share_pct !== undefined)
      ? members.reduce((result, member) => { result[member.id] = Number(member.loot_share_pct) || 0; return result; }, {})
      : equalLootPercentages(members.length);
    setDivisionMode('percentage');
    setMembers(prev => prev.map(member => ({...member, loot_share_pct: current[member.id] || 0})));
    setItems(prev => prev.map(item => ({...item, assignMode:'percentage', percentages:{...current}, assignments:{}})));
  }
  function activateManualDivision() {
    setValidationError('');
    setDivisionMode('manual');
    setMembers(prev => prev.map(member => ({...member, loot_share_pct: null})));
    setItems(prev => prev.map(item => ({...item, assignMode:'manual', percentages:{}, assignments:{}})));
  }

  // ── Cálculos ──
  function splitPerPerson(item) {
    if (!members.length) return 0;
    if (item.type === 'auec') return Math.floor((item.qty||0) / members.length);
    return Math.floor((item.qty||0) / members.length);
  }

  const totalAuec = items.filter(i=>i.type==='auec').reduce((a,i)=>a+(Number(i.qty)||0),0);
  const activeItems = items.filter(i => String(i.name || '').trim() || Number(i.qty) > 0);
  const distributionItems = activeItems.map(item => ({...item, assignMode: divisionMode}));
  const totalPct = divisionMode === 'percentage' ? members.reduce((sum, member) => sum + (Number(member.loot_share_pct) || 0), 0) : 100;
  const percentagesValid = divisionMode !== 'percentage' || Math.abs(totalPct - 100) <= 0.01;
  const manualInvalidItems = divisionMode === 'manual' ? activeItems.filter(item => {
    const assigned = Object.values(item.assignments || {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
    return Number(item.qty) > 0 && assigned > Number(item.qty) + 0.01;
  }) : [];
  const distribution = calculateLootDistribution(distributionItems, members);
  const perPersonAuec = members.length > 0 ? roundLootValue(totalAuec / members.length) : 0;

  function handleSave() {
    if (members.length > 0 && activeItems.some(item => Number(item.qty) > 0) && !percentagesValid) {
      setValidationError(`A soma das porcentagens deve ser 100%. Atualmente está em ${totalPct.toFixed(2)}%.`);
      return;
    }
    if (manualInvalidItems.length > 0) {
      setValidationError(`A distribuição manual ultrapassa a quantidade do item: ${manualInvalidItems.map(item => item.name || '(sem nome)').join(', ')}.`);
      return;
    }
    setValidationError('');
    const normalizedItems = activeItems.map(item => {
      const normalized = {...item, name: String(item.name || '').trim() || '(sem nome)', assignMode: divisionMode};
      const percentages = getLootPercentages(normalized, members);
      const assignments = calculateItemShares(normalized, members).reduce((result, share) => {
        result[share.memberId] = share.quantity;
        return result;
      }, {});
      return {...normalized, percentages, assignments};
    });
    const loot = {
      members: members.map(m => ({...m, loot_share_pct: divisionMode === 'percentage' ? Number(m.loot_share_pct) || 0 : null})),
      items: normalizedItems.map(i => ({
        id: i.id, name: i.name, type: i.type, qty: Number(i.qty) || 0,
        assignMode: i.assignMode, assignments: i.assignments||{}, percentages: i.percentages||{},
        hasQuality: i.hasQuality||false, quality: i.quality||'',
      })),
      divisionMode,
      distribution_mode: divisionMode,
      distribution_version: 2,
      distribution,
      totalAuec,
      perPersonAuec,
      registered_at: initialLoot?.registered_at || localISOString(),
      updated_at: localISOString(),
    };
    onSave(loot);
  }

  const hasContent = members.length > 0 || activeItems.length > 0;

  return (
    <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.8)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000,padding:16}}>
      <div style={{background:'var(--bg-card)',border:'1px solid rgba(52,211,153,0.3)',borderRadius:12,padding:22,width:'100%',maxWidth:620,maxHeight:'92vh',overflowY:'auto',boxShadow:'0 20px 60px rgba(0,0,0,0.7)'}}>

        {/* Header */}
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:4}}>
          <div style={{display:'flex',alignItems:'center',gap:10}}>
            <Gift size={17} style={{color:'var(--accent-green)'}}/>
            <span style={{fontFamily:'Michroma,sans-serif',fontSize:13,fontWeight:700,color:'var(--accent-green)',letterSpacing:'0.06em'}}>
              {initialLoot ? 'EDITAR DISTRIBUIÇÃO' : 'DISTRIBUIÇÃO DE LOOT'}
            </span>
          </div>
          {onSkip && <button onClick={onSkip} style={{background:'none',border:'none',cursor:'pointer',color:'var(--text-muted)'}}><X size={15}/></button>}
        </div>
        <div style={{fontSize:11,color:'var(--text-secondary)',marginBottom:18,paddingLeft:27}}>
          <span style={{fontWeight:700,color:'var(--text-primary)'}}>{mission.title}</span>
          {!initialLoot && <span style={{color:'var(--text-muted)'}}> — Registre quem participou e o que foi obtido</span>}
        </div>

        {/* ── SEÇÃO 1: Tripulantes ── */}
        <div style={{marginBottom:18}}>
          <div style={{fontSize:10,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.08em',marginBottom:8,display:'flex',alignItems:'center',gap:5}}>
            <Users size={10}/> Tripulantes ({members.length})
          </div>
          <div style={{display:'flex',gap:7,marginBottom:8}}>
            <input style={{...IS,flex:1}} placeholder="Nome do tripulante..." value={memberInput}
              onChange={e=>setMemberInput(e.target.value)}
              onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addMember();}}}/>
            <button onClick={addMember} style={{...BTN,background:'rgba(56,189,248,0.08)',border:'1px solid var(--border-normal)',color:'var(--accent-primary)',padding:'8px 14px'}}>
              <Plus size={12}/> Adicionar
            </button>
          </div>
          {members.length === 0 && (
            <div style={{fontSize:11,color:'var(--text-muted)',padding:'6px 10px',background:'rgba(255,255,255,0.02)',borderRadius:6,border:'1px dashed var(--border-subtle)'}}>
              Adicione os nomes de quem participou da missão
            </div>
          )}
          <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
            {members.map(m => (
              <div key={m.id} style={{display:'flex',alignItems:'center',gap:6,padding:'4px 10px',background:'rgba(56,189,248,0.08)',border:'1px solid rgba(56,189,248,0.2)',borderRadius:20}}>
                <span style={{fontSize:12,fontWeight:700,color:'var(--accent-primary)'}}>{m.name}</span>
                <button onClick={()=>removeMember(m.id)} style={{background:'none',border:'none',cursor:'pointer',color:'var(--text-muted)',padding:0,display:'flex',alignItems:'center'}}>
                  <X size={10}/>
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* ── SEÇÃO 2: MODO DE DISTRIBUIÇÃO ── */}
        {members.length > 0 && (
          <div style={{marginBottom:18,padding:'12px',background:'rgba(56,189,248,0.04)',border:'1px solid rgba(56,189,248,0.18)',borderRadius:8}}>
            <div style={{fontSize:10,fontWeight:700,color:'var(--accent-primary)',textTransform:'uppercase',letterSpacing:'0.08em',marginBottom:8,display:'flex',alignItems:'center',gap:5}}>
              <Divide size={11}/> Forma de distribuição da premiação
            </div>
            <div style={{display:'flex',gap:6,flexWrap:'wrap',marginBottom:10}}>
              <button onClick={applyEqualDivision} style={{...BTN,background:divisionMode==='equal'?'rgba(52,211,153,0.12)':'transparent',border:`1px solid ${divisionMode==='equal'?'rgba(52,211,153,0.4)':'var(--border-subtle)'}`,color:divisionMode==='equal'?'var(--accent-green)':'var(--text-muted)'}}>
                <Divide size={11}/> Divisão por Igual
              </button>
              <button onClick={activatePercentageDivision} style={{...BTN,background:divisionMode==='percentage'?'rgba(56,189,248,0.12)':'transparent',border:`1px solid ${divisionMode==='percentage'?'rgba(56,189,248,0.4)':'var(--border-subtle)'}`,color:divisionMode==='percentage'?'var(--accent-primary)':'var(--text-muted)'}}>
                <Edit3 size={11}/> Divisão por Porcentagem
              </button>
              <button onClick={activateManualDivision} style={{...BTN,background:divisionMode==='manual'?'rgba(167,139,250,0.12)':'transparent',border:`1px solid ${divisionMode==='manual'?'rgba(167,139,250,0.4)':'var(--border-subtle)'}`,color:divisionMode==='manual'?'var(--accent-purple)':'var(--text-muted)'}}>
                <Edit3 size={11}/> Divisão Manual
              </button>
            </div>
            {divisionMode === 'equal' && (
              <div style={{display:'flex',flexDirection:'column',gap:6,fontSize:11,color:'var(--text-secondary)'}}>
                <span>Todo o loot será distribuído igualmente entre os participantes.</span>
                <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                  {members.map((member,index) => {
                    const pct = equalLootPercentages(members.length)[index] || 0;
                    return <span key={member.id} style={{padding:'3px 8px',borderRadius:5,background:'rgba(52,211,153,0.07)',border:'1px solid rgba(52,211,153,0.18)'}}>{member.name}: <strong style={{color:'var(--accent-green)',fontFamily:'Share Tech Mono,monospace'}}>{pct.toFixed(2)}%</strong></span>;
                  })}
                </div>
              </div>
            )}
            {divisionMode === 'percentage' && (
              <div>
                <div style={{fontSize:11,color:'var(--text-secondary)',marginBottom:7}}>Informe manualmente a porcentagem de cada participante. A soma precisa fechar em 100%.</div>
                <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:6}}>
                  {members.map(member => (
                    <label key={member.id} style={{display:'flex',alignItems:'center',gap:6,padding:'5px 7px',background:'rgba(255,255,255,0.03)',border:'1px solid var(--border-subtle)',borderRadius:5}}>
                      <span style={{flex:1,minWidth:0,fontSize:11,color:'var(--text-secondary)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{member.name}</span>
                      <input type="number" min="0" max="100" step="0.01" value={member.loot_share_pct ?? ''} onChange={e=>setMemberPercentage(member.id,e.target.value)} style={{width:72,padding:'4px 6px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:4,color:'var(--accent-primary)',fontFamily:'Share Tech Mono,monospace',fontSize:11,textAlign:'right',outline:'none'}}/>
                      <span style={{fontSize:10,color:'var(--text-muted)'}}>%</span>
                    </label>
                  ))}
                </div>
                <div style={{display:'flex',alignItems:'center',gap:6,marginTop:8,padding:'6px 8px',background:Math.abs(totalPct-100)<=0.01?'rgba(52,211,153,0.07)':'rgba(251,191,36,0.08)',border:`1px solid ${Math.abs(totalPct-100)<=0.01?'rgba(52,211,153,0.22)':'rgba(251,191,36,0.28)'}`,borderRadius:5,fontSize:11,color:Math.abs(totalPct-100)<=0.01?'var(--accent-green)':'var(--accent-gold)'}}>
                  {Math.abs(totalPct-100)<=0.01 ? <CheckCircle2 size={12}/> : <AlertTriangle size={12}/>} Soma das porcentagens: <strong>{totalPct.toFixed(2)}%</strong>{Math.abs(totalPct-100)>0.01 && <span> — ajuste para fechar em 100% antes de salvar.</span>}
                </div>
              </div>
            )}
            {divisionMode === 'manual' && (
              <div style={{fontSize:11,color:'var(--text-secondary)',lineHeight:1.5}}>
                Informe livremente quanto cada participante receberá em cada item. Você não precisa usar porcentagens nem dividir tudo igualmente.
              </div>
            )}
          </div>
        )}

        {/* ── SEÇÃO 3: Itens ── */}
        <div style={{marginBottom:16}}>
          <div style={{fontSize:10,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.08em',marginBottom:8,display:'flex',alignItems:'center',gap:5}}>
            <Package size={10}/> Itens / Loot ({items.length})
          </div>

          {items.map((item, idx) => (
            <div key={item.id} style={{background:'rgba(255,255,255,0.03)',border:'1px solid var(--border-subtle)',borderRadius:8,padding:'12px',marginBottom:8}}>
              {/* Linha 1: nome, tipo, quantidade, remover */}
              <div style={{display:'grid',gridTemplateColumns:'1fr 110px 130px 28px',gap:6,marginBottom: members.length > 0 ? 10 : 0}}>
                <input style={IS} placeholder={`Item ${idx+1} (ex: Caranite, Titan Armor...)`}
                  value={item.name} onChange={e=>updateItem(item.id,'name',e.target.value)}/>
                <select style={{...IS,appearance:'none',WebkitAppearance:'none',backgroundImage:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%237a90b0' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",backgroundRepeat:'no-repeat',backgroundPosition:'right 7px center',paddingRight:26}}
                  value={item.type} onChange={e=>updateItem(item.id,'type',e.target.value)}>
                  <option value="auec">aUEC</option>
                  <option value="unit">Unidades</option>
                </select>
                <input style={{...IS,fontFamily:'Share Tech Mono,monospace'}}
                  placeholder={item.type==='auec'?'ex: 500.000':'ex: 16'}
                  value={item.qtyDisplay}
                  onChange={e=>updateItem(item.id,'qty',e.target.value)}
                  onBlur={()=>blurQty(item.id)}/>
                <button onClick={()=>removeItem(item.id)} style={{width:28,height:36,borderRadius:5,border:'1px solid rgba(251,113,133,0.2)',background:'rgba(251,113,133,0.08)',color:'var(--accent-red)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                  <X size={11}/>
                </button>
              </div>

              {/* Qualidade do item (checkbox opcional) */}
              <div style={{display:'flex',alignItems:'center',gap:8,marginBottom: members.length > 0 && item.qty > 0 ? 8 : 0, marginTop: members.length > 0 && item.qty > 0 ? 0 : 6}}>
                <button
                  onClick={()=>updateItem(item.id,'hasQuality',!item.hasQuality)}
                  style={{display:'flex',alignItems:'center',gap:6,background:'none',border:'none',cursor:'pointer',padding:0,color:item.hasQuality?'var(--accent-gold)':'var(--text-muted)'}}>
                  <div style={{
                    width:14,height:14,borderRadius:3,flexShrink:0,
                    border:`2px solid ${item.hasQuality?'var(--accent-gold)':'var(--border-normal)'}`,
                    background:item.hasQuality?'rgba(255,200,0,0.15)':'transparent',
                    display:'flex',alignItems:'center',justifyContent:'center',transition:'all 0.15s',
                  }}>
                    {item.hasQuality&&<div style={{width:6,height:6,borderRadius:1,background:'var(--accent-gold)'}}/>}
                  </div>
                  <span style={{fontFamily:'"Exo 2",sans-serif',fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.06em'}}>Qualidade</span>
                </button>
                {item.hasQuality && (
                  <input
                    style={{flex:1,padding:'5px 9px',background:'rgba(255,200,0,0.06)',border:'1px solid rgba(255,200,0,0.3)',borderRadius:5,color:'var(--accent-gold)',fontFamily:'"Exo 2",sans-serif',fontSize:12,outline:'none',fontWeight:600}}
                    placeholder="ex: Grade A, Pristine, High, 94%..."
                    value={item.quality||''}
                    onChange={e=>updateItem(item.id,'quality',e.target.value)}
                  />
                )}
              </div>

              {/* Distribuição deste item */}
              {members.length > 0 && item.qty > 0 && divisionMode !== 'manual' && (
                <div style={{padding:'8px 9px',background:'rgba(255,255,255,0.025)',border:'1px solid var(--border-subtle)',borderRadius:6}}>
                  <div style={{fontSize:10,color:'var(--text-muted)',marginBottom:6,textTransform:'uppercase',letterSpacing:'0.06em'}}>
                    {divisionMode === 'equal' ? 'Divisão por igual' : 'Divisão por porcentagem'} · {item.type === 'auec' ? `${ptMoney(item.qty)} aUEC` : `${item.qty} un.`}
                  </div>
                  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:5}}>
                    {members.map((member,index) => {
                      const pct = divisionMode === 'percentage' ? Number(member.loot_share_pct) || 0 : equalLootPercentages(members.length)[index] || 0;
                      const amount = item.type === 'unit' ? Math.floor(Number(item.qty) * pct / 100) : roundLootValue(Number(item.qty) * pct / 100);
                      return (
                        <div key={member.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:5,padding:'4px 6px',background:'rgba(56,189,248,0.05)',borderRadius:4}}>
                          <span style={{fontSize:10,color:'var(--text-secondary)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{member.name}</span>
                          <span style={{fontFamily:'Share Tech Mono,monospace',fontSize:10,color:'var(--accent-primary)',fontWeight:700,whiteSpace:'nowrap'}}>{pct.toFixed(2)}% · {item.type === 'auec' ? `${ptMoney(amount)} aUEC` : `${amount} un.`}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {members.length > 0 && item.qty > 0 && divisionMode === 'manual' && (
                <div style={{padding:'8px 9px',background:'rgba(167,139,250,0.04)',border:'1px solid rgba(167,139,250,0.22)',borderRadius:6}}>
                  <div style={{fontSize:10,color:'var(--accent-purple)',marginBottom:6,textTransform:'uppercase',letterSpacing:'0.06em'}}>
                    Divisão manual · informe o valor de cada participante · total do item: {item.type === 'auec' ? `${ptMoney(item.qty)} aUEC` : `${item.qty} un.`}
                  </div>
                  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:6}}>
                    {members.map(member => (
                      <label key={member.id} style={{display:'flex',alignItems:'center',gap:6,padding:'5px 7px',background:'rgba(255,255,255,0.03)',border:'1px solid var(--border-subtle)',borderRadius:5}}>
                        <span style={{flex:1,minWidth:0,fontSize:10,color:'var(--text-secondary)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{member.name}</span>
                        <input type="text" inputMode="decimal" value={item.assignments?.[member.id] > 0 ? (item.type === 'auec' ? ptMoney(item.assignments[member.id]) : item.assignments[member.id]) : ''} onChange={e=>setManualAssignment(item.id, member.id, e.target.value, item.type)} placeholder={item.type === 'auec' ? 'aUEC' : 'un.'} style={{width:82,padding:'4px 6px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:4,color:'var(--accent-purple)',fontFamily:'Share Tech Mono,monospace',fontSize:11,textAlign:'right',outline:'none'}}/>
                      </label>
                    ))}
                  </div>
                  <div style={{marginTop:6,fontSize:10,color:manualInvalidItems.some(candidate => candidate.id === item.id) ? 'var(--accent-red)' : 'var(--text-muted)'}}>
                    Distribuído: {item.type === 'auec' ? `${ptMoney(Object.values(item.assignments || {}).reduce((sum, value) => sum + (Number(value) || 0), 0))} aUEC` : `${Object.values(item.assignments || {}).reduce((sum, value) => sum + (Number(value) || 0), 0)} un.`}
                    {manualInvalidItems.some(candidate => candidate.id === item.id) && ' — o total distribuído ultrapassa o total do item.'}
                  </div>
                </div>
              )}
            </div>
          ))}

          <button onClick={addItem} style={{...BTN,background:'rgba(56,189,248,0.06)',border:'1px solid var(--border-subtle)',color:'var(--accent-primary)',padding:'7px 14px',marginTop:2}}>
            <Plus size={11}/> Adicionar Item
          </button>
        </div>

        {/* ── RESUMO ── */}
        {members.length > 0 && totalAuec > 0 && (
          <div style={{background:'rgba(52,211,153,0.05)',border:'1px solid rgba(52,211,153,0.2)',borderRadius:8,padding:'10px 14px',marginBottom:14}}>
            <div style={{fontSize:10,fontWeight:700,color:'var(--accent-green)',textTransform:'uppercase',letterSpacing:'0.08em',marginBottom:8,display:'flex',alignItems:'center',gap:5}}>
              <Divide size={10}/> Resumo aUEC
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:8,textAlign:'center'}}>
              <div>
                <div style={{fontFamily:'Michroma,sans-serif',fontSize:14,fontWeight:800,color:'var(--accent-gold)'}}>{ptMoney(totalAuec)}</div>
                <div style={{fontSize:9,color:'var(--text-muted)',textTransform:'uppercase',marginTop:2}}>Total aUEC</div>
              </div>
              <div style={{borderLeft:'1px solid var(--border-subtle)',borderRight:'1px solid var(--border-subtle)'}}>
                <div style={{fontFamily:'Michroma,sans-serif',fontSize:14,fontWeight:800,color:'var(--text-primary)'}}>{members.length}</div>
                <div style={{fontSize:9,color:'var(--text-muted)',textTransform:'uppercase',marginTop:2}}>Tripulantes</div>
              </div>
              <div>
                <div style={{fontFamily:'Michroma,sans-serif',fontSize:14,fontWeight:800,color:'var(--accent-green)'}}>{divisionMode === 'manual' ? '—' : ptMoney(perPersonAuec)}</div>
                <div style={{fontSize:9,color:'var(--text-muted)',textTransform:'uppercase',marginTop:2}}>{divisionMode === 'equal' ? 'Por Pessoa' : divisionMode === 'percentage' ? 'Média' : 'Manual Livre'}</div>
              </div>
            </div>
            {distribution.length > 0 && (
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',gap:5,marginTop:10}}>
                {distribution.map(member => {
                  const memberIndex = members.findIndex(m => String(m.id) === String(member.id));
                  const pct = divisionMode === 'percentage' ? Number(members.find(m => String(m.id) === String(member.id))?.loot_share_pct) || 0 : (equalLootPercentages(members.length)[memberIndex] || 0);
                  const label = divisionMode === 'manual' ? 'Manual' : `${pct.toFixed(2)}%`;
                  return <div key={member.id} style={{display:'flex',justifyContent:'space-between',gap:6,padding:'5px 7px',background:'rgba(255,255,255,0.03)',borderRadius:5,fontSize:10}}><span style={{color:'var(--text-secondary)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{member.name} · {label}</span><strong style={{fontFamily:'Share Tech Mono,monospace',color:'var(--accent-green)',whiteSpace:'nowrap'}}>{ptMoney(member.totalAuec)} aUEC</strong></div>;
                })}
              </div>
            )}
          </div>
        )}

        {validationError && <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:9,padding:'7px 9px',background:'rgba(251,113,133,0.08)',border:'1px solid rgba(251,113,133,0.28)',borderRadius:5,color:'var(--accent-red)',fontSize:11}}><AlertTriangle size={12}/>{validationError}</div>}

        {/* Botões */}
        <div style={{display:'flex',gap:8,justifyContent:'flex-end',flexWrap:'wrap'}}>
          {onSkip && (
            <button onClick={onSkip} style={{...BTN,padding:'8px 16px',background:'transparent',border:'1px solid var(--border-subtle)',color:'var(--text-secondary)'}}>
              Sem Loot
            </button>
          )}
          <button onClick={handleSave} disabled={!hasContent} style={{...BTN,padding:'8px 18px',background:'rgba(52,211,153,0.1)',border:'1px solid rgba(52,211,153,0.3)',color:'var(--accent-green)',opacity:hasContent?1:0.5}}>
            <Save size={13}/> Salvar Distribuição
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Mission Form ──────────────────────────────────────────────────────────────
function MissionForm({ initial, onSave, onCancelar, objLibrary, missionCatalog }) {
  const typeOptions = getMissionAdminOptions('types', initial?.type || '', missionCatalog);
  const factionOptions = getMissionAdminOptions('factions', initial?.faction || '', missionCatalog);
  const systemOptions = getMissionAdminOptions('systems', initial?.system || '', missionCatalog);
  const [data,setData]=useState(()=>{
    const defaults = {
      id:null,title:'',type:typeOptions[0]?.name || 'Bounty Hunt',faction:factionOptions[0]?.name || 'Free',
      system:systemOptions[0]?.name || 'Stanton',location:'',difficulty:'Médio',status:'Active',
      reward:0,access_cost:0,reputation_gain:0,crew_needed:1,notes:'',bug_description:'',
      created_at:localISOString(),completed_at:null,
      objectives:[],timer_elapsed:0,
      scrip_type:null,scrip_qty:0,scrip_dispatched:false,scrip_dispatch_error:'',
      secure_drive_enabled:false,secure_drive_qty:0,secure_drive_dispatched:false,secure_drive_status:null,secure_drive_dispatch_error:'',
    };
    return initial
      ? {...defaults,...initial,objectives:initial.objectives?.map(o=>({...o}))||[],scrip_type:normalizeScripType(initial.scrip_type)}
      : defaults;
  });
  const [objInput,setObjInput]=useState('');
  const [showSug,setShowSug]=useState(false);
  const [error,setError]=useState('');
  const [rewardDisplay,setRewardDisplay]=useState(initial?.reward>0?ptMoney(initial.reward):'');
  const [accessCostDisplay,setAccessCostDisplay]=useState(initial?.access_cost>0?ptMoney(initial.access_cost):'');
  const set=(k,v)=>setData(p=>({...p,[k]:v}));

  const suggestions=useMemo(()=>{
    if(!objInput.trim()||objInput.length<2) return [];
    const q=objInput.toLowerCase();
    return objLibrary.filter(o=>o.text.toLowerCase().includes(q)).slice(0,6);
  },[objInput,objLibrary]);

  function addObj(text) {
    const t=(text||objInput).trim();
    if(!t||data.objectives.some(o=>o.text.toLowerCase()===t.toLowerCase())) return;
    set('objectives',[...data.objectives,{text:t,done:false}]);
    setObjInput(''); setShowSug(false);
  }
  function toggleObj(i) { const o=[...data.objectives];o[i]={...o[i],done:!o[i].done};set('objectives',o); }
  function removeObj(i) { set('objectives',data.objectives.filter((_,j)=>j!==i)); }

  function handleSave() {
    if(!data.title.trim()){setError('Título obrigatório.');return;}
    const normalizedReward = Math.abs(Number(data.reward) || 0);
    const normalizedAccessCost = Math.abs(Number(data.access_cost) || 0);
    if(data.status==='Saiu da carteira' && normalizedReward <= 0){setError('Informe o valor que saiu da carteira.');return;}
    const scripType = normalizeScripType(data.scrip_type);
    const scripQty = scripType ? Math.max(0, Math.floor(Number(data.scrip_qty) || 0)) : 0;
    if (data.scrip_type && !scripType) { setError('Selecione um tipo de scrip válido.'); return; }
    if (scripType && scripQty <= 0) { setError('Informe uma quantidade de scrip maior que zero.'); return; }
    const saved={...data,
      reward:normalizedReward,
      access_cost:normalizedAccessCost,
      id:data.id||Date.now(),
      scrip_type:scripType,
      scrip_qty:scripQty,
      scrip_dispatched:Boolean(data.scrip_dispatched),
      scrip_dispatch_error:String(data.scrip_dispatch_error || ''),
      auto_reward_status:data.auto ? (normalizedReward > 0 ? 'filled' : 'pending') : data.auto_reward_status,
      wallet_out_at:data.status==='Saiu da carteira'?(data.wallet_out_at||localISOString()):null,
      completed_at:data.status==='Completed'&&!data.completed_at?localISOString():data.completed_at};
    if (saved.auto) rememberMissionRewardPreferences(saved);
    onSave(saved);
  }

  const IS={width:'100%',padding:'8px 10px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:13,outline:'none'};
  const SS={...IS,padding:'8px 26px 8px 10px',appearance:'none',WebkitAppearance:'none',backgroundImage:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='%237a90b0' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",backgroundRepeat:'no-repeat',backgroundPosition:'right 7px center'};
  const LS={fontSize:10,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.08em',display:'block',marginBottom:4};

  return (
    <div className="mission-form-responsive" style={{background:'var(--bg-card)',border:'1px solid var(--border-normal)',borderRadius:10,padding:'18px',marginBottom:14}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:14}}>
        <div style={{fontFamily:'Michroma,sans-serif',fontSize:13,fontWeight:700,color:'var(--text-primary)',letterSpacing:'0.06em'}}>{initial?.id?'EDITAR MISSÃO':'NOVA MISSÃO'}</div>
        <button onClick={onCancelar} style={{background:'none',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-secondary)',cursor:'pointer',padding:'4px 8px'}}><X size={13}/></button>
      </div>

      <div style={{display:'grid',gridTemplateColumns:'2fr 1fr 1fr',gap:9,marginBottom:9}}>
        <div><label style={LS}>Título *</label><input style={IS} value={data.title} onChange={e=>set('title',e.target.value)} placeholder="Nome da missão..."/></div>
        <div><label style={LS}>Tipo</label><select style={SS} value={data.type} onChange={e=>set('type',e.target.value)}>{typeOptions.map(option=><option key={option.id} value={option.name}>{option.name}{option.active === false ? ' (inativo)' : ''}</option>)}</select></div>
        <div><label style={LS}>Status</label>
          <select style={{...SS,color:STATUS_COLORS[data.status]||'var(--text-primary)'}} value={data.status} onChange={e=>set('status',e.target.value)}>
            {STATUSES.map(s=><option key={s} style={{color:'var(--text-primary)'}}>{s}</option>)}
          </select>
        </div>
      </div>

      {data.status==='Bugged'&&(
        <div style={{marginBottom:9,padding:'8px 12px',background:'rgba(225,112,85,0.08)',border:'1px solid rgba(225,112,85,0.25)',borderRadius:6}}>
          <label style={{...LS,color:'#e17055'}}>🐛 Descrição do Bug</label>
          <textarea style={{...IS,minHeight:50,resize:'vertical'}} value={data.bug_description||''} onChange={e=>set('bug_description',e.target.value)} placeholder="O que aconteceu para a missão bugar?"/>
        </div>
      )}

      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr 1fr',gap:9,marginBottom:9}}>
        <div><label style={LS}>Facção</label><select style={SS} value={data.faction} onChange={e=>set('faction',e.target.value)}>{factionOptions.map(option=><option key={option.id} value={option.name}>{option.name}{option.active === false ? ' (inativa)' : ''}</option>)}</select></div>
        <div><label style={LS}>Sistema</label><select style={SS} value={data.system} onChange={e=>set('system',e.target.value)}>{systemOptions.map(option=><option key={option.id} value={option.name}>{option.name}{option.active === false ? ' (inativo)' : ''}</option>)}</select></div>
        <div><label style={LS}>Dificuldade</label><select style={SS} value={data.difficulty} onChange={e=>set('difficulty',e.target.value)}>{DIFFICULTIES.map(d=><option key={d}>{d}</option>)}</select></div>
        <div><label style={LS}>Tripulação</label>
          <input style={IS} type="number" min="1" max="30" value={data.crew_needed}
            onChange={e=>set('crew_needed',Math.max(1,Number(e.target.value)||1))}/>
        </div>
      </div>

      <div style={{display:'grid',gridTemplateColumns:'2fr 1fr 1fr 1fr',gap:9,marginBottom:9}}>
        <div><label style={LS}>Localização</label><input style={IS} value={data.location||''} onChange={e=>set('location',e.target.value)} placeholder="Ex: Yela Belt, Lorville bunker..."/></div>
        <div>
          <label style={{...LS,color:data.status==='Saiu da carteira'?'var(--accent-red)':LS.color}}>{data.status==='Saiu da carteira'?'Valor que saiu da carteira (aUEC)':'Recompensa (aUEC)'}</label>
          <input style={IS} type="text" inputMode="numeric" value={rewardDisplay}
            onChange={e=>{setRewardDisplay(e.target.value);set('reward',parseMoney(e.target.value));}}
            onBlur={()=>setRewardDisplay(data.reward>0?ptMoney(data.reward):'')}
            placeholder="ex: 1.500.000"
          />
          {data.status==='Saiu da carteira' ? (
            <div style={{marginTop:3,fontSize:10,color:'var(--accent-red)'}}>Valor que será subtraído do total líquido do dia.</div>
          ) : data.reward>0&&data.crew_needed>1&&(
            <div style={{marginTop:3,fontSize:11,color:'var(--accent-green)',fontFamily:'Share Tech Mono,monospace'}}>
              ÷{data.crew_needed} = {ptMoney(Math.floor(data.reward/data.crew_needed))}/pessoa
            </div>
          )}
        </div>
        <div>
          <label style={{...LS,color:data.access_cost>0?'var(--accent-red)':LS.color}}>Custo para iniciar (aUEC)</label>
          <input style={IS} type="text" inputMode="numeric" value={accessCostDisplay}
            onChange={e=>{setAccessCostDisplay(e.target.value);set('access_cost',parseMoney(e.target.value));}}
            onBlur={()=>setAccessCostDisplay(data.access_cost>0?ptMoney(data.access_cost):'')}
            placeholder="ex: 25.000"
          />
          <div style={{marginTop:3,fontSize:10,color:'var(--text-muted)'}}>Valor pago para aceitar ou iniciar.</div>
        </div>
        <div><label style={LS}>Reputação</label><input style={IS} type="number" min="0" value={data.reputation_gain||0} onChange={e=>set('reputation_gain',Number(e.target.value))}/></div>
      </div>

      {/* Recompensas de missão: scrip e ASD Secure Drive */}
      <div style={{marginBottom:12,padding:'10px 12px',background:(data.scrip_type||data.secure_drive_enabled)?'rgba(162,155,254,0.07)':'rgba(255,255,255,0.02)',border:`1px solid ${(data.scrip_type||data.secure_drive_enabled)?'rgba(162,155,254,0.28)':'var(--border-subtle)'}`,borderRadius:7}}>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(210px,1fr))',gap:10}}>
          <div>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
              <button type="button" onClick={()=>{if(data.scrip_dispatched)return;set('scrip_type',data.scrip_type?null:'mg_scrip');if(data.scrip_type)set('scrip_qty',0);}} style={{display:'flex',alignItems:'center',gap:7,background:'none',border:'none',padding:0,cursor:data.scrip_dispatched?'not-allowed':'pointer',color:data.scrip_type?'#a29bfe':'var(--text-secondary)',opacity:data.scrip_dispatched?0.75:1}}>
                <span style={{width:16,height:16,borderRadius:4,border:`2px solid ${data.scrip_type?'#a29bfe':'var(--border-normal)'}`,background:data.scrip_type?'rgba(162,155,254,0.2)':'transparent',display:'flex',alignItems:'center',justifyContent:'center'}}>{data.scrip_type&&<Check size={11}/>}</span>
                <span style={{fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.07em'}}>Entrega Scrip?</span>
              </button>
              {data.scrip_dispatched&&<span style={{fontSize:10,padding:'3px 7px',borderRadius:4,background:'rgba(52,211,153,0.1)',color:'var(--accent-green)',border:'1px solid rgba(52,211,153,0.25)',fontWeight:700}}><CheckCircle2 size={10} style={{verticalAlign:'-2px'}}/> Enviado ao inventário padrão</span>}
            </div>
            {data.scrip_type&&<div style={{display:'grid',gridTemplateColumns:'minmax(150px,1fr) minmax(100px,140px)',gap:8,marginTop:9}}>
              <div><label style={{...LS,color:'#a29bfe'}}>Tipo de Scrip</label><select style={{...SS,borderColor:'rgba(162,155,254,0.35)'}} value={data.scrip_type} disabled={data.scrip_dispatched} onChange={e=>set('scrip_type',normalizeScripType(e.target.value))}><option value="mg_scrip">MG Scrip</option><option value="council_scrip">Council Scrip</option></select></div>
              <div><label style={{...LS,color:'#a29bfe'}}>Quantidade</label><input style={{...IS,borderColor:'rgba(162,155,254,0.35)',fontFamily:'Share Tech Mono,monospace'}} type="number" min="1" step="1" value={data.scrip_qty||''} disabled={data.scrip_dispatched} onChange={e=>set('scrip_qty',Math.max(0,Math.floor(Number(e.target.value)||0)))} placeholder="ex: 12"/></div>
            </div>}
            {data.scrip_dispatch_error&&<div style={{marginTop:7,fontSize:10,color:'var(--accent-red)',display:'flex',alignItems:'center',gap:5}}><AlertTriangle size={11}/> {data.scrip_dispatch_error}</div>}
          </div>
          <div>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
              <button type="button" onClick={()=>{if(data.secure_drive_dispatched)return;set('secure_drive_enabled',!data.secure_drive_enabled);if(data.secure_drive_enabled)set('secure_drive_qty',0);}} style={{display:'flex',alignItems:'center',gap:7,background:'none',border:'none',padding:0,cursor:data.secure_drive_dispatched?'not-allowed':'pointer',color:data.secure_drive_enabled?'#38bdf8':'var(--text-secondary)',opacity:data.secure_drive_dispatched?0.75:1}}>
                <span style={{width:16,height:16,borderRadius:4,border:`2px solid ${data.secure_drive_enabled?'#38bdf8':'var(--border-normal)'}`,background:data.secure_drive_enabled?'rgba(56,189,248,0.2)':'transparent',display:'flex',alignItems:'center',justifyContent:'center'}}>{data.secure_drive_enabled&&<Check size={11}/>}</span>
                <span style={{fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.07em'}}>Entrega Secure Drive?</span>
              </button>
              {data.secure_drive_dispatched&&<span style={{fontSize:10,padding:'3px 7px',borderRadius:4,background:'rgba(52,211,153,0.1)',color:'var(--accent-green)',border:'1px solid rgba(52,211,153,0.25)',fontWeight:700}}><CheckCircle2 size={10} style={{verticalAlign:'-2px'}}/> Enviado ao inventário padrão</span>}
            </div>
            {data.secure_drive_enabled&&<div style={{marginTop:9}}><label style={{...LS,color:'#38bdf8'}}>Quantidade de {SECURE_DRIVE_ITEM_NAME}</label><input style={{...IS,borderColor:'rgba(56,189,248,0.35)',fontFamily:'Share Tech Mono,monospace'}} type="number" min="1" step="1" value={data.secure_drive_qty||''} disabled={data.secure_drive_dispatched} onChange={e=>set('secure_drive_qty',Math.max(0,Math.floor(Number(e.target.value)||0)))} placeholder="ex: 1"/></div>}
            {data.secure_drive_dispatch_error&&<div style={{marginTop:7,fontSize:10,color:'var(--accent-red)',display:'flex',alignItems:'center',gap:5}}><AlertTriangle size={11}/> {data.secure_drive_dispatch_error}</div>}
          </div>
        </div>
      </div>

      {/* Objectives */}
      <div style={{marginBottom:9}}>
        <label style={LS}>Objetivos</label>
        <div style={{position:'relative'}}>
          <div style={{display:'flex',gap:7,marginBottom:5}}>
            <input style={{...IS,flex:1}} value={objInput}
              onChange={e=>{setObjInput(e.target.value);setShowSug(true);}}
              onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addObj();}if(e.key==='Escape')setShowSug(false);}}
              onFocus={()=>setShowSug(true)}
              placeholder="Adicionar objetivo... (Enter para confirmar)"
            />
            <button onClick={()=>addObj()} style={{padding:'7px 12px',background:'rgba(56,189,248,0.08)',border:'1px solid var(--border-normal)',borderRadius:5,color:'var(--accent-primary)',cursor:'pointer',fontWeight:700}}><Plus size={13}/></button>
          </div>
          {showSug&&suggestions.length>0&&(
            <div style={{position:'absolute',top:'100%',left:0,right:40,background:'var(--bg-card)',border:'1px solid var(--border-normal)',borderRadius:6,boxShadow:'0 8px 20px rgba(0,0,0,0.4)',zIndex:100,overflow:'hidden'}}>
              <div style={{padding:'4px 10px',fontSize:9,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.1em',background:'var(--bg-panel)',borderBottom:'1px solid var(--border-subtle)',display:'flex',alignItems:'center',gap:5}}>
                <Lightbulb size={10}/> Sugestões anteriores
              </div>
              {suggestions.map((s,i)=>(
                <button key={i} onClick={()=>addObj(s.text)}
                  style={{display:'flex',justifyContent:'space-between',alignItems:'center',width:'100%',padding:'7px 12px',background:'none',border:'none',borderBottom:'1px solid var(--border-subtle)',color:'var(--text-secondary)',cursor:'pointer',fontSize:12,textAlign:'left'}}
                  onMouseEnter={e=>e.currentTarget.style.background='rgba(56,189,248,0.06)'}
                  onMouseLeave={e=>e.currentTarget.style.background='none'}>
                  <span>{s.text}</span>
                  <span style={{fontSize:10,color:'var(--text-muted)'}}>×{s.usedCount||1}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {data.objectives.map((obj,i)=>(
          <div key={i} style={{display:'flex',alignItems:'center',gap:7,padding:'5px 9px',marginBottom:3,background:obj.done?'rgba(52,211,153,0.05)':'rgba(255,255,255,0.03)',borderRadius:5,border:`1px solid ${obj.done?'rgba(52,211,153,0.2)':'var(--border-subtle)'}`}}>
            <button onClick={()=>toggleObj(i)} style={{background:'none',border:'none',cursor:'pointer',color:obj.done?'var(--accent-green)':'var(--text-muted)',padding:0,flexShrink:0}}>
              {obj.done?<CheckCircle2 size={14}/>:<div style={{width:14,height:14,borderRadius:'50%',border:'1px solid var(--text-muted)'}}/>}
            </button>
            <span style={{flex:1,fontSize:12,color:obj.done?'var(--text-muted)':'var(--text-secondary)',textDecoration:obj.done?'line-through':'none'}}>{obj.text}</span>
            <button onClick={()=>removeObj(i)} style={{background:'none',border:'none',cursor:'pointer',color:'var(--text-muted)',padding:0}}><X size={11}/></button>
          </div>
        ))}
      </div>

      <div style={{marginBottom:12}}>
        <label style={LS}>Notas</label>
        <textarea className="notes-textarea" value={data.notes||''} onChange={e=>set('notes',e.target.value)} placeholder="Estratégia, dicas, equipamento..." style={{minHeight:46,fontSize:12,marginTop:0}}/>
      </div>

      {error&&<div style={{color:'var(--accent-red)',fontSize:12,marginBottom:9,display:'flex',alignItems:'center',gap:6}}><AlertTriangle size={13}/>{error}</div>}

      <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
        <button onClick={onCancelar} style={{padding:'8px 16px',background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:6,color:'var(--text-secondary)',fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,cursor:'pointer',textTransform:'uppercase'}}>Cancelar</button>
        <button onClick={handleSave} style={{display:'flex',alignItems:'center',gap:6,padding:'8px 18px',background:'rgba(52,211,153,0.1)',border:'1px solid rgba(52,211,153,0.3)',borderRadius:6,color:'var(--accent-green)',fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,cursor:'pointer',textTransform:'uppercase'}}>
          <Save size={13}/>{initial?.id?'Salvar':'Registrar'}
        </button>
      </div>
    </div>
  );
}

// ── Loot Panel (exibição no card expandido) ───────────────────────────────────
function LootPanel({ loot, mission, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [delivered, setDelivered] = useState(() => {
    const d = {};
    (loot.members||[]).forEach(m => { d[m.id] = m.delivered || false; });
    return d;
  });

  function toggleDelivered(memberId) {
    const updated = { ...delivered, [memberId]: !delivered[memberId] };
    setDelivered(updated);
    const updatedLoot = {
      ...loot,
      members: (loot.members||[]).map(m => m.id === memberId ? {...m, delivered: updated[memberId]} : m),
    };
    onUpdate(updatedLoot);
  }

  function handleEditSave(newLoot) {
    onUpdate(newLoot);
    setEditing(false);
  }

  if (editing) return (
    <LootDistributionModal mission={mission} initialLoot={loot} onSave={handleEditSave} onSkip={()=>setEditing(false)}/>
  );

  const memberCount    = loot.members?.length || 0;
  const deliveredCount = (loot.members||[]).filter(m => delivered[m.id]).length;
  const pendingCount   = memberCount - deliveredCount;
  const savedDistribution = Array.isArray(loot.distribution)
    ? loot.distribution
    : calculateLootDistribution(loot.items || [], loot.members || []);
  const savedDistributionMode = normalizeLootMode(loot);

  // ── Calcular status de atribuição de cada item ──
  function itemAssignmentStatus(item) {
    if (!memberCount) return 'no-members'; // sem tripulantes cadastrados
    if (item.assignMode === 'equal' || item.assignMode === 'split' || item.assignMode === 'percentage') return 'assigned'; // divisões calculadas
    // manual: verificar se alguém tem valor > 0
    const totalAssigned = Object.values(item.assignments||{}).reduce((a,v)=>a+(v||0),0);
    if (totalAssigned === 0) return 'unassigned';
    if (totalAssigned < item.qty) return 'partial';
    return 'assigned';
  }

  const unassignedItems = (loot.items||[]).filter(i => itemAssignmentStatus(i) === 'unassigned');
  const partialItems    = (loot.items||[]).filter(i => itemAssignmentStatus(i) === 'partial');
  const hasWarnings     = unassignedItems.length > 0 || partialItems.length > 0;

  return (
    <div style={{marginBottom:8,background:'rgba(52,211,153,0.04)',border:'1px solid rgba(52,211,153,0.2)',borderRadius:8,overflow:'hidden'}}>

      {/* ── Header ── */}
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'8px 12px',borderBottom:'1px solid rgba(52,211,153,0.1)'}}>
        <div style={{display:'flex',alignItems:'center',gap:7,flexWrap:'wrap'}}>
          <Gift size={11} style={{color:'var(--accent-green)'}}/>
          <span style={{fontSize:10,fontWeight:700,color:'var(--accent-green)',textTransform:'uppercase',letterSpacing:'0.08em'}}>Distribuição de Loot</span>
          <span style={{fontSize:9,padding:'1px 6px',borderRadius:5,background:savedDistributionMode==='equal'?'rgba(52,211,153,0.1)':savedDistributionMode==='percentage'?'rgba(56,189,248,0.1)':'rgba(167,139,250,0.12)',color:savedDistributionMode==='equal'?'var(--accent-green)':savedDistributionMode==='percentage'?'var(--accent-primary)':'var(--accent-purple)',border:'1px solid var(--border-subtle)',fontWeight:700}}>{savedDistributionMode==='equal'?'POR IGUAL':savedDistributionMode==='percentage'?'PORCENTUAL':'MANUAL LIVRE'}</span>
          {memberCount > 0 && deliveredCount === memberCount && (
            <span style={{fontSize:10,padding:'1px 6px',borderRadius:8,background:'rgba(52,211,153,0.15)',color:'var(--accent-green)',border:'1px solid rgba(52,211,153,0.3)',fontWeight:700}}>✓ Tudo entregue</span>
          )}
          {pendingCount > 0 && (
            <span style={{fontSize:10,padding:'1px 6px',borderRadius:8,background:'rgba(251,146,60,0.15)',color:'var(--accent-gold)',border:'1px solid rgba(251,146,60,0.35)',fontWeight:700}}>
              ⏳ {pendingCount} pendente{pendingCount!==1?'s':''}
            </span>
          )}
          {hasWarnings && (
            <span style={{fontSize:10,padding:'1px 6px',borderRadius:8,background:'rgba(251,113,133,0.12)',color:'var(--accent-red)',border:'1px solid rgba(251,113,133,0.3)',fontWeight:700}}>
              ⚠ {unassignedItems.length + partialItems.length} item{(unassignedItems.length+partialItems.length)!==1?'s':''} sem atribuição
            </span>
          )}
        </div>
        <button onClick={()=>setEditing(true)} style={{display:'flex',alignItems:'center',gap:4,padding:'3px 8px',background:'rgba(56,189,248,0.08)',border:'1px solid var(--border-subtle)',borderRadius:4,color:'var(--accent-primary)',cursor:'pointer',fontSize:10,fontWeight:700,fontFamily:'"Exo 2",sans-serif',textTransform:'uppercase',flexShrink:0}}>
          <Edit3 size={9}/> Editar
        </button>
      </div>

      <div style={{padding:'10px 12px'}}>

        {/* ── Resumo aUEC ── */}
        {loot.totalAuec > 0 && (
          <div style={{display:'flex',gap:14,marginBottom:10,flexWrap:'wrap'}}>
            <span style={{fontSize:11,color:'var(--text-secondary)'}}>
              <span style={{color:'var(--text-muted)'}}>Total: </span>
              <span style={{fontFamily:'Share Tech Mono,monospace',color:'var(--accent-gold)',fontWeight:700}}>{ptMoney(loot.totalAuec)} aUEC</span>
            </span>
            <span style={{fontSize:11,color:'var(--text-secondary)'}}>
              <span style={{color:'var(--text-muted)'}}>{savedDistributionMode === 'equal' ? 'Por pessoa: ' : 'Modo: '}</span>
              <span style={{fontFamily:'Share Tech Mono,monospace',color:'var(--accent-green)',fontWeight:700}}>{savedDistributionMode === 'equal' ? `${ptMoney(loot.perPersonAuec)} aUEC` : savedDistributionMode === 'percentage' ? 'percentual' : 'manual livre'}</span>
            </span>
          </div>
        )}

        {/* ── Itens com destaque visual de status ── */}
        {loot.items?.length > 0 && (
          <div style={{marginBottom:memberCount>0?10:0}}>
            <div style={{fontSize:9,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.08em',marginBottom:6}}>Itens</div>
            <div style={{display:'flex',flexDirection:'column',gap:4}}>
              {loot.items.map((item, i) => {
                const status = itemAssignmentStatus(item);
                const isUnassigned = status === 'unassigned';
                const isPartial    = status === 'partial';
                const hasIssue     = isUnassigned || isPartial;

                // Cor e estilo baseado no status de atribuição
                const borderColor  = isUnassigned ? 'rgba(251,113,133,0.5)'
                                   : isPartial    ? 'rgba(251,146,60,0.5)'
                                   : 'var(--border-subtle)';
                const bgColor      = isUnassigned ? 'rgba(251,113,133,0.06)'
                                   : isPartial    ? 'rgba(251,146,60,0.06)'
                                   : 'rgba(255,255,255,0.02)';
                const badgeColor   = isUnassigned ? {bg:'rgba(251,113,133,0.12)',text:'var(--accent-red)',  border:'rgba(251,113,133,0.35)', label:'Não atribuído'}
                                   : isPartial    ? {bg:'rgba(251,146,60,0.12)', text:'var(--accent-gold)', border:'rgba(251,146,60,0.35)',  label:'Parcial'}
                                   : null;

                // Calcular atribuição manual total para mostrar resto
                const totalAssigned = status==='manual' ? 0 : Object.values(item.assignments||{}).reduce((a,v)=>a+(v||0),0);
                const resto = item.qty - totalAssigned;

                return (
                  <div key={i} style={{
                    padding:'7px 10px',borderRadius:6,
                    background: bgColor,
                    border: `1px solid ${borderColor}`,
                    display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:8,
                    transition:'border-color 0.2s',
                  }}>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
                        {hasIssue && <AlertTriangle size={11} style={{color: isUnassigned?'var(--accent-red)':'var(--accent-gold)',flexShrink:0}}/>}
                        <span style={{fontSize:12,fontWeight:700,color: hasIssue ? (isUnassigned?'var(--accent-red)':'var(--accent-gold)') : 'var(--text-primary)'}}>
                          {item.name}
                        </span>
                        {item.quality && (
                          <span style={{fontSize:10,padding:'1px 7px',borderRadius:4,background:'rgba(255,200,0,0.1)',color:'var(--accent-gold)',border:'1px solid rgba(255,200,0,0.3)',fontWeight:700}}>
                            ★ {item.quality}
                          </span>
                        )}
                        {badgeColor && (
                          <span style={{fontSize:9,padding:'1px 6px',borderRadius:4,background:badgeColor.bg,color:badgeColor.text,border:`1px solid ${badgeColor.border}`,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.05em'}}>
                            {badgeColor.label}
                          </span>
                        )}
                      </div>
                      {/* Detalhe de atribuição por pessoa (modo manual) */}
                      {item.assignMode==='manual' && memberCount > 0 && (
                        <div style={{display:'flex',flexWrap:'wrap',gap:4,marginTop:4}}>
                          {(loot.members||[]).map(m => {
                            const val = (item.assignments||{})[m.id] || 0;
                            return val > 0 ? (
                              <span key={m.id} style={{fontSize:10,padding:'1px 6px',borderRadius:4,background:'rgba(56,189,248,0.08)',border:'1px solid rgba(56,189,248,0.15)',color:'var(--text-secondary)'}}>
                                {m.name}: <span style={{fontFamily:'Share Tech Mono,monospace',color:'var(--accent-primary)'}}>{item.type==='auec'?`${ptMoney(val)} aUEC`:`${val} un.`}</span>
                              </span>
                            ) : null;
                          })}
                          {isPartial && resto > 0 && (
                            <span style={{fontSize:10,padding:'1px 6px',borderRadius:4,background:'rgba(251,146,60,0.08)',border:'1px solid rgba(251,146,60,0.2)',color:'var(--accent-gold)'}}>
                              sem dono: {item.type==='auec'?`${ptMoney(resto)} aUEC`:`${resto} un.`}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div style={{textAlign:'right',flexShrink:0}}>
                      <span style={{fontFamily:'Share Tech Mono,monospace',fontSize:12,color: hasIssue ? (isUnassigned?'var(--accent-red)':'var(--accent-gold)') : 'var(--accent-gold)',fontWeight:700}}>
                        {item.type==='auec' ? `${ptMoney(item.qty)} aUEC` : `${item.qty} un.`}
                      </span>
                      {(item.assignMode==='equal' || item.assignMode==='split' || item.assignMode==='percentage') && memberCount > 0 && (
                        <div style={{fontSize:10,color:'var(--text-muted)',marginTop:1}}>
                          {item.assignMode==='percentage' ? 'Distribuído por porcentagem' : `÷${memberCount} = ${item.type==='auec' ? `${ptMoney(Math.floor(item.qty/memberCount))} aUEC` : `${Math.floor(item.qty/memberCount)} un.`} /pessoa`}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Tripulantes com destaque de não entregue ── */}
        {memberCount > 0 && (
          <div>
            <div style={{fontSize:9,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.08em',marginBottom:6}}>
              Tripulantes · {deliveredCount}/{memberCount} entregues
            </div>
            <div style={{display:'flex',flexDirection:'column',gap:4}}>
              {loot.members.map(m => {
                const isDelivered = delivered[m.id] || false;

                // O que esta pessoa recebe
                const recebeItems = (loot.items||[]).map(item => {
                  if (item.assignMode==='equal' || item.assignMode==='split' || item.assignMode==='percentage') {
                    const v = item.assignments?.[m.id] !== undefined
                      ? Number(item.assignments[m.id]) || 0
                      : Math.floor((item.qty||0)/(memberCount||1));
                    return v > 0 ? (item.type==='auec' ? `${ptMoney(v)} aUEC` : `${v}× ${item.name}`) : null;
                  } else {
                    const v = (item.assignments||{})[m.id] || 0;
                    return v > 0 ? (item.type==='auec' ? `${ptMoney(v)} aUEC` : `${v}× ${item.name}`) : null;
                  }
                }).filter(Boolean);

                const nothingToDeliver = recebeItems.length === 0;

                return (
                  <div key={m.id} style={{
                    display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,
                    padding:'7px 10px',borderRadius:6,
                    background: isDelivered
                      ? 'rgba(52,211,153,0.05)'
                      : nothingToDeliver
                      ? 'rgba(255,255,255,0.02)'
                      : 'rgba(251,146,60,0.05)',
                    border: `1px solid ${
                      isDelivered       ? 'rgba(52,211,153,0.25)'
                      : nothingToDeliver? 'var(--border-subtle)'
                      : 'rgba(251,146,60,0.4)'}`,
                    transition:'all 0.2s',
                  }}>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{display:'flex',alignItems:'center',gap:6}}>
                        {isDelivered
                          ? <CheckCircle2 size={13} style={{color:'var(--accent-green)',flexShrink:0}}/>
                          : nothingToDeliver
                          ? <div style={{width:13,height:13,borderRadius:'50%',border:'1px solid var(--border-normal)',flexShrink:0}}/>
                          : <div style={{width:13,height:13,borderRadius:'50%',border:'2px solid var(--accent-gold)',flexShrink:0,animation:'pulse 1.5s infinite'}}/>
                        }
                        <span style={{
                          fontSize:12,fontWeight:700,
                          color: isDelivered ? 'var(--text-muted)'
                               : nothingToDeliver ? 'var(--text-secondary)'
                               : 'var(--text-primary)',
                          textDecoration: isDelivered ? 'line-through' : 'none',
                        }}>
                          {m.name}
                        </span>
                        {!isDelivered && !nothingToDeliver && (
                          <span style={{fontSize:9,padding:'1px 5px',borderRadius:4,background:'rgba(251,146,60,0.12)',color:'var(--accent-gold)',border:'1px solid rgba(251,146,60,0.3)',fontWeight:700}}>PENDENTE</span>
                        )}
                      </div>
                      {(() => {
                        const memberResult = savedDistribution.find(result => String(result.id) === String(m.id));
                        const memberIndex = (loot.members || []).findIndex(member => String(member.id) === String(m.id));
                        const percentage = savedDistributionMode === 'percentage'
                          ? Number(m.loot_share_pct) || 0
                          : (equalLootPercentages(memberCount)[memberIndex] || 0);
                        const participationLabel = savedDistributionMode === 'manual'
                          ? `Manual · ${ptMoney(memberResult?.totalAuec || 0)} aUEC`
                          : `${percentage.toFixed(2)}% · ${ptMoney(memberResult?.totalAuec || 0)} aUEC`;
                        return memberResult && (memberResult.totalAuec > 0 || percentage > 0 || savedDistributionMode === 'manual') ? (
                          <div style={{fontSize:10,color:'var(--accent-green)',marginTop:3,marginLeft:19,fontFamily:'Share Tech Mono,monospace'}}>
                            Participação: {participationLabel}
                          </div>
                        ) : null;
                      })()}
                      {recebeItems.length > 0 && (
                        <div style={{fontSize:10,marginTop:3,marginLeft:19,display:'flex',flexWrap:'wrap',gap:4}}>
                          {recebeItems.map((r,ri) => (
                            <span key={ri} style={{
                              padding:'1px 6px',borderRadius:4,
                              background: isDelivered ? 'rgba(52,211,153,0.06)' : 'rgba(255,255,255,0.05)',
                              border: `1px solid ${isDelivered?'rgba(52,211,153,0.15)':'var(--border-subtle)'}`,
                              color: isDelivered ? 'var(--text-muted)' : 'var(--text-secondary)',
                              fontFamily:'Share Tech Mono,monospace',
                              textDecoration: isDelivered ? 'line-through' : 'none',
                            }}>{r}</span>
                          ))}
                        </div>
                      )}
                      {nothingToDeliver && !isDelivered && (
                        <div style={{fontSize:10,color:'var(--text-muted)',marginTop:2,marginLeft:19}}>nenhum item atribuído</div>
                      )}
                    </div>

                    {!nothingToDeliver && (
                      <button onClick={()=>toggleDelivered(m.id)} style={{
                        display:'flex',alignItems:'center',gap:4,
                        padding:'5px 10px',borderRadius:5,cursor:'pointer',
                        fontFamily:'"Exo 2",sans-serif',fontSize:10,fontWeight:700,textTransform:'uppercase',
                        background: isDelivered ? 'rgba(52,211,153,0.1)' : 'rgba(251,146,60,0.1)',
                        border: `1px solid ${isDelivered ? 'rgba(52,211,153,0.3)' : 'rgba(251,146,60,0.4)'}`,
                        color: isDelivered ? 'var(--accent-green)' : 'var(--accent-gold)',
                        flexShrink:0,
                      }}>
                        {isDelivered
                          ? <><CheckCircle2 size={9}/> Entregue</>
                          : <>⏳ Marcar Entregue</>
                        }
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {deliveredCount === memberCount && memberCount > 0 && (
              <div style={{marginTop:8,fontSize:11,color:'var(--accent-green)',textAlign:'center',padding:'5px',background:'rgba(52,211,153,0.06)',borderRadius:5,border:'1px solid rgba(52,211,153,0.15)',display:'flex',alignItems:'center',justifyContent:'center',gap:5}}>
                <CheckCircle2 size={12}/> Tudo entregue para todos os tripulantes
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function autoEventIso(value) {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp).toISOString() : new Date().toISOString();
}

function inferAutomaticMissionType(event, missionCatalog) {
  const types = getMissionAdminOptions('types', '', missionCatalog).map(option => option.name);
  const text = `${event?.debugName || ''} ${event?.generator || ''}`.toLowerCase();
  const aliases = [
    ['bounty', 'Bounty Hunt'], ['delivery', 'Delivery'], ['cargo', 'Carga Run'], ['mining', 'Mining'],
    ['salvage', 'Salvage'], ['escort', 'Escort'], ['investigation', 'Investigation'], ['pvp', 'PVP'],
    ['assault', 'Base Assault'], ['drug', 'Drug Run'], ['mercenary', 'Mercenary'], ['blockade', 'Blockade Run'],
  ];
  const alias = aliases.find(([needle]) => text.includes(needle));
  if (alias && types.includes(alias[1])) return alias[1];
  return types.find(type => type.toLowerCase() === 'outro') || types[0] || 'Outro';
}

function automaticMissionFromEvent(event, missionCatalog) {
  const title = String(event?.debugName || event?.missionDebugName || 'Missão detectada no Game.log').trim();
  const startTs = event?.startTs || event?.ts || Date.now();
  const isComplete = event?.type === 'mission_complete';
  const status = isComplete ? 'Completed' : event?.type === 'mission_ended' ? (event.completion === 'Abandon' ? 'Abandoned' : 'Failed') : 'Active';
  return {
    id: `auto-${event?.guid || event?.eventId || Date.now()}`,
    title,
    type: inferAutomaticMissionType(event, missionCatalog),
    faction: '',
    system: '',
    location: '',
    difficulty: 'Médio',
    status,
    reward: 0,
    reputation_gain: 0,
    crew_needed: 1,
    notes: 'Registrada automaticamente a partir do Game.log do Star Citizen.',
    bug_description: '',
    created_at: autoEventIso(startTs),
    completed_at: status === 'Active' ? null : autoEventIso(event?.endTs || event?.ts),
    wallet_out_at: null,
    objectives: [],
    timer_elapsed: Number(event?.durationSec) > 0 ? Number(event.durationSec) * 1000 : 0,
    scrip_type: null,
    scrip_qty: 0,
    scrip_dispatched: false,
    scrip_dispatch_error: '',
    secure_drive_enabled: false,
    secure_drive_qty: 0,
    secure_drive_dispatched: false,
    secure_drive_status: null,
    secure_drive_dispatch_error: '',
    auto: true,
    source: 'game_log',
    watcher_guid: event?.guid || null,
    contract_definition_id: event?.contractDefinitionId || null,
    external_generator: event?.generator || null,
    auto_started_at: autoEventIso(startTs),
    auto_ended_at: status === 'Active' ? null : autoEventIso(event?.endTs || event?.ts),
    duration_sec: Number(event?.durationSec) || 0,
    auto_blueprints: [],
    auto_last_reason: event?.reason || '',
  };
}

function upsertAutomaticMission(missions, event, missionCatalog) {
  if (!event || event.type === 'session_reset') return missions;
  const guid = event.guid || event.missionGuid;
  const index = guid ? missions.findIndex(mission => mission.auto === true && String(mission.watcher_guid || '') === String(guid)) : -1;
  if (event.type === 'blueprint_received') {
    if (index < 0) return missions;
    const current = missions[index];
    const blueprintKey = String(event.eventId || `${event.productName}:${event.ts}`);
    const blueprints = Array.isArray(current.auto_blueprints) ? current.auto_blueprints : [];
    if (blueprints.some(item => String(item.eventId || '') === blueprintKey)) return missions;
    const next = { ...current, auto_blueprints: [...blueprints, { ...event, auto: true, eventId: blueprintKey }] };
    return missions.map((mission, position) => position === index ? next : mission);
  }

  const base = index >= 0 ? missions[index] : automaticMissionFromEvent(event, missionCatalog);
  const next = { ...base, auto: true, source: 'game_log', watcher_guid: guid || base.watcher_guid };
  if (event.debugName) next.title = event.debugName;
  if (event.generator) next.external_generator = event.generator;
  if (event.contractDefinitionId) next.contract_definition_id = event.contractDefinitionId;
  if (event.startTs) {
    next.auto_started_at = autoEventIso(event.startTs);
    if (index < 0 || !base.created_at) next.created_at = autoEventIso(event.startTs);
  }
  if (event.type === 'mission_start') {
    if (next.status !== 'Completed' && next.status !== 'Failed' && next.status !== 'Abandoned') next.status = 'Active';
  }
  if (event.type === 'mission_complete' || event.type === 'mission_ended') {
    next.status = event.type === 'mission_complete' ? 'Completed' : event.completion === 'Abandon' ? 'Abandoned' : 'Failed';
    next.completed_at = autoEventIso(event.endTs || event.ts);
    next.auto_ended_at = autoEventIso(event.endTs || event.ts);
    next.duration_sec = Number(event.durationSec) || next.duration_sec || 0;
    next.timer_elapsed = next.duration_sec * 1000;
    next.auto_last_reason = event.reason || event.completionLabel || '';
    if (event.type === 'mission_ended' && isMissionScripFailureStatus(next.status)) next = markMissionScripFailed(next, event.reason || event.completionLabel || 'Missão não concluída.').mission || next;
  }
  if (index < 0) return [next, ...missions];
  return missions.map((mission, position) => position === index ? next : mission);
}

// ── Mission Card ──────────────────────────────────────────────────────────────
function MissionCard({ mission, onEdit, onDelete, onStatusChange, onClockUpdate, onLootUpdate, onRewardQuickSave, onOpenDetails, onOpenLoot }) {
  const [expanded,setExpandired]=useState(false);
  const [quickRewardOpen,setQuickRewardOpen]=useState(false);
  const [quickReward,setQuickReward]=useState('');
  const [delConf,setDelConf]=useState(false);
  const initialStartedAt = missionTimerStartMs(mission.timer_started_at);
  const [running,setRunning]=useState(Boolean(mission.timer_running && initialStartedAt));
  const [localElapsed,setLocalElapsed]=useState(() => getMissionTimerElapsed(mission));
  const startRef=useRef(initialStartedAt);
  const tickRef=useRef(null);
  const TipoIcon=TYPE_ICONS[mission.type]||Crosshair;
  const rewardPending = hasPendingAutoReward(mission);
  const statusSurface = STATUS_SURFACES[mission.status] || { background:'var(--bg-card)', border:'var(--border-subtle)' };
  const scripStatus = getMissionScripStatus(mission);
  const secureDriveStatus = getMissionRewardStatus(mission, 'secure_drive');

  function startClock() {
    const startedMission = startMissionTimer({ ...mission, timer_elapsed: localElapsed });
    startRef.current = missionTimerStartMs(startedMission.timer_started_at);
    setRunning(true);
    onClockUpdate(mission.id, startedMission);
  }
  function stopClock()  {
    const stoppedMission = stopMissionTimer({
      ...mission,
      timer_running: true,
      timer_started_at: startRef.current ? new Date(startRef.current).toISOString() : mission.timer_started_at,
      timer_elapsed: localElapsed,
    });
    setRunning(false);
    setLocalElapsed(stoppedMission.timer_elapsed);
    startRef.current = null;
    onClockUpdate(mission.id, stoppedMission);
  }
  function saveQuickReward(event) {
    event.preventDefault();
    event.stopPropagation();
    const reward = Math.abs(Number(String(quickReward).replace(',', '.')) || 0);
    if (reward <= 0 || !onRewardQuickSave) return;
    onRewardQuickSave(mission.id, reward);
    setQuickRewardOpen(false);
    setQuickReward('');
  }
  useEffect(() => {
    if (!running) {
      setLocalElapsed(Number(mission.timer_elapsed) || 0);
      return undefined;
    }
    if (!startRef.current) startRef.current = missionTimerStartMs(mission.timer_started_at);
    const updateElapsed = () => setLocalElapsed(getMissionTimerElapsed({
      ...mission,
      timer_running: true,
      timer_started_at: startRef.current || mission.timer_started_at,
      timer_elapsed: Number(mission.timer_elapsed) || 0,
    }));
    updateElapsed();
    tickRef.current = setInterval(updateElapsed, 1000);
    return () => clearInterval(tickRef.current);
  }, [mission.id, mission.timer_started_at, mission.timer_elapsed, running]);

  const objsDone=(mission.objectives||[]).filter(o=>o.done).length;
  const objsTotal=(mission.objectives||[]).length;

  return (
    <div className="mission-card-responsive" style={{
      background: rewardPending ? 'rgba(251,191,36,0.055)' : statusSurface.background,
      border:`1px solid ${rewardPending ? 'rgba(251,191,36,0.35)' : statusSurface.border}`,
      borderRadius:8,overflow:'hidden',marginBottom:6,
    }}>
      <div style={{display:'flex',alignItems:'center',gap:10,padding:'10px 13px',cursor:'pointer'}} onClick={()=>onOpenDetails ? onOpenDetails(mission) : setExpandired(!expanded)}>
        <TipoIcon size={15} style={{color:DIFF_COLORS[mission.difficulty]||'var(--text-muted)',flexShrink:0}}/>
        <div style={{flex:1,minWidth:0}}>
          <div style={{display:'flex',alignItems:'center',gap:7,flexWrap:'wrap',marginBottom:2}}>
            <span style={{fontFamily:'"Exo 2",sans-serif',fontSize:13,fontWeight:700,color:'var(--text-primary)'}}>{mission.title}</span>
            <span style={{fontSize:9,fontWeight:700,padding:'1px 6px',borderRadius:3,background:`${STATUS_COLORS[mission.status]||'var(--text-muted)'}18`,color:STATUS_COLORS[mission.status]||'var(--text-muted)',border:`1px solid ${STATUS_COLORS[mission.status]||'var(--text-muted)'}33`}}>
              {mission.status==='Bugged'?'🐛 BUGGED':mission.status}
            </span>
            <span style={{fontSize:10,color:DIFF_COLORS[mission.difficulty],fontWeight:600}}>{mission.difficulty}</span>
            {mission.loot&&<span style={{fontSize:9,padding:'1px 5px',borderRadius:3,background:'rgba(52,211,153,0.1)',color:'var(--accent-green)',border:'1px solid rgba(52,211,153,0.25)'}}>🎁 Loot</span>}
            {mission.auto&&<span className="mission-auto-badge"><Tag size={9}/> AUTO</span>}
            {scripStatus&&<span style={{fontSize:9,fontWeight:700,padding:'1px 6px',borderRadius:3,background:scripStatus==='credited'?'rgba(52,211,153,0.12)':scripStatus==='failed'?'rgba(239,68,68,0.12)':'rgba(251,191,36,0.12)',color:scripStatus==='credited'?'#34d399':scripStatus==='failed'?'#ef4444':'#fbbf24',border:`1px solid ${scripStatus==='credited'?'rgba(52,211,153,0.3)':scripStatus==='failed'?'rgba(239,68,68,0.3)':'rgba(251,191,36,0.3)'}`}}><Star size={9} style={{verticalAlign:'-1px'}}/> {scripTypeToName(mission.scrip_type)} ×{Number(mission.scrip_qty)} · {missionScripStatusLabel(scripStatus)}</span>}
            {secureDriveStatus&&<span style={{fontSize:9,fontWeight:700,padding:'1px 6px',borderRadius:3,background:secureDriveStatus==='credited'?'rgba(52,211,153,0.12)':secureDriveStatus==='failed'?'rgba(239,68,68,0.12)':'rgba(56,189,248,0.12)',color:secureDriveStatus==='credited'?'#34d399':secureDriveStatus==='failed'?'#ef4444':'#38bdf8',border:`1px solid ${secureDriveStatus==='credited'?'rgba(52,211,153,0.3)':secureDriveStatus==='failed'?'rgba(239,68,68,0.3)':'rgba(56,189,248,0.3)'}`}}><Package size={9} style={{verticalAlign:'-1px'}}/> ASD Secure Drive ×{Number(mission.secure_drive_qty)} · {secureDriveStatus==='credited'?'CREDITADO':secureDriveStatus==='failed'?'FALHA':'PENDENTE'}</span>}
            {rewardPending&&<span className="mission-reward-pending-badge"><DollarSign size={9}/> AUEC PENDENTE</span>}
          </div>
          <div style={{display:'flex',gap:10,fontSize:10,color:'var(--text-muted)',flexWrap:'wrap'}}>
            <span>{mission.type}</span>
            {mission.faction&&<span style={{display:'flex',alignItems:'center',gap:2}}><Users size={9}/>{mission.faction}</span>}
            {mission.location&&<span style={{display:'flex',alignItems:'center',gap:2}}><MapPin size={9}/>{mission.location}</span>}
            {missionAccessCost(mission)>0&&<span style={{display:'flex',alignItems:'center',gap:2,color:'var(--accent-red)'}}>💳 -{ptMoney(missionAccessCost(mission))} aUEC</span>}
            {objsTotal>0&&<span style={{color:objsDone===objsTotal?'var(--accent-green)':'var(--accent-primary)'}}>{objsDone}/{objsTotal} obj.</span>}
            {localElapsed>0&&<span style={{display:'flex',alignItems:'center',gap:2,color:'var(--accent-gold)'}}><Clock size={9}/>{fmtDuration(localElapsed)}</span>}
          </div>
        </div>
        <div style={{display:'flex',flexDirection:'column',alignItems:'flex-end',gap:3,flexShrink:0}}>
          {rewardPending&&<>
            <button className="mission-reward-pending-action" onClick={e=>{e.stopPropagation();setQuickRewardOpen(value=>!value);}} title="Preencher recompensa aUEC"> <DollarSign size={11}/> Preencher aUEC</button>
            {quickRewardOpen&&<form className="mission-reward-quick-form" onSubmit={saveQuickReward} onClick={e=>e.stopPropagation()}>
              <input autoFocus type="number" min="0" step="1" value={quickReward} onChange={e=>setQuickReward(e.target.value)} placeholder="Valor" aria-label="Recompensa em aUEC"/>
              <span>aUEC</span>
              <button type="submit" title="Salvar recompensa"><Check size={11}/></button>
              <button type="button" title="Cancelar" onClick={()=>{setQuickRewardOpen(false);setQuickReward('');}}><X size={11}/></button>
            </form>}
          </>}
          {Math.abs(Number(mission.reward)||0)>0&&(
            <div style={{textAlign:'right'}}>
              <div style={{fontFamily:'Share Tech Mono,monospace',fontSize:12,color:(isWalletOut(mission)||Number(mission.reward)<0)?'var(--accent-red)':'var(--accent-gold)'}}>{isWalletOut(mission)||Number(mission.reward)<0?'-':''}{ptMoney(Math.abs(Number(mission.reward)||0))} aUEC</div>
              {isWalletOut(mission) ? <div style={{fontSize:9,color:'var(--accent-red)',textTransform:'uppercase'}}>saiu da carteira</div> : Number(mission.reward)<0 ? <div style={{fontSize:9,color:'var(--accent-red)',textTransform:'uppercase'}}>custo de acesso</div> : mission.crew_needed>1&&<div style={{fontFamily:'Share Tech Mono,monospace',fontSize:10,color:'var(--text-muted)'}}>÷{mission.crew_needed} = {ptMoney(Math.floor(mission.reward/mission.crew_needed))}/p</div>}
            </div>
          )}
          <div style={{display:'flex',gap:4}} onClick={e=>e.stopPropagation()}>
            {mission.status==='Active'&&(
              <button type="button" title={running?'Parar cronômetro':'Iniciar cronômetro manual'} onClick={running?stopClock:startClock} style={{display:'flex',alignItems:'center',gap:3,padding:'3px 7px',borderRadius:4,border:`1px solid ${running?'rgba(251,113,133,0.4)':'rgba(52,211,153,0.3)'}`,background:running?'rgba(251,113,133,0.08)':'rgba(52,211,153,0.08)',color:running?'var(--accent-red)':'var(--accent-green)',cursor:'pointer',fontSize:10,fontWeight:700}}>
                {running?<><Square size={9}/> PARAR</>:<><Play size={9}/> CRONOMETRAR</>}
              </button>
            )}
            <select style={{padding:'2px 18px 2px 5px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:4,color:STATUS_COLORS[mission.status]||'var(--text-muted)',fontFamily:'"Exo 2",sans-serif',fontSize:10,outline:'none',cursor:'pointer',appearance:'none',WebkitAppearance:'none',backgroundImage:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='9' height='9' viewBox='0 0 24 24' fill='none' stroke='%237a90b0' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",backgroundRepeat:'no-repeat',backgroundPosition:'right 3px center'}}
              value={mission.status} onChange={e=>{e.stopPropagation();onStatusChange(mission.id,e.target.value);}}>
              {STATUSES.map(s=><option key={s}>{s}</option>)}
            </select>
            <button type="button" title="Abrir distribuição de loot" onClick={e=>{e.stopPropagation();onOpenLoot?.(mission);}} style={{width:24,height:24,borderRadius:4,border:'1px solid rgba(52,211,153,0.3)',background:'rgba(52,211,153,0.08)',color:'var(--accent-green)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}><Gift size={11}/></button>
            <button type="button" title="Editar missão" onClick={e=>{e.stopPropagation();onEdit(mission);}} style={{width:24,height:24,borderRadius:4,border:'1px solid var(--border-normal)',background:'rgba(56,189,248,0.08)',color:'var(--accent-primary)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}><Edit3 size={10}/></button>
            {delConf?(
              <div style={{display:'flex',gap:3,alignItems:'center'}} onClick={e=>e.stopPropagation()}>
                <button onClick={()=>onDelete(mission.id)} style={{padding:'2px 6px',background:'rgba(251,113,133,0.15)',border:'1px solid rgba(251,113,133,0.4)',borderRadius:3,color:'var(--accent-red)',cursor:'pointer',fontSize:10,fontWeight:700}}>Sim</button>
                <button onClick={()=>setDelConf(false)} style={{padding:'2px 6px',background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:3,color:'var(--text-secondary)',cursor:'pointer',fontSize:10}}>Não</button>
              </div>
            ):(
              <button onClick={e=>{e.stopPropagation();setDelConf(true);}} style={{width:24,height:24,borderRadius:4,border:'1px solid rgba(251,113,133,0.2)',background:'rgba(251,113,133,0.08)',color:'var(--accent-red)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}><Trash2 size={10}/></button>
            )}
            <button className="mission-inline-toggle" type="button" title={expanded?'Ocultar resumo rápido':'Mostrar resumo rápido'} aria-label={expanded?'Ocultar resumo rápido':'Mostrar resumo rápido'} onClick={e=>{e.stopPropagation();setExpandired(value=>!value);}}>{expanded?<ChevronUp size={13}/>:<ChevronDown size={13}/>}</button>
          </div>
        </div>
      </div>
      {expanded&&(
        <div style={{padding:'8px 38px 12px',borderTop:'1px solid var(--border-subtle)',background:'rgba(0,0,0,0.1)'}}>
          {mission.auto&&<div style={{marginBottom:8,padding:'7px 10px',background:'rgba(251,191,36,0.06)',border:'1px solid rgba(251,191,36,0.18)',borderRadius:5,fontSize:10,color:'var(--text-secondary)'}}><div style={{display:'flex',gap:10,flexWrap:'wrap'}}><span><strong style={{color:'var(--accent-gold)'}}>AUTO</strong> · origem Game.log</span>{mission.external_generator&&<span>gerador: {mission.external_generator}</span>}{mission.watcher_guid&&<span>GUID: {mission.watcher_guid}</span>}{mission.duration_sec>0&&<span>duração: {fmtDuration(mission.duration_sec*1000)}</span>}{mission.reputation_label&&<span style={{color:'var(--accent-primary)'}}>{mission.reputation_label}</span>}{Number(mission.reward)!==0&&<span style={{color:Number(mission.reward)<0?'var(--accent-red)':'var(--accent-gold)'}}>{Number(mission.reward)<0?'-':''}{ptMoney(Math.abs(Number(mission.reward)))} aUEC</span>}{mission.auto_reward_source==='historical'&&<span style={{color:'var(--accent-primary)'}}>valor reaproveitado do histórico</span>}</div>{Number(mission.reward)===0&&<div style={{marginTop:4,color:'var(--text-muted)'}}>Valor aUEC não informado no Game.log; a recompensa monetária pode ser preenchida manualmente.</div>}{mission.auto_last_reason&&<div style={{marginTop:4,color:'var(--text-muted)'}}>Motivo: {mission.auto_last_reason}</div>}{mission.auto_blueprints?.length>0&&<div style={{marginTop:4,color:'var(--accent-gold)'}}>Blueprints detectados: {mission.auto_blueprints.map(item=>item.productName).filter(Boolean).join(', ')}</div>}</div>}
          {scripStatus&&<div style={{marginBottom:8,padding:'7px 10px',background:scripStatus==='credited'?'rgba(52,211,153,0.06)':scripStatus==='failed'?'rgba(239,68,68,0.06)':'rgba(251,191,36,0.06)',border:`1px solid ${scripStatus==='credited'?'rgba(52,211,153,0.25)':scripStatus==='failed'?'rgba(239,68,68,0.25)':'rgba(251,191,36,0.25)'}`,borderRadius:5,fontSize:10,color:'var(--text-secondary)',display:'flex',alignItems:'center',gap:7,flexWrap:'wrap'}}><Star size={12} style={{color:scripStatus==='credited'?'#34d399':scripStatus==='failed'?'#ef4444':'#fbbf24'}}/><strong style={{color:scripStatus==='credited'?'#34d399':scripStatus==='failed'?'#ef4444':'#fbbf24'}}>{scripTypeToName(mission.scrip_type)} ×{Number(mission.scrip_qty)}</strong><span>· {scripStatus==='credited'?'creditado no Inventário padrão':scripStatus==='failed'?'falha: missão não concluída':'aguardando conclusão com sucesso'}</span>{mission.scrip_failure_reason&&<span style={{color:'#ef4444'}}>· {mission.scrip_failure_reason}</span>}{mission.scrip_dispatch_error&&<span style={{color:'var(--accent-red)'}}>· {mission.scrip_dispatch_error}</span>}</div>}
          {mission.bug_description&&<div style={{marginBottom:8,padding:'6px 10px',background:'rgba(225,112,85,0.08)',border:'1px solid rgba(225,112,85,0.2)',borderRadius:5,fontSize:11,color:'#e17055'}}>🐛 {mission.bug_description}</div>}
          {mission.objectives?.length>0&&(
            <div style={{marginBottom:8}}>
              <div style={{fontSize:10,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.1em',marginBottom:5}}>Objetivos</div>
              {mission.objectives.map((obj,i)=>(
                <div key={i} style={{display:'flex',alignItems:'center',gap:6,padding:'3px 0',fontSize:12}}>
                  {obj.done?<CheckCircle2 size={12} style={{color:'var(--accent-green)',flexShrink:0}}/>:<div style={{width:12,height:12,borderRadius:'50%',border:'1px solid var(--text-muted)',flexShrink:0}}/>}
                  <span style={{color:obj.done?'var(--text-muted)':'var(--text-secondary)',textDecoration:obj.done?'line-through':'none'}}>{obj.text}</span>
                </div>
              ))}
            </div>
          )}
          {/* Loot Distribution Display */}
          {mission.loot&&(
            <LootPanel loot={mission.loot} missionId={mission.id} mission={mission} onUpdate={onLootUpdate}/>
          )}
          {mission.notes&&<div style={{fontSize:12,color:'var(--text-secondary)',lineHeight:1.5,marginBottom:6,padding:'6px 8px',background:'rgba(255,255,255,0.03)',borderRadius:5,border:'1px solid var(--border-subtle)'}}>{mission.notes}</div>}
          <div style={{display:'flex',gap:12,fontSize:10,color:'var(--text-muted)',flexWrap:'wrap',marginTop:4}}>
            {mission.completed_at&&<span>Concluída: {fmtHora(mission.completed_at)}</span>}
            {localElapsed>0&&<span>Tempo: {fmtDuration(localElapsed)}</span>}
            {mission.reputation_gain>0&&<span>+{mission.reputation_gain} rep.</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function MissionDetailsModal({ mission, onClose, onEdit }) {
  if (!mission) return null;
  const objects = mission.objectives || [];
  const doneObjects = objects.filter(item => item.done).length;
  const rawReward = Number(mission.reward) || 0;
  const reward = Math.abs(rawReward);
  const accessCost = missionAccessCost(mission);
  const auto = mission.auto === true;
  const isOut = isWalletOut(mission);
  const isCost = isOut || rawReward < 0;
  const scripStatus = getMissionScripStatus(mission);
  const secureDriveStatus = getMissionRewardStatus(mission, 'secure_drive');
  const lootMembers = mission.loot?.members || [];
  return (
    <div className="mission-modal-overlay" role="dialog" aria-modal="true" aria-label="Detalhes da missão" onMouseDown={onClose}>
      <div className="mission-detail-dialog" onMouseDown={event => event.stopPropagation()}>
        <div className="mission-detail-header">
          <div className="mission-detail-heading">
            <span className="mission-detail-icon"><Crosshair size={18}/></span>
            <div>
              <div className="mission-detail-kicker">DETALHES DA MISSÃO</div>
              <h2>{mission.title || 'Missão sem título'}</h2>
              <div className="mission-detail-subtitle">{mission.type || 'Outro'}{mission.faction ? ` · ${mission.faction}` : ''}{mission.system ? ` · ${mission.system}` : ''}</div>
            </div>
          </div>
          <button className="mission-detail-close" type="button" onClick={onClose} aria-label="Fechar detalhes"><X size={16}/></button>
        </div>
        <div className="mission-detail-chip-row">
          <span className="mission-detail-chip" style={{'--chip-color': STATUS_COLORS[mission.status] || 'var(--text-muted)'}}>{mission.status}</span>
          <span className="mission-detail-chip" style={{'--chip-color': DIFF_COLORS[mission.difficulty] || 'var(--text-muted)'}}>{mission.difficulty || '—'}</span>
          {auto && <span className="mission-auto-badge"><Tag size={9}/> AUTO</span>}
          {hasPendingAutoReward(mission) && <span className="mission-reward-pending-badge"><DollarSign size={9}/> AUEC PENDENTE</span>}
        </div>
        <div className="mission-detail-grid">
          <div className="mission-detail-stat"><span>{isCost ? 'Custo de acesso' : 'Recompensa'}</span><strong className={isCost ? 'danger' : 'gold'}>{reward > 0 ? `${isCost ? '-' : ''}${ptMoney(reward)} aUEC` : 'Não preenchida'}</strong></div>
          {!isCost && accessCost > 0 && <div className="mission-detail-stat"><span>Taxa paga para iniciar</span><strong className="danger">-{ptMoney(accessCost)} aUEC</strong></div>}
          <div className="mission-detail-stat"><span>Localização</span><strong>{mission.location || 'Não informada'}</strong></div>
          <div className="mission-detail-stat"><span>Tripulação</span><strong>{mission.crew_needed || 1} jogador(es)</strong></div>
          <div className="mission-detail-stat"><span>Tempo registrado</span><strong>{mission.timer_elapsed > 0 ? fmtDuration(mission.timer_elapsed) : 'Não cronometrado'}</strong></div>
          <div className="mission-detail-stat"><span>Reputação</span><strong>{mission.reputation_label || (mission.reputation_gain ? `+${mission.reputation_gain} Rep` : '—')}</strong></div>
          <div className="mission-detail-stat"><span>Objetivos</span><strong>{objects.length > 0 ? `${doneObjects}/${objects.length} concluídos` : 'Nenhum objetivo'}</strong></div>
          <div className="mission-detail-stat"><span>Scrip da missão</span><strong style={{color:scripStatus==='credited'?'#34d399':scripStatus==='failed'?'#ef4444':scripStatus==='pending'?'#fbbf24':'var(--text-primary)'}}>{scripStatus ? `${scripTypeToName(mission.scrip_type)} ×${Number(mission.scrip_qty)} · ${missionScripStatusLabel(scripStatus)}` : 'Não configurado'}</strong></div>
        </div>
        {auto && <div className="mission-detail-callout mission-detail-callout-auto"><Tag size={14}/><div><strong>Registro automático</strong><span>{mission.reputation_label || 'Dados capturados do Game.log.'}{mission.watcher_guid ? ` GUID: ${mission.watcher_guid}.` : ''}</span>{mission.auto_blueprints?.length > 0 && <span>Blueprints: {mission.auto_blueprints.map(item => item.productName).filter(Boolean).join(', ')}</span>}</div></div>}
        {objects.length > 0 && <div className="mission-detail-section"><div className="mission-detail-section-title">OBJETIVOS <span>{doneObjects}/{objects.length}</span></div><div className="mission-detail-objectives">{objects.map((item, index) => <div key={`${item.text}-${index}`} className={item.done ? 'done' : ''}>{item.done ? <CheckCircle2 size={13}/> : <span className="mission-detail-object-dot"/>}<span>{item.text}</span></div>)}</div></div>}
        {mission.notes && <div className="mission-detail-section"><div className="mission-detail-section-title">NOTAS</div><p className="mission-detail-notes">{mission.notes}</p></div>}
        {mission.bug_description && <div className="mission-detail-callout mission-detail-callout-bug"><Bug size={14}/><div><strong>Descrição do bug</strong><span>{mission.bug_description}</span></div></div>}
        {mission.loot && <div className="mission-detail-callout mission-detail-callout-loot"><Gift size={14}/><div><strong>Loot distribuído</strong><span>{lootMembers.length} participante(s) · {lootMembers.filter(member => member.delivered).length} entrega(s) confirmada(s)</span></div></div>}
        <div className="mission-detail-footer"><span>{mission.completed_at ? `Concluída em ${fmtHora(mission.completed_at)}` : mission.created_at ? `Registrada em ${fmtHora(mission.created_at)}` : 'Registro local'}</span><div><button className="mission-detail-secondary" type="button" onClick={onClose}>Fechar</button><button className="mission-detail-primary" type="button" onClick={() => onEdit(mission)}><Edit3 size={13}/> Editar missão</button></div></div>
      </div>
    </div>
  );
}

// ── Day Summary Card ──────────────────────────────────────────────────────────
function DaySummary({ date, missions, losses, compact=false }) {
  const earned  = missions.reduce((a,m)=>a+earnedAmount(m),0);
  const walletOut = missions.reduce((a,m)=>a+walletOutAmount(m),0);
  const accessCosts = missions.reduce((a,m)=>a+missionAccessCost(m),0);
  const failed  = missions.filter(m=>m.status==='Failed').reduce((a,m)=>a+(Number(m.reward)||0),0);
  const bugged  = missions.filter(m=>m.status==='Bugged').reduce((a,m)=>a+(Number(m.reward)||0),0);
  const lost    = losses.filter(l=>l.date===date).reduce((a,l)=>a+(Number(l.amount)||0),0);
  const net     = earned - walletOut - accessCosts - lost;
  const total   = missions.length;
  const done    = missions.filter(m=>m.status==='Completed').length;
  const active  = missions.filter(m=>m.status==='Active').length;
  const isGood  = net >= 0;

  if (compact) return (
    <div style={{display:'flex',alignItems:'center',gap:10,padding:'8px 12px',background:'var(--bg-panel)',borderRadius:7,border:'1px solid var(--border-subtle)',marginBottom:10}}>
      <div style={{flex:1}}>
        <div style={{fontFamily:'Michroma,sans-serif',fontSize:11,fontWeight:700,color:'var(--text-primary)',letterSpacing:'0.04em'}}>{ptData(date)}</div>
        <div style={{fontSize:10,color:'var(--text-muted)',marginTop:1}}>{total} missões · {done} concluídas{active>0?` · ${active} ativas`:''}</div>
      </div>
      <div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap',justifyContent:'flex-end'}}>
        {earned>0&&<span style={{fontSize:11,color:'var(--accent-green)',fontFamily:'Share Tech Mono,monospace'}}>+{ptMoney(earned)}</span>}
        {failed>0&&<span style={{fontSize:11,color:'var(--accent-red)',fontFamily:'Share Tech Mono,monospace'}}>❌ {ptMoney(failed)}</span>}
        {bugged>0&&<span style={{fontSize:11,color:'#e17055',fontFamily:'Share Tech Mono,monospace'}}>🐛 {ptMoney(bugged)}</span>}
        {walletOut>0&&<span style={{fontSize:11,color:'var(--accent-red)',fontFamily:'Share Tech Mono,monospace'}}>💳 -{ptMoney(walletOut)}</span>}
        {accessCosts>0&&<span style={{fontSize:11,color:'var(--accent-red)',fontFamily:'Share Tech Mono,monospace'}}>🔑 -{ptMoney(accessCosts)}</span>}
        {lost>0&&<span style={{fontSize:11,color:'var(--accent-red)',fontFamily:'Share Tech Mono,monospace'}}>💸 -{ptMoney(lost)}</span>}
        <span style={{fontFamily:'Michroma,sans-serif',fontSize:12,fontWeight:800,color:isGood?'var(--accent-green)':'var(--accent-red)'}}>
          NET {isGood?'+':''}{ptMoney(net)}
        </span>
      </div>
    </div>
  );

  return (
    <div style={{background:'var(--bg-panel)',borderRadius:8,border:'1px solid var(--border-subtle)',padding:'12px 14px',marginBottom:12}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8}}>
        <div style={{display:'flex',alignItems:'center',gap:8}}>
          <Calendar size={13} style={{color:'var(--accent-primary)'}}/>
          <span style={{fontFamily:'Michroma,sans-serif',fontSize:12,fontWeight:700,color:'var(--text-primary)',letterSpacing:'0.04em'}}>{ptData(date)}</span>
        </div>
        <div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}>
          <span style={{fontSize:11,color:'var(--text-muted)'}}>{total} missão(ões)</span>
          {earned>0&&<span style={{fontSize:11,color:'var(--accent-green)',fontFamily:'Share Tech Mono,monospace',fontWeight:700}}>+{ptMoney(earned)} aUEC</span>}
          {failed>0&&<span style={{fontSize:11,color:'var(--accent-red)',fontFamily:'Share Tech Mono,monospace'}}>❌ -{ptMoney(failed)}</span>}
          {bugged>0&&<span style={{fontSize:11,color:'#e17055',fontFamily:'Share Tech Mono,monospace'}}>🐛 -{ptMoney(bugged)}</span>}
          {walletOut>0&&<span style={{fontSize:11,color:'var(--accent-red)',fontFamily:'Share Tech Mono,monospace'}}>💳 -{ptMoney(walletOut)}</span>}
          {lost>0&&<span style={{fontSize:11,color:'var(--accent-red)',fontFamily:'Share Tech Mono,monospace'}}>💸 -{ptMoney(lost)}</span>}
          <span style={{fontFamily:'Michroma,sans-serif',fontSize:13,fontWeight:800,color:isGood?'var(--accent-green)':'var(--accent-red)',marginLeft:4}}>
            NET: {isGood?'+':''}{ptMoney(net)} aUEC
          </span>
        </div>
      </div>
    </div>
  );
}

// ── Bar chart ─────────────────────────────────────────────────────────────────
function BarChart({ data, valueKey, labelKey, color='var(--accent-primary)', height=100, prefix='', suffix='', noDataMsg='Sem dados' }) {
  if (!data||data.length===0) return <div style={{height,display:'flex',alignItems:'center',justifyContent:'center',color:'var(--text-muted)',fontSize:12}}>{noDataMsg}</div>;
  const maxVal=Math.max(...data.map(d=>Math.abs(d[valueKey]||0)),1);
  return (
    <div style={{height,display:'flex',alignItems:'flex-end',gap:3,padding:'0 4px'}}>
      {data.map((d,i)=>{
        const v=d[valueKey]||0;
        const pct=Math.abs(v)/maxVal;
        const barH=Math.max(pct*(height-24),2);
        const isNeg=v<0;
        return (
          <div key={i} style={{flex:1,display:'flex',flexDirection:'column',alignItems:'center',gap:1}}>
            <div title={`${d.title || d[labelKey] || 'Registro'} · ${prefix}${ptMoney(Math.abs(v))}${suffix}`} style={{width:'100%',height:barH,borderRadius:'3px 3px 0 0',background:isNeg?'var(--accent-red)':color,transition:'height 0.3s',minHeight:2,boxShadow:isNeg?'0 0 5px rgba(251,113,133,0.3)':`0 0 5px ${color}44`}}/>
            <div style={{fontSize:8,color:'var(--text-muted)',textAlign:'center',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',maxWidth:'100%'}}>{String(d[labelKey]||'').slice(0,8)}</div>
          </div>
        );
      })}
    </div>
  );
}

// ── Donut stat ────────────────────────────────────────────────────────────────
function DonutStat({ value, total, label, color }) {
  const pct=total>0?(value/total)*100:0;
  const r=26,circ=2*Math.PI*r,defset=circ*(1-pct/100);
  return (
    <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:4}}>
      <svg width={64} height={64} viewBox="0 0 64 64">
        <circle cx={32} cy={32} r={r} fill="none" stroke="var(--border-subtle)" strokeWidth={6}/>
        <circle cx={32} cy={32} r={r} fill="none" stroke={color} strokeWidth={6}
          strokeDasharray={circ} strokeDashoffset={defset}
          strokeLinecap="round" transform="rotate(-90 32 32)" style={{transition:'stroke-dashoffset 0.6s ease'}}/>
        <text x={32} y={36} textAnchor="middle" fill="var(--text-primary)" fontSize={13} fontWeight={700} fontFamily="Michroma,sans-serif">{value}</text>
      </svg>
      <div style={{fontSize:10,color:'var(--text-muted)',textAlign:'center',fontWeight:600,textTransform:'uppercase',letterSpacing:'0.06em'}}>{label}</div>
    </div>
  );
}

// ── Daily Loss Panel ──────────────────────────────────────────────────────────
function DailyLossPanel({ losses, onAdd, onRemove, targetDate }) {
  const [amount,setQuantidade]=useState('');
  const [amtDisplay,setAmtDisplay]=useState('');
  const [note,setNote]=useState('');
  const [open,setAbrir]=useState(false);
  const [delConf,setDelConf]=useState(null);
  const dayLosses=losses.filter(l=>l.date===targetDate);
  const IS={padding:'7px 10px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:13,outline:'none'};
  return (
    <div style={{background:'var(--bg-card)',border:'1px solid rgba(251,113,133,0.2)',borderRadius:8,marginBottom:12}}>
      <button onClick={()=>setAbrir(!open)} style={{width:'100%',display:'flex',alignItems:'center',justifyContent:'space-between',padding:'10px 14px',background:'none',border:'none',cursor:'pointer',color:'var(--text-primary)'}}>
        <div style={{display:'flex',alignItems:'center',gap:8}}>
          <TrendingDown size={14} style={{color:'var(--accent-red)'}}/>
          <span style={{fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.08em'}}>💸 Perdas do Dia</span>
          {dayLosses.length>0&&<span style={{fontSize:10,background:'rgba(251,113,133,0.1)',border:'1px solid rgba(251,113,133,0.2)',borderRadius:10,padding:'1px 7px',color:'var(--accent-red)',fontWeight:700}}>{dayLosses.length} · -{ptMoney(dayLosses.reduce((a,l)=>a+l.amount,0))} aUEC</span>}
        </div>
        {open?<ChevronUp size={13} style={{color:'var(--text-muted)'}}/>:<ChevronDown size={13} style={{color:'var(--text-muted)'}}/>}
      </button>
      {open&&(
        <div style={{padding:'0 14px 12px'}}>
          <div style={{fontSize:11,color:'var(--text-muted)',marginBottom:8,lineHeight:1.5}}>Perdas <strong style={{color:'var(--accent-red)'}}>não relacionadas a missões</strong> — compras, mortes, investimentos perdidos.</div>
          <div style={{display:'flex',gap:7,marginBottom:10,flexWrap:'wrap'}}>
            <input style={{...IS,width:130}} type="text" inputMode="numeric" value={amtDisplay}
              onChange={e=>{setAmtDisplay(e.target.value);setQuantidade(parseMoney(e.target.value));}}
              onBlur={()=>setAmtDisplay(amount>0?ptMoney(amount):'')}
              placeholder="ex: 500.000"/>
            <input style={{...IS,flex:1,minWidth:120}} value={note} onChange={e=>setNote(e.target.value)} placeholder="O que perdeu? Ex: Perdi cargo, compra..."/>
            <button onClick={()=>{if(amount>0){onAdd(amount,note,targetDate);setQuantidade(0);setAmtDisplay('');setNote('');}}} style={{display:'flex',alignItems:'center',gap:5,padding:'7px 12px',background:'rgba(251,113,133,0.1)',border:'1px solid rgba(251,113,133,0.3)',borderRadius:5,color:'var(--accent-red)',cursor:'pointer',fontSize:12,fontWeight:700,fontFamily:'"Exo 2",sans-serif',textTransform:'uppercase'}}>
              <Plus size={12}/> Registrar
            </button>
          </div>
          {dayLosses.map(l=>(
            <div key={l.id} style={{display:'flex',alignItems:'center',gap:8,padding:'4px 8px',background:'rgba(251,113,133,0.04)',border:'1px solid rgba(251,113,133,0.1)',borderRadius:5,marginBottom:3}}>
              <span style={{fontFamily:'Share Tech Mono,monospace',fontSize:11,color:'var(--accent-red)',fontWeight:700,flexShrink:0}}>{ptMoney(l.amount)} aUEC</span>
              <span style={{flex:1,fontSize:11,color:'var(--text-secondary)'}}>{l.note||'—'}</span>
              {delConf===l.id?(
                <div style={{display:'flex',gap:4}}>
                  <button onClick={()=>{onRemove(l.id);setDelConf(null);}} style={{padding:'2px 6px',background:'rgba(251,113,133,0.15)',border:'1px solid rgba(251,113,133,0.4)',borderRadius:3,color:'var(--accent-red)',cursor:'pointer',fontSize:10,fontWeight:700}}>Sim</button>
                  <button onClick={()=>setDelConf(null)} style={{padding:'2px 6px',background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:3,color:'var(--text-secondary)',cursor:'pointer',fontSize:10}}>Não</button>
                </div>
              ):(
                <button onClick={()=>setDelConf(l.id)} style={{width:20,height:20,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(251,113,133,0.08)',border:'1px solid rgba(251,113,133,0.2)',borderRadius:3,color:'var(--accent-red)',cursor:'pointer'}}><Trash2 size={10}/></button>
              )}
            </div>
          ))}
          {dayLosses.length===0&&<div style={{fontSize:11,color:'var(--text-muted)',textAlign:'center',padding:'6px 0'}}>Nenhuma perda registrada para hoje</div>}
        </div>
      )}
    </div>
  );
}

// ── Painel de Seleção Múltipla ────────────────────────────────────────────────
function SelectionSummaryPanel({ selected, missions, onClear }) {
  const sel = missions.filter(m => selected.has(m.id));
  if (sel.length === 0) return null;

  const totalReward    = sel.reduce((a,m) => a+earnedAmount(m), 0);
  const totalWalletOut = sel.reduce((a,m) => a+walletOutAmount(m), 0);
  const totalAccessCosts = sel.reduce((a,m) => a+missionAccessCost(m), 0);
  const totalTime      = sel.reduce((a,m) => a+(m.timer_elapsed||0), 0);
  const completedN     = sel.filter(m=>m.status==='Completed').length;
  const failedN        = sel.filter(m=>m.status==='Failed').length;
  const buggedN        = sel.filter(m=>m.status==='Bugged').length;
  const activeN        = sel.filter(m=>m.status==='Active').length;

  // Contagem por tipo
  const byType = sel.reduce((acc,m) => { acc[m.type]=(acc[m.type]||0)+1; return acc; }, {});
  const topTypes = Object.entries(byType).sort((a,b)=>b[1]-a[1]);

  // Recompensa apenas de concluídas
  const earnedCompleted = sel.filter(m=>m.status==='Completed').reduce((a,m)=>a+(m.reward||0),0);

  return (
    <div style={{
      background:'var(--bg-card)',
      border:'1px solid rgba(56,189,248,0.35)',
      borderRadius:10,
      padding:'14px 16px',
      marginBottom:12,
      boxShadow:'0 0 20px rgba(56,189,248,0.08)',
    }}>
      {/* Header */}
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:12}}>
        <div style={{display:'flex',alignItems:'center',gap:8}}>
          <div style={{width:7,height:7,borderRadius:'50%',background:'var(--accent-primary)',boxShadow:'0 0 6px var(--accent-primary)'}}/>
          <span style={{fontFamily:'Michroma,sans-serif',fontSize:12,fontWeight:700,color:'var(--accent-primary)',letterSpacing:'0.06em'}}>
            {sel.length} MISSÃO{sel.length!==1?'S':''} SELECIONADA{sel.length!==1?'S':''}
          </span>
        </div>
        <button onClick={onClear} style={{display:'flex',alignItems:'center',gap:4,padding:'3px 9px',background:'rgba(255,255,255,0.04)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-muted)',cursor:'pointer',fontSize:10,fontWeight:700,fontFamily:'"Exo 2",sans-serif',textTransform:'uppercase'}}>
          <X size={10}/> Limpar
        </button>
      </div>

      {/* Métricas principais */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(5,1fr)',gap:8,marginBottom:12}}>
        {[
          { label:'Recompensa Total', value:`${ptMoney(totalReward)} aUEC`, color:'var(--accent-gold)', sub: completedN > 0 ? `${ptMoney(earnedCompleted)} concluídas` : null },
          { label:'Saídas da Carteira', value:`-${ptMoney(totalWalletOut + totalAccessCosts)} aUEC`, color:'var(--accent-red)', sub: totalWalletOut + totalAccessCosts > 0 ? 'pagamentos e custos' : null },
          { label:'Tempo Total',      value: totalTime > 0 ? fmtDuration(totalTime) : '—',        color:'var(--accent-primary)', sub: totalTime>0&&sel.length>1 ? `~${fmtDuration(Math.round(totalTime/sel.length))}/missão` : null },
          { label:'Concluídas',       value: completedN,  color:'var(--accent-green)',  sub: sel.length > 0 ? `${Math.round(completedN/sel.length*100)}% taxa` : null },
          { label:'Falhas + Bugs',    value: failedN + buggedN, color: failedN+buggedN>0?'var(--accent-red)':'var(--text-muted)', sub: activeN > 0 ? `${activeN} ativa${activeN!==1?'s':''}` : null },
        ].map(({label,value,color,sub}) => (
          <div key={label} style={{background:'rgba(255,255,255,0.03)',border:'1px solid var(--border-subtle)',borderRadius:7,padding:'9px 11px',textAlign:'center'}}>
            <div style={{fontFamily:'Michroma,sans-serif',fontSize:15,fontWeight:800,color,marginBottom:2}}>{value}</div>
            <div style={{fontSize:9,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.06em'}}>{label}</div>
            {sub && <div style={{fontSize:9,color:'var(--text-muted)',marginTop:2,fontStyle:'italic'}}>{sub}</div>}
          </div>
        ))}
      </div>

      {/* Distribuição por tipo */}
      {topTypes.length > 0 && (
        <div>
          <div style={{fontSize:9,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.08em',marginBottom:6}}>Por Tipo de Missão</div>
          <div style={{display:'flex',flexWrap:'wrap',gap:5}}>
            {topTypes.map(([type, count]) => {
              const Icon = TYPE_ICONS[type] || Crosshair;
              const typeReward = sel.filter(m=>m.type===type&&m.status==='Completed').reduce((a,m)=>a+(m.reward||0),0);
              return (
                <div key={type} style={{display:'flex',alignItems:'center',gap:5,padding:'4px 10px',background:'rgba(56,189,248,0.06)',border:'1px solid rgba(56,189,248,0.15)',borderRadius:20,fontSize:11}}>
                  <Icon size={10} style={{color:'var(--accent-primary)'}}/>
                  <span style={{fontWeight:700,color:'var(--text-primary)'}}>{type}</span>
                  <span style={{color:'var(--text-muted)'}}>×{count}</span>
                  {typeReward > 0 && <span style={{fontFamily:'Share Tech Mono,monospace',color:'var(--accent-gold)',fontSize:10}}>· {ptMoney(typeReward)} aUEC</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Modal de reaproveitar missão ──────────────────────────────────────────────
function ReuseModal({ missions, onSelect, onDelete, onClose, missionTypes }) {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterFaction, setFilterFaction] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [expandedKey, setExpandedKey] = useState(null);
  const [sortMode, setSortMode] = useState('count');
  const [delConf, setDelConf] = useState(null); // id da missão aguardando confirmação de delete

  const IS = {width:'100%',padding:'8px 10px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:13,outline:'none'};
  const SS = {...IS,appearance:'none',WebkitAppearance:'none',backgroundImage:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%237a90b0' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",backgroundRepeat:'no-repeat',backgroundPosition:'right 7px center',paddingRight:26};

  // Agrupar por identidade da missão, preservando todas as execuções individuais.
  // Identificadores técnicos são usados quando disponíveis para não misturar
  // contratos diferentes que compartilham o mesmo título.
  const groups = useMemo(() => {
    return groupRecurringMissions(missions).sort((a,b) => b.count - a.count);
  }, [missions]);

  const filtered = useMemo(() => {
    return groups.filter(g => {
      const matchSearch = !search.trim() ||
        g.title?.toLowerCase().includes(search.toLowerCase()) ||
        g.faction?.toLowerCase().includes(search.toLowerCase()) ||
        g.type?.toLowerCase().includes(search.toLowerCase());
      const matchType = filterType === 'all' || g.type === filterType;
      const matchFaction = filterFaction === 'all' || g.faction === filterFaction;
      const matchStatus = filterStatus === 'all'
        || (filterStatus === 'active' && g.activeCount > 0)
        || (filterStatus === 'completed' && g.completedCount > 0)
        || (filterStatus === 'other' && g.completedCount === 0 && g.activeCount === 0);
      return matchSearch && matchType && matchFaction && matchStatus;
    });
  }, [groups, search, filterType, filterFaction, filterStatus]);

  const factions = useMemo(() => [...new Set(groups.map(group => group.faction).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })), [groups]);

  const sortedFiltered = useMemo(() => [...filtered].sort((a, b) => {
    if (sortMode === 'reward') return (Number(b.best.reward) || 0) - (Number(a.best.reward) || 0);
    if (sortMode === 'average') return (Number(b.averageReward) || 0) - (Number(a.averageReward) || 0);
    if (sortMode === 'recent') return (Date.parse(b.latest?.created_at || '') || 0) - (Date.parse(a.latest?.created_at || '') || 0);
    if (sortMode === 'title') return String(a.title || '').localeCompare(String(b.title || ''), 'pt-BR', { sensitivity: 'base' });
    return b.count - a.count || String(a.title || '').localeCompare(String(b.title || ''), 'pt-BR', { sensitivity: 'base' });
  }), [filtered, sortMode]);

  return (
    <div className="mission-modal-overlay mission-reuse-overlay" role="dialog" aria-modal="true" aria-label="Reaproveitar missão" onMouseDown={onClose}>
      <div className="mission-reuse-dialog" onMouseDown={event => event.stopPropagation()}>

        {/* Header */}
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:6}}>
          <div style={{display:'flex',alignItems:'center',gap:8}}>
            <RefreshCw size={15} style={{color:'var(--accent-primary)'}}/>
            <span style={{fontFamily:'Michroma,sans-serif',fontSize:13,fontWeight:700,color:'var(--accent-primary)',letterSpacing:'0.06em'}}>REAPROVEITAR MISSÃO</span>
          </div>
          <button onClick={onClose} style={{background:'none',border:'none',cursor:'pointer',color:'var(--text-muted)'}}><X size={15}/></button>
        </div>
        <div className="mission-reuse-description">
          Missões recorrentes agrupadas pela identidade do contrato. Cada execução continua preservada; identificadores técnicos evitam misturar contratos diferentes com o mesmo título.
        </div>

        {/* Filtros */}
        <div className="mission-reuse-filters" style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) 150px 150px 150px',gap:8,marginBottom:8}}>
          <div style={{position:'relative'}}>
            <Search size={12} style={{position:'absolute',left:9,top:'50%',transform:'translateY(-50%)',color:'var(--text-muted)',pointerEvents:'none'}}/>
            <input style={{...IS,paddingLeft:28}} placeholder="Buscar por título, facção, tipo..." value={search} onChange={e=>setSearch(e.target.value)}/>
          </div>
          <select style={SS} value={filterType} onChange={e=>setFilterType(e.target.value)}>
            <option value="all">Todos os tipos</option>
            {missionTypes.map(option=><option key={option.id} value={option.name}>{option.name}</option>)}
          </select>
          <select style={SS} value={filterFaction} onChange={e=>setFilterFaction(e.target.value)} aria-label="Filtrar por facção">
            <option value="all">Todas as facções</option>
            {factions.map(faction=><option key={faction} value={faction}>{faction}</option>)}
          </select>
          <select style={SS} value={filterStatus} onChange={e=>setFilterStatus(e.target.value)} aria-label="Filtrar por status">
            <option value="all">Todos os status</option>
            <option value="active">Com missão ativa</option>
            <option value="completed">Com concluída</option>
            <option value="other">Somente outros status</option>
          </select>
        </div>
        <div style={{display:'flex',justifyContent:'flex-end',marginBottom:12}}>
          <select style={SS} value={sortMode} onChange={e=>setSortMode(e.target.value)} aria-label="Ordenar templates">
            <option value="count">Mais usadas</option>
            <option value="reward">Maior recompensa</option>
            <option value="average">Maior média concluída</option>
            <option value="recent">Mais recentes</option>
            <option value="title">Título A-Z</option>
          </select>
        </div>
        <div className="mission-reuse-summary"><strong>{sortedFiltered.length}</strong> grupo{sortedFiltered.length!==1?'s':''} recorrente{sortedFiltered.length!==1?'s':''} de <strong>{missions.length}</strong> execuções <span>· {groups.reduce((sum, group) => sum + group.variants.length, 0)} variações · {groups.reduce((sum, group) => sum + group.completedCount, 0)} concluídas</span></div>

        {/* Lista agrupada */}
        <div className="mission-reuse-list" style={{overflowY:'auto',flex:1}}>
          {sortedFiltered.length === 0 ? (
            <div style={{textAlign:'center',padding:'30px 0',color:'var(--text-muted)',fontSize:12}}>Nenhuma missão encontrada</div>
          ) : (
            sortedFiltered.map(g => {
              const Icon = TYPE_ICONS[g.type] || Crosshair;
              const isExpanded = expandedKey === g.key;
              const hasVariants = g.executions.length > 1;

              return (
                                  <div key={g.key} className="mission-reuse-template-card" style={{marginBottom:5}}>

                  {/* Card principal do grupo */}
                  <div style={{
                    background:'var(--bg-panel)',border:'1px solid var(--border-subtle)',borderRadius:8,
                    overflow:'hidden',transition:'border-color 0.15s',
                  }}>
                    <div style={{display:'flex',alignItems:'center',gap:0}}>
                      {/* Botão principal — usa o representante (maior recompensa) */}
                      <button className="mission-reuse-template-button" onClick={()=>onSelect(g.best)} style={{
                        flex:1,textAlign:'left',padding:'10px 12px',background:'none',border:'none',
                        cursor:'pointer',display:'block',
                      }}
                      onMouseEnter={e=>e.currentTarget.closest('div[style]').style.borderColor='rgba(56,189,248,0.4)'}
                      onMouseLeave={e=>e.currentTarget.closest('div[style]').style.borderColor='var(--border-subtle)'}>
                        <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:3}}>
                          <Icon size={13} style={{color:DIFF_COLORS[g.difficulty]||'var(--text-muted)',flexShrink:0}}/>
                          <span style={{fontFamily:'"Exo 2",sans-serif',fontSize:13,fontWeight:700,color:'var(--text-primary)',flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{g.title}</span>
                          {/* Contador de vezes feita */}
                          <span style={{fontSize:9,padding:'1px 6px',borderRadius:10,background:'rgba(56,189,248,0.1)',border:'1px solid rgba(56,189,248,0.2)',color:'var(--accent-primary)',fontWeight:700,flexShrink:0}}>
                            ×{g.count}
                          </span>
                                                        {g.best.reward>0&&<span style={{fontFamily:'Share Tech Mono,monospace',fontSize:11,color:'var(--accent-gold)',flexShrink:0}}>{ptMoney(g.best.reward)} aUEC</span>}
                              <span className="mission-reuse-use-hint"><RefreshCw size={10}/> Usar</span>

                        </div>
                        <div style={{display:'flex',gap:8,fontSize:10,color:'var(--text-muted)',paddingLeft:21,flexWrap:'wrap'}}>
                          <span>{g.type}</span>
                          {g.faction&&<span>· {g.faction}</span>}
                          {g.system&&<span>· {g.system}</span>}
                          {g.best.location&&<span>· {g.best.location}</span>}
                          <span style={{color:DIFF_COLORS[g.difficulty]||'var(--text-muted)'}}>· {g.difficulty}</span>
                        </div>
                        <div style={{display:'flex',gap:8,fontSize:9,color:'var(--text-muted)',paddingLeft:21,marginTop:4,flexWrap:'wrap'}}>
                          <span>{g.completedCount} concluída{g.completedCount!==1?'s':''}</span>
                          {g.activeCount>0&&<span style={{color:'var(--accent-primary)'}}>{g.activeCount} ativa{g.activeCount!==1?'s':''}</span>}
                          {g.averageReward>0&&<span style={{color:'var(--accent-gold)'}}>média: {ptMoney(g.averageReward)} aUEC</span>}
                          {g.latest?.created_at&&<span>última: {ptShortData(localDateStr(g.latest.created_at))}</span>}
                        </div>
                      </button>

                      {/* Botão expandir variantes (só se tiver mais de uma) */}
                      {hasVariants && (
                        <button
                          onClick={()=>setExpandedKey(isExpanded ? null : g.key)}
                          title={`${g.executions.length} execuções individuais preservadas`}
                          style={{padding:'10px 12px',background:'none',border:'none',borderLeft:'1px solid var(--border-subtle)',cursor:'pointer',color:'var(--text-muted)',display:'flex',alignItems:'center',gap:4,flexShrink:0,fontSize:10,fontFamily:'"Exo 2",sans-serif',fontWeight:700}}>
                          <span style={{fontSize:9,color:'var(--accent-gold)'}}>{g.executions.length} exec.</span>
                          {isExpanded ? <ChevronUp size={12}/> : <ChevronDown size={12}/>}
                        </button>
                      )}
                      {/* Botão deletar grupo inteiro */}
                      <div style={{borderLeft:'1px solid var(--border-subtle)',padding:'0 8px',display:'flex',alignItems:'center'}}>
                        {delConf === g.key ? (
                          <div style={{display:'flex',flexDirection:'column',gap:3,padding:'4px 0'}}>
                            <div style={{fontSize:9,color:'var(--accent-red)',fontWeight:700,whiteSpace:'nowrap'}}>Apagar {g.count} registro{g.count!==1?'s':''}?</div>
                            <div style={{display:'flex',gap:3}}>
                              <button onClick={e=>{e.stopPropagation();
                                // Coletar todos os ids deste grupo e deletar
                                const idsNoGrupo = missions
                                  .filter(m => missionBelongsToGroup(m, g))
                                  .map(m => m.id);
                                idsNoGrupo.forEach(id => onDelete(id));
                                setDelConf(null);
                              }} style={{padding:'2px 6px',background:'rgba(251,113,133,0.2)',border:'1px solid rgba(251,113,133,0.5)',borderRadius:3,color:'var(--accent-red)',cursor:'pointer',fontSize:10,fontWeight:700,fontFamily:'"Exo 2",sans-serif'}}>
                                Sim
                              </button>
                              <button onClick={e=>{e.stopPropagation();setDelConf(null);}} style={{padding:'2px 6px',background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:3,color:'var(--text-secondary)',cursor:'pointer',fontSize:10}}>
                                Não
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button onClick={e=>{e.stopPropagation();setDelConf(g.key);}} title="Apagar todas as missões deste grupo"
                            style={{width:26,height:26,borderRadius:4,border:'1px solid rgba(251,113,133,0.2)',background:'rgba(251,113,133,0.06)',color:'var(--accent-red)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                            <Trash2 size={10}/>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Variantes expandidas */}
                    {isExpanded && hasVariants && (
                      <div style={{borderTop:'1px solid var(--border-subtle)',background:'rgba(0,0,0,0.12)',padding:'6px 8px',display:'flex',flexDirection:'column',gap:4}}>
                        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(112px,1fr))',gap:5,padding:'4px 0 7px'}}>
                          {[
                            { label:'Taxa de conclusão', value:`${Math.round(g.successRate)}%`, color:'var(--accent-green)' },
                            { label:'Recompensa total', value:`${ptMoney(g.totalReward)} aUEC`, color:'var(--accent-gold)' },
                            { label:'Média concluída', value:`${ptMoney(g.averageReward)} aUEC`, color:'var(--accent-gold)' },
                            { label:'Tempo médio', value:g.averageDurationMs > 0 ? fmtDuration(g.averageDurationMs) : '—', color:'var(--accent-primary)' },
                            { label:'Retorno por hora', value:g.rewardPerHour > 0 ? `${ptMoney(g.rewardPerHour)} aUEC/h` : '—', color:'var(--accent-primary)' },
                            { label:'Falhas / abandonos', value:`${g.failedCount} / ${g.abandonedCount}`, color:g.failedCount > 0 ? 'var(--accent-red)' : 'var(--text-muted)' },
                          ].map(stat => (
                            <div key={stat.label} style={{padding:'6px 7px',background:'rgba(255,255,255,0.025)',border:'1px solid var(--border-subtle)',borderRadius:5}}>
                              <div style={{fontSize:8,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.04em'}}>{stat.label}</div>
                              <strong style={{display:'block',fontFamily:'Share Tech Mono,monospace',fontSize:10,color:stat.color,marginTop:2,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{stat.value}</strong>
                            </div>
                          ))}
                        </div>
                        <div style={{fontSize:9,color:'var(--text-muted)',padding:'0 4px 3px'}}>
                          Melhor recompensa: <strong style={{color:'var(--accent-gold)'}}>{g.bestReward > 0 ? `${ptMoney(g.bestReward)} aUEC` : '—'}</strong>
                          {' · '}Menor recompensa: <strong style={{color:'var(--text-secondary)'}}>{g.lowestReward > 0 ? `${ptMoney(g.lowestReward)} aUEC` : '—'}</strong>
                        </div>
                        <div style={{fontSize:9,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.08em',paddingLeft:4,marginBottom:2}}>
                          Execuções individuais preservadas — clique para reutilizar uma execução específica:
                        </div>
                        {g.executions.map((v,i) => (
                          <div key={v.id || `${g.key}-${i}`} style={{display:'flex',alignItems:'center',gap:5}}>
                            <button onClick={()=>onSelect(v)} style={{
                              flex:1,textAlign:'left',padding:'7px 10px',background:'var(--bg-base)',
                              border:'1px solid var(--border-subtle)',borderRadius:6,cursor:'pointer',
                              display:'flex',alignItems:'center',gap:8,
                            }}
                            onMouseEnter={e=>{e.currentTarget.style.borderColor='rgba(52,211,153,0.4)';e.currentTarget.style.background='rgba(52,211,153,0.06)';}}
                            onMouseLeave={e=>{e.currentTarget.style.borderColor='var(--border-subtle)';e.currentTarget.style.background='var(--bg-base)';}}>
                                <span style={{fontSize:10,fontWeight:700,color:'var(--text-muted)',flexShrink:0}}>#{i+1}</span>
                                <div style={{flex:1,minWidth:0}}>
                                <span style={{fontSize:10,color:STATUS_COLORS[v.status] || 'var(--text-muted)',fontWeight:700}}>{v.status || 'Sem status'}</span>
                                {v.location && <span style={{fontSize:11,color:'var(--text-secondary)',marginLeft:8}}>📍 {v.location}</span>}
                                {v.notes && <span style={{fontSize:10,color:'var(--text-muted)',marginLeft:8,fontStyle:'italic'}}>{v.notes.slice(0,40)}{v.notes.length>40?'...':''}</span>}
                              </div>
                              {v.reward>0 && (
                                <span style={{fontFamily:'Share Tech Mono,monospace',fontSize:11,color:'var(--accent-gold)',flexShrink:0,fontWeight:700}}>
                                  {ptMoney(v.reward)} aUEC
                                </span>
                              )}
                              <span style={{fontSize:9,color:'var(--text-muted)',flexShrink:0}}>{ptShortData(v.created_at?.slice(0,10)||'')}</span>
                            </button>
                            {/* Deletar esta variante específica */}
                            {delConf === v.id ? (
                              <div style={{display:'flex',gap:3,flexShrink:0}}>
                                <button onClick={e=>{e.stopPropagation();onDelete(v.id);setDelConf(null);}}
                                  style={{padding:'2px 6px',background:'rgba(251,113,133,0.2)',border:'1px solid rgba(251,113,133,0.5)',borderRadius:3,color:'var(--accent-red)',cursor:'pointer',fontSize:10,fontWeight:700}}>Sim</button>
                                <button onClick={e=>{e.stopPropagation();setDelConf(null);}}
                                  style={{padding:'2px 6px',background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:3,color:'var(--text-secondary)',cursor:'pointer',fontSize:10}}>Não</button>
                              </div>
                            ) : (
                              <button onClick={e=>{e.stopPropagation();setDelConf(v.id);}} title="Apagar esta variante"
                                style={{width:24,height:24,borderRadius:4,border:'1px solid rgba(251,113,133,0.2)',background:'rgba(251,113,133,0.06)',color:'var(--accent-red)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                                <Trash2 size={9}/>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

// ── TAB 1: Today's missions ───────────────────────────────────────────────────
function TodayTab({ missions, losses, onSave, onDelete, onStatusChange, onClockUpdate, onAddLoss, onRemoveLoss, objLibrary, onLootSave, onLootUpdate, onOpenLoot, missionCatalog }) {
  const [showForm,setShowForm]     = useState(false);
  const [editM,setEditM]           = useState(null);
  const [filterStatus,setFilter]   = useState('all');
  const [pendingOnly,setPendingOnly] = useState(false);
  const [showReuse,setShowReuse]   = useState(false);
  const [detailM,setDetailM]       = useState(null);
  const today = todayStr();
  const todayMissions = missions.filter(m=>missionBelongsToDate(m,today));
  const filtered = todayMissions.filter(m => (filterStatus==='all' || m.status===filterStatus) && (!pendingOnly || hasPendingAutoReward(m)));

  function handleSave(m) { onSave(m); setShowForm(false); setEditM(null); }

  function handleStatusChange(id, status) { onStatusChange(id, status); }


  // Reaproveitar missão: preenche o form com dados da missão anterior, limpa campos únicos
  function handleReuse(m) {
    setEditM({
      id: null, // nova missão
      title: m.title,
      type: m.type,
      faction: m.faction,
      system: m.system,
      location: m.location,
      difficulty: m.difficulty,
      status: 'Active',
      reward: m.reward,
      reputation_gain: m.reputation_gain,
      crew_needed: m.crew_needed,
      notes: m.notes,
      bug_description: '',
      created_at: new Date().toISOString(),
      completed_at: null,
      objectives: (m.objectives||[]).map(o=>({text:o.text, done:false})),
      timer_elapsed: 0,
    });
    setShowForm(false);
    setShowReuse(false);
  }


  const SS={padding:'6px 22px 6px 9px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:12,outline:'none',appearance:'none',WebkitAppearance:'none',backgroundImage:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='%237a90b0' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",backgroundRepeat:'no-repeat',backgroundPosition:'right 5px center'};

  return (
    <div>
      {showReuse && (
        <ReuseModal missions={missions} missionTypes={getMissionAdminOptions('types', '', missionCatalog)} onSelect={handleReuse} onDelete={onDelete} onClose={()=>setShowReuse(false)}/>
      )}
      {(showForm||editM)&&(
        <div className="mission-modal-overlay" role="dialog" aria-modal="true" aria-label={editM?.id ? 'Editar missão' : 'Nova missão'} onMouseDown={()=>{setShowForm(false);setEditM(null);}}>
          <div className="mission-editor-dialog" onMouseDown={event=>event.stopPropagation()}>
            <MissionForm initial={editM} onSave={handleSave} onCancelar={()=>{setShowForm(false);setEditM(null);}} objLibrary={objLibrary} missionCatalog={missionCatalog}/>
          </div>
        </div>
      )}
      <MissionDetailsModal mission={detailM} onClose={()=>setDetailM(null)} onEdit={mission=>{setDetailM(null);setEditM(mission);setShowForm(false);}} />
      {todayMissions.length>0&&(
        <DaySummary date={today} missions={todayMissions} losses={losses}/>
      )}
      <DailyLossPanel losses={losses} onAdd={onAddLoss} onRemove={onRemoveLoss} targetDate={today}/>


      {/* Barra de controles */}
      <div className="mission-toolbar-responsive" style={{display:'flex',gap:7,marginBottom:10,alignItems:'center',flexWrap:'wrap'}}>
        {!showForm&&!editM&&(
          <>
            <button onClick={()=>{setShowForm(true);setEditM(null);}} style={{display:'flex',alignItems:'center',gap:6,padding:'8px 14px',background:'rgba(52,211,153,0.1)',border:'1px solid rgba(52,211,153,0.35)',borderRadius:7,color:'var(--accent-green)',fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,letterSpacing:'0.06em',textTransform:'uppercase',cursor:'pointer'}}>
              <Plus size={14}/> Nova Missão
            </button>
            {missions.length > 0 && (
              <button onClick={()=>setShowReuse(true)} style={{display:'flex',alignItems:'center',gap:6,padding:'8px 12px',background:'rgba(56,189,248,0.06)',border:'1px solid rgba(56,189,248,0.25)',borderRadius:7,color:'var(--accent-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,letterSpacing:'0.06em',textTransform:'uppercase',cursor:'pointer'}}>
                <RefreshCw size={13}/> Reaproveitar
              </button>
            )}
          </>
        )}
        <select style={SS} value={filterStatus} onChange={e=>setFilter(e.target.value)}>
          <option value="all">Todos os Status</option>
          {STATUSES.map(s=><option key={s}>{s}</option>)}
        </select>
        <button className={`mission-pending-filter ${pendingOnly?'active':''}`} onClick={()=>setPendingOnly(value=>!value)} title="Mostrar somente missões AUTO sem recompensa aUEC">
          <AlertTriangle size={12}/> AUTO sem aUEC{todayMissions.filter(hasPendingAutoReward).length>0&&<span>{todayMissions.filter(hasPendingAutoReward).length}</span>}
        </button>
        <span style={{marginLeft:'auto',fontFamily:'Share Tech Mono,monospace',fontSize:11,color:'var(--text-muted)'}}>{filtered.length} missão(ões)</span>
      </div>

      {filtered.length===0?(
        <div className="empty-state" style={{paddingTop:30}}>
          <Crosshair size={44} className="empty-state-icon"/>
          <div className="empty-state-title">{todayMissions.length===0?'NENHUMA MISSÃO NESTE DIA':'NENHUM RESULTADO'}</div>
          <div className="empty-state-text">Clique em "Nova Missão" para registrar.</div>
        </div>
      ): (
        <div className="mission-list-responsive">
        {filtered.map(m=>(
          <div key={m.id}>
              <MissionCard mission={m}
                onEdit={m=>{setEditM(m);setShowForm(false);}}
                onDelete={onDelete} onStatusChange={handleStatusChange} onClockUpdate={onClockUpdate}
                onLootUpdate={(loot)=>onLootUpdate(m.id, loot)}
                onOpenLoot={onOpenLoot}
                onRewardQuickSave={(id,reward)=>onSave({...m,reward,auto_reward_status:'manual',auto_reward_source:'manual',auto_reward_filled_at:new Date().toISOString()})}
                onOpenDetails={setDetailM}/>
          </div>
        ))}
        </div>
      )}
    </div>
  );
}

// ── TAB 2: Seletor de Missões ──────────────────────────────────────────────────
function MissionSelectorTab({ missions, onSave, onDelete, onStatusChange, onClockUpdate, onLootUpdate, onOpenLoot, missionCatalog, objLibrary }) {
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [selected, setSelected] = useState(new Set());
  const [filterStatus, setFilterStatus] = useState('all');
  const [detailM, setDetailM] = useState(null);
  const [editM, setEditM] = useState(null);
  const availableDates = useMemo(() => [...new Set(missions.map(m => financialDateStr(m)).filter(Boolean))].sort().reverse(), [missions]);
  const dateMissions = useMemo(() => missions.filter(m => missionBelongsToDate(m, selectedDate)), [missions, selectedDate]);
  const visibleMissions = useMemo(() => dateMissions.filter(m => filterStatus === 'all' || m.status === filterStatus), [dateMissions, filterStatus]);
  const selectedMissions = useMemo(() => missions.filter(m => selected.has(m.id)), [missions, selected]);
  const selectedReward = selectedMissions.reduce((total, mission) => total + earnedAmount(mission), 0);
  const selectedTime = selectedMissions.reduce((total, mission) => total + Math.max(0, Number(mission.timer_elapsed) || 0), 0);
  const selectedCompleted = selectedMissions.filter(m => m.status === 'Completed').length;
  const selectedWithTime = selectedMissions.filter(m => (Number(m.timer_elapsed) || 0) > 0).length;
  const allVisibleSelected = visibleMissions.length > 0 && visibleMissions.every(m => selected.has(m.id));

  function toggleMission(id) {
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function toggleVisibleMissions() {
    setSelected(previous => {
      const next = new Set(previous);
      if (allVisibleSelected) visibleMissions.forEach(m => next.delete(m.id));
      else visibleMissions.forEach(m => next.add(m.id));
      return next;
    });
  }
  function shiftDate(delta) {
    const date = new Date(`${selectedDate}T12:00:00`);
    date.setDate(date.getDate() + delta);
    setSelectedDate(localDateStr(date.toISOString()));
  }

  return (
    <div style={{display:'grid',gridTemplateColumns:'minmax(215px,250px) minmax(0,1fr)',gap:14,minHeight:'100%'}}>
      {editM&&<div className="mission-modal-overlay" role="dialog" aria-modal="true" aria-label="Editar missão" onMouseDown={()=>setEditM(null)}><div className="mission-editor-dialog" onMouseDown={event=>event.stopPropagation()}><MissionForm initial={editM} onSave={mission=>{onSave(mission);setEditM(null);}} onCancelar={()=>setEditM(null)} objLibrary={objLibrary} missionCatalog={missionCatalog}/></div></div>}
      <aside style={{position:'sticky',top:0,alignSelf:'start',background:'var(--bg-card)',border:'1px solid rgba(56,189,248,0.26)',borderRadius:9,padding:12}}>
        <div style={{display:'flex',alignItems:'center',gap:7,marginBottom:10}}><Calendar size={15} style={{color:'var(--accent-primary)'}}/><strong style={{fontSize:11,color:'var(--text-primary)',letterSpacing:'0.06em'}}>CALENDÁRIO</strong></div>
        <input type="date" value={selectedDate} onChange={event=>setSelectedDate(event.target.value)} style={{width:'100%',boxSizing:'border-box',padding:'7px 8px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontFamily:'Share Tech Mono,monospace',fontSize:11}} aria-label="Escolher dia para selecionar missões"/>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:6,marginTop:7}}><button type="button" onClick={()=>shiftDate(-1)} style={{padding:'6px 4px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-secondary)',cursor:'pointer',fontSize:10}}>← Anterior</button><button type="button" onClick={()=>shiftDate(1)} style={{padding:'6px 4px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-secondary)',cursor:'pointer',fontSize:10}}>Próximo →</button></div>
        <button type="button" onClick={()=>setSelectedDate(todayStr())} style={{width:'100%',marginTop:6,padding:'6px 4px',background:'rgba(56,189,248,0.08)',border:'1px solid rgba(56,189,248,0.28)',borderRadius:5,color:'var(--accent-primary)',cursor:'pointer',fontSize:10,fontWeight:700}}>Ir para hoje</button>
        <div style={{marginTop:14,fontSize:9,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.08em'}}>Dias com missões</div>
        <div style={{display:'flex',flexDirection:'column',gap:4,maxHeight:330,overflowY:'auto',marginTop:6}}>{availableDates.length === 0 ? <span style={{fontSize:10,color:'var(--text-muted)'}}>Nenhum registro ainda.</span> : availableDates.map(date=><button type="button" key={date} onClick={()=>setSelectedDate(date)} style={{textAlign:'left',padding:'6px 7px',background:selectedDate===date?'rgba(56,189,248,0.12)':'transparent',border:`1px solid ${selectedDate===date?'rgba(56,189,248,0.45)':'var(--border-subtle)'}`,borderRadius:5,color:selectedDate===date?'var(--accent-primary)':'var(--text-secondary)',cursor:'pointer',fontFamily:'Share Tech Mono,monospace',fontSize:10}}>{date} <span style={{color:'var(--text-muted)'}}>· {missions.filter(m=>missionBelongsToDate(m,date)).length}</span></button>)}</div>
      </aside>
      <section style={{minWidth:0}}>
        <div style={{position:'sticky',top:0,zIndex:2,background:'var(--bg-base)',paddingBottom:10}}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap',marginBottom:8}}><div><div style={{fontFamily:'Michroma,sans-serif',fontSize:13,color:'var(--accent-primary)',letterSpacing:'0.06em'}}>MISSÕES SELECIONADAS</div><div style={{fontSize:10,color:'var(--text-muted)',marginTop:3}}>A seleção permanece ao mudar de dia.</div></div><button type="button" onClick={()=>setSelected(new Set())} disabled={selectedMissions.length===0} style={{padding:'6px 10px',background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-muted)',cursor:selectedMissions.length?'pointer':'not-allowed',fontSize:10}}>Limpar seleção</button></div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(135px,1fr))',gap:7}}>{[{label:'Missões',value:selectedMissions.length,color:'var(--accent-primary)'},{label:'Recompensas',value:`${ptWholeMoney(selectedReward)} aUEC`,color:'var(--accent-gold)'},{label:'Tempo total',value:selectedTime?fmtDuration(selectedTime):'—',color:'var(--accent-green)'},{label:'Concluídas',value:selectedCompleted,color:'var(--accent-green)'}].map(item=><div key={item.label} style={{background:'var(--bg-card)',border:'1px solid var(--border-subtle)',borderRadius:6,padding:'8px 9px'}}><div style={{fontFamily:'Michroma,sans-serif',fontSize:13,fontWeight:800,color:item.color}}>{item.value}</div><div style={{fontSize:9,color:'var(--text-muted)',textTransform:'uppercase',marginTop:2}}>{item.label}</div></div>)}</div>
          <div style={{fontSize:10,color:'var(--text-muted)',marginTop:6}}>Tempo registrado em {selectedWithTime} missão(ões). Recompensas consideram somente missões concluídas.</div>
        </div>
        <div style={{display:'flex',alignItems:'center',gap:7,flexWrap:'wrap',marginBottom:9}}><strong style={{fontSize:11,color:'var(--text-primary)'}}>Dia selecionado: {selectedDate}</strong><select value={filterStatus} onChange={event=>setFilterStatus(event.target.value)} style={{marginLeft:'auto',padding:'5px 23px 5px 7px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontSize:10}}><option value="all">Todos os status</option>{STATUSES.map(status=><option key={status}>{status}</option>)}</select>{visibleMissions.length>0&&<button type="button" onClick={toggleVisibleMissions} style={{padding:'5px 8px',background:allVisibleSelected?'rgba(56,189,248,0.12)':'transparent',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--accent-primary)',cursor:'pointer',fontSize:10}}>{allVisibleSelected?'Desmarcar dia':'Selecionar dia'}</button>}</div>
        {visibleMissions.length===0 ? <div className="empty-state" style={{paddingTop:45}}><Calendar size={42} className="empty-state-icon"/><div className="empty-state-title">NENHUMA MISSÃO NESTE DIA</div><div className="empty-state-text">Escolha outra data no calendário para continuar sua seleção.</div></div> : <div className="mission-list-responsive">{visibleMissions.map(m=><div key={m.id} style={{display:'flex',alignItems:'flex-start',gap:8}}><button type="button" onClick={()=>toggleMission(m.id)} aria-label={selected.has(m.id)?'Remover missão da seleção':'Adicionar missão à seleção'} style={{marginTop:12,flexShrink:0,width:18,height:18,borderRadius:4,border:`2px solid ${selected.has(m.id)?'var(--accent-primary)':'var(--border-normal)'}`,background:selected.has(m.id)?'var(--accent-primary)':'transparent',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>{selected.has(m.id)&&<div style={{width:8,height:8,background:'var(--bg-base)',borderRadius:1}}/>}</button><div style={{flex:1}}><MissionCard mission={m} onEdit={setEditM} onDelete={onDelete} onStatusChange={onStatusChange} onClockUpdate={onClockUpdate} onLootUpdate={loot=>onLootUpdate(m.id,loot)} onOpenLoot={onOpenLoot} onOpenDetails={setDetailM}/></div></div>)}</div>}
        </section>
      <MissionDetailsModal mission={detailM} onClose={()=>setDetailM(null)} onEdit={mission=>{setDetailM(null);setEditM(mission);}} />
    </div>
  );
}
// ── TAB 3: History ────────────────────────────────────────────────────────────
function HistoryTab({ missions, losses, onSave, onDelete, onStatusChange, onClockUpdate, onLootUpdate, onOpenLoot, objLibrary, missionCatalog }) {
  const [editM, setEditM] = useState(null);
  const [detailM, setDetailM] = useState(null);
  const [pendingOnly, setPendingOnly] = useState(false);
  const visibleMissions = useMemo(() => pendingOnly ? missions.filter(hasPendingAutoReward) : missions, [missions, pendingOnly]);
  function handleSaveEdit(m) { onSave(m); setEditM(null); }

  const dates=useMemo(()=>[...new Set(visibleMissions.map(financialDateStr).filter(Boolean))].sort((a,b)=>b.localeCompare(a)),[visibleMissions]);
  const years=useMemo(()=>[...new Set(dates.map(d=>Number(d.slice(0,4))))].sort((a,b)=>b-a),[dates]);
  const [selYear,setSelYear]=useState(()=>years[0]||new Date().getFullYear());
  const [selMonth,setSelMonth]=useState(()=>new Date().getMonth());
  const [selDay,setSelDay]=useState(null);

  const monthsWithData=useMemo(()=>[...new Set(dates.filter(d=>Number(d.slice(0,4))===selYear).map(d=>Number(d.slice(5,7))-1))],[dates,selYear]);
  const monthDatas=useMemo(()=>dates.filter(d=>Number(d.slice(0,4))===selYear&&Number(d.slice(5,7))-1===selMonth),[dates,selYear,selMonth]);
  const selectedDayMissions=useMemo(()=>selDay?visibleMissions.filter(m=>missionBelongsToDate(m,selDay)):[],[selDay,visibleMissions]);
  const selectedDayLosses=useMemo(()=>selDay?losses.filter(l=>l.date===selDay):[],[selDay,losses]);

  const SS={padding:'6px 22px 6px 9px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:12,outline:'none',appearance:'none',WebkitAppearance:'none',backgroundImage:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='%237a90b0' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",backgroundRepeat:'no-repeat',backgroundPosition:'right 5px center'};

  return (
    <div className="mission-history-responsive" style={{display:'grid',gridTemplateColumns:'280px minmax(0,1fr)',gap:16,height:'100%'}}>
      {editM && (
        <div className="mission-modal-overlay" role="dialog" aria-modal="true" aria-label="Editar missão" onMouseDown={()=>setEditM(null)}>
          <div className="mission-editor-dialog" onMouseDown={event=>event.stopPropagation()}>
            <MissionForm initial={editM} onSave={handleSaveEdit} onCancelar={()=>setEditM(null)} objLibrary={objLibrary} missionCatalog={missionCatalog}/>
          </div>
        </div>
      )}
      <MissionDetailsModal mission={detailM} onClose={()=>setDetailM(null)} onEdit={mission=>{setDetailM(null);setEditM(mission);}} />
      <div className="mission-history-calendar" style={{borderRight:'1px solid var(--border-subtle)',overflowY:'auto',paddingRight:12}}>
        <div style={{display:'flex',gap:7,marginBottom:8,flexWrap:'wrap'}}>
          <select style={{...SS,flex:1,minWidth:0}} value={selYear} onChange={e=>{setSelYear(Number(e.target.value));setSelDay(null);}}>
            {(years.length>0?years:[new Date().getFullYear()]).map(y=><option key={y} value={y}>{y}</option>)}
          </select>
          <select style={{...SS,flex:1}} value={selMonth} onChange={e=>{setSelMonth(Number(e.target.value));setSelDay(null);}}>
            {MONTHS_PT.map((m,i)=>(
              <option key={i} value={i} disabled={!monthsWithData.includes(i)} style={{color:monthsWithData.includes(i)?'var(--text-primary)':'var(--text-muted)'}}>{m}</option>
            ))}
          </select>
          <button className={`mission-pending-filter ${pendingOnly?'active':''}`} onClick={()=>{setPendingOnly(value=>!value);setSelDay(null);}} title="Mostrar somente dias com missões AUTO sem recompensa aUEC">
            <AlertTriangle size={12}/> AUTO sem aUEC
          </button>
        </div>
        {monthDatas.length===0?(
          <div style={{fontSize:12,color:'var(--text-muted)',textAlign:'center',padding:'20px 0'}}>{MONTHS_PT[selMonth]} {selYear} não tem missões.</div>
        ):(
          <div>
            <div style={{fontSize:10,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.1em',marginBottom:8}}>{monthDatas.length} dia{monthDatas.length!==1?'s':''} com missões</div>
            {monthDatas.map(date=>{
              const dayM=visibleMissions.filter(m=>missionBelongsToDate(m,date));
              const earned=dayM.reduce((a,m)=>a+earnedAmount(m),0);
              const walletOut=dayM.reduce((a,m)=>a+missionCashOutAmount(m),0);
              const lost=losses.filter(l=>l.date===date).reduce((a,l)=>a+(Number(l.amount)||0),0);
              const net=earned-walletOut-lost;
              const isSelected=selDay===date;
              return (
                <button key={date} onClick={()=>setSelDay(isSelected?null:date)} style={{
                  width:'100%',textAlign:'left',padding:'9px 11px',marginBottom:5,
                  background:isSelected?'rgba(56,189,248,0.1)':'var(--bg-card)',
                  border:`1px solid ${isSelected?'var(--border-bright)':'var(--border-subtle)'}`,
                  borderRadius:7,cursor:'pointer',transition:'all 0.15s',
                }}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:3}}>
                    <span style={{fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,color:isSelected?'var(--accent-primary)':'var(--text-primary)'}}>{ptShortData(date)}</span>
                    <span style={{fontFamily:'Michroma,sans-serif',fontSize:11,fontWeight:800,color:net>=0?'var(--accent-green)':'var(--accent-red)'}}>
                      {net>=0?'+':''}{ptMoney(net)}
                    </span>
                  </div>
                  <div style={{display:'flex',gap:8,fontSize:10,color:'var(--text-muted)'}}>
                    <span>{dayM.length} missão(ões)</span>
                    {earned>0&&<span style={{color:'var(--accent-green)'}}>+{ptMoney(earned)}</span>}
                    {walletOut>0&&<span style={{color:'var(--accent-red)'}}>💳 -{ptMoney(walletOut)}</span>}
                    {lost>0&&<span style={{color:'var(--accent-red)'}}>-{ptMoney(lost)}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="mission-history-details" style={{overflowY:'auto',minWidth:0}}>
        {!selDay?(
          <div style={{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',height:'100%',color:'var(--text-muted)'}}>
            <Calendar size={40} style={{opacity:0.2,marginBottom:10}}/>
            <div style={{fontSize:13,fontWeight:600}}>Selecione um dia para ver os detalhes</div>
          </div>
        ):(
          <div>
            <DaySummary date={selDay} missions={selectedDayMissions} losses={selectedDayLosses}/>
            {selectedDayLosses.length>0&&(
              <div style={{marginBottom:12,padding:'10px 14px',background:'rgba(251,113,133,0.04)',border:'1px solid rgba(251,113,133,0.15)',borderRadius:8}}>
                <div style={{fontSize:10,fontWeight:700,color:'var(--accent-red)',textTransform:'uppercase',letterSpacing:'0.08em',marginBottom:7}}>💸 Perdas Manuais do Dia</div>
                {selectedDayLosses.map(l=>(
                  <div key={l.id} style={{display:'flex',gap:8,padding:'3px 0',borderBottom:'1px solid var(--border-subtle)',fontSize:11}}>
                    <span style={{fontFamily:'Share Tech Mono,monospace',color:'var(--accent-red)',fontWeight:700}}>{ptMoney(l.amount)} aUEC</span>
                    <span style={{color:'var(--text-secondary)'}}>{l.note||'—'}</span>
                  </div>
                ))}
              </div>
            )}
            {(selectedDayMissions.some(m=>m.status==='Failed')||selectedDayMissions.some(m=>m.status==='Bugged'))&&(
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,marginBottom:12}}>
                {selectedDayMissions.filter(m=>m.status==='Failed').length>0&&(
                  <div style={{padding:'10px',background:'rgba(251,113,133,0.06)',border:'1px solid rgba(251,113,133,0.2)',borderRadius:7}}>
                    <div style={{fontSize:10,fontWeight:700,color:'var(--accent-red)',textTransform:'uppercase',letterSpacing:'0.06em',marginBottom:4}}>❌ Falhas (sua responsabilidade)</div>
                    <div style={{fontFamily:'Michroma,sans-serif',fontSize:16,fontWeight:800,color:'var(--accent-red)'}}>{ptMoney(selectedDayMissions.filter(m=>m.status==='Failed').reduce((a,m)=>a+(m.reward||0),0))} aUEC</div>
                    <div style={{fontSize:10,color:'var(--text-muted)',marginTop:3}}>{selectedDayMissions.filter(m=>m.status==='Failed').length} missão(ões) falhada(s)</div>
                  </div>
                )}
                {selectedDayMissions.filter(m=>m.status==='Bugged').length>0&&(
                  <div style={{padding:'10px',background:'rgba(225,112,85,0.06)',border:'1px solid rgba(225,112,85,0.2)',borderRadius:7}}>
                    <div style={{fontSize:10,fontWeight:700,color:'#e17055',textTransform:'uppercase',letterSpacing:'0.06em',marginBottom:4}}>🐛 Bugadas (bug do jogo)</div>
                    <div style={{fontFamily:'Michroma,sans-serif',fontSize:16,fontWeight:800,color:'#e17055'}}>{ptMoney(selectedDayMissions.filter(m=>m.status==='Bugged').reduce((a,m)=>a+(m.reward||0),0))} aUEC</div>
                    <div style={{fontSize:10,color:'var(--text-muted)',marginTop:3}}>{selectedDayMissions.filter(m=>m.status==='Bugged').length} missão(ões) bugada(s)</div>
                  </div>
                )}
              </div>
            )}
            <div>
              <div style={{fontSize:10,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.1em',marginBottom:8}}>{selectedDayMissions.length} Missão(ões) · clique para ver detalhes</div>
              {selectedDayMissions.length===0?(
                <div style={{fontSize:12,color:'var(--text-muted)',textAlign:'center',padding:20}}>Nenhuma missão neste dia.</div>
              ):(
                selectedDayMissions.map(m=>(
                  <MissionCard key={m.id} mission={m}
                    onEdit={mm=>setEditM(mm)}
                    onDelete={onDelete}
                    onStatusChange={onStatusChange}
                    onClockUpdate={onClockUpdate}
                    onLootUpdate={(loot)=>onLootUpdate(m.id, loot)}
                    onOpenLoot={onOpenLoot}
                    onRewardQuickSave={(id,reward)=>onSave({...m,reward,auto_reward_status:'manual',auto_reward_source:'manual',auto_reward_filled_at:new Date().toISOString()})}
                    onOpenDetails={setDetailM}/>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── TAB 3: Global Estatísticas ──────────────────────────────────────────────────
function StatsTab({ missions, losses, onReset }) {
  const [period,setPeriod]=useState(30);
  const cutdef=useMemo(()=>{const d=new Date();d.setDate(d.getDate()-period);return localDateStr(d);},[period]);
  const inAlcance=useMemo(()=>missions.filter(m=>financialDateStr(m)>=cutdef),[missions,cutdef]);

  const dailyData=useMemo(()=>{
    const days=[];
    for(let i=period-1;i>=0;i--){
      const d=new Date();d.setDate(d.getDate()-i);
      const ds=localDateStr(d);
      const dm=missions.filter(m=>missionBelongsToDate(m,ds));
      const earned=dm.reduce((a,m)=>a+earnedAmount(m),0);
              const walletOut=missions.filter(m=>financialDateStr(m)===ds).reduce((a,m)=>a+missionCashOutAmount(m),0);
      const failed=dm.filter(m=>m.status==='Failed').reduce((a,m)=>a+(Number(m.reward)||0),0);
      const bugged=dm.filter(m=>m.status==='Bugged').reduce((a,m)=>a+(Number(m.reward)||0),0);
      const lost=losses.filter(l=>l.date===ds).reduce((a,l)=>a+(Number(l.amount)||0),0);
      days.push({date:ds,label:`${d.getDate()}/${d.getMonth()+1}`,earned,walletOut,failed,bugged,lost,net:earned-walletOut-lost,count:dm.length,completed:dm.filter(m=>m.status==='Completed').length});
    }
    return days;
  },[missions,losses,period]);

  const evolutionData = useMemo(() => {
    const bucketCount = period <= 14 ? 4 : 6;
    const bucketSize = Math.ceil(period / bucketCount);
    return Array.from({ length: bucketCount }, (_, index) => {
      const slice = dailyData.slice(index * bucketSize, Math.min((index + 1) * bucketSize, dailyData.length));
      const total = slice.reduce((sum, day) => sum + day.count, 0);
      const completed = slice.reduce((sum, day) => sum + day.completed, 0);
      const earned = slice.reduce((sum, day) => sum + day.earned, 0);
      return { label:`P${index + 1}`, title:slice.length ? `${slice[0].label} – ${slice[slice.length - 1].label}` : `Período ${index + 1}`, earned, count:total, completed, success:total ? Math.round(completed / total * 100) : 0 };
    }).filter(item => item.count > 0 || item.earned > 0);
  }, [dailyData, period]);

  const evolutionTrend = useMemo(() => {
    if (evolutionData.length < 2) return null;
    const midpoint = Math.ceil(evolutionData.length / 2);
    const previous = evolutionData.slice(0, midpoint);
    const recent = evolutionData.slice(midpoint);
    const total = (items, key) => items.reduce((sum, item) => sum + (Number(item[key]) || 0), 0);
    const previousEarned = total(previous, 'earned');
    const recentEarned = total(recent, 'earned');
    const previousSuccess = total(previous, 'success') / previous.length;
    const recentSuccess = total(recent, 'success') / recent.length;
    return { earnedDelta:previousEarned > 0 ? (recentEarned - previousEarned) / previousEarned * 100 : null, successDelta:recentSuccess - previousSuccess };
  }, [evolutionData]);

  const totalEarned =inAlcance.reduce((a,m)=>a+earnedAmount(m),0);
  const totalWalletOut=inAlcance.reduce((a,m)=>a+missionCashOutAmount(m),0);
  const totalFailed =inAlcance.filter(m=>m.status==='Failed').reduce((a,m)=>a+(Number(m.reward)||0),0);
  const totalBugged =inAlcance.filter(m=>m.status==='Bugged').reduce((a,m)=>a+(Number(m.reward)||0),0);
  const totalLost   =losses.filter(l=>l.date>=cutdef).reduce((a,l)=>a+(Number(l.amount)||0),0);
  const netTotal    =totalEarned-totalWalletOut-totalLost;
  const completedN  =inAlcance.filter(m=>m.status==='Completed').length;
  const successRate =inAlcance.length>0?Math.round(completedN/inAlcance.length*100):0;
  const avgReward   =completedN>0?Math.round(totalEarned/completedN):0;
  const timedM      =inAlcance.filter(m=>(m.timer_elapsed||0)>0);
  const avgMin      =timedM.length>0?Math.round(timedM.reduce((a,m)=>a+(m.timer_elapsed||0),0)/timedM.length/60000):0;

  const typeAnalytics = useMemo(() => {
    const groups = new Map();
    inAlcance.forEach(mission => {
      const type = String(mission.type || mission.mission_type || 'Tipo não informado').trim() || 'Tipo não informado';
      if (!groups.has(type)) groups.set(type, { type, total: 0, completed: 0, reward: 0, durationMs: 0, timed: 0 });
      const group = groups.get(type);
      group.total += 1;
      if (mission.status === 'Completed') {
        group.completed += 1;
        group.reward += Math.max(0, Number(mission.reward) || 0);
      }
      const elapsed = Math.max(0, Number(mission.timer_elapsed) || 0);
      if (elapsed > 0) {
        group.durationMs += elapsed;
        group.timed += 1;
      }
    });
    return [...groups.values()].map(group => ({
      ...group,
      avgReward: group.completed ? group.reward / group.completed : 0,
      avgMinutes: group.timed ? group.durationMs / group.timed / 60000 : 0,
      successRate: group.total ? group.completed / group.total * 100 : 0,
      rewardPerHour: group.durationMs > 0 ? group.reward / (group.durationMs / 3600000) : 0,
    }));
  }, [inAlcance]);

  const missionEconomics = useMemo(() => {
    const groups = new Map();
    inAlcance.forEach(mission => {
      const titleKey = normalizeMissionAnalysisTitle(mission.title);
      if (!groups.has(titleKey)) groups.set(titleKey, { title: displayMissionAnalysisTitle(mission.title), total: 0, completed: 0, reward: 0, durationMs: 0, timedCompleted: 0 });
      const group = groups.get(titleKey);
      group.total += 1;
      if (mission.status === 'Completed') {
        group.completed += 1;
        group.reward += Math.max(0, Number(mission.reward) || 0);
        const elapsed = Math.max(0, Number(mission.timer_elapsed) || 0);
        if (elapsed > 0) {
          group.durationMs += elapsed;
          group.timedCompleted += 1;
        }
      }
    });
    return [...groups.values()].map(group => ({
      ...group,
      avgReward: group.completed ? group.reward / group.completed : 0,
      avgMinutes: group.timedCompleted ? group.durationMs / group.timedCompleted / 60000 : 0,
      successRate: group.total ? group.completed / group.total * 100 : 0,
      rewardPerHour: group.durationMs > 0 ? group.reward / (group.durationMs / 3600000) : 0,
    }));
  }, [inAlcance]);

  const typeFrequencyData = typeAnalytics.slice().sort((a, b) => b.total - a.total).slice(0, 8).map(item => ({ label: item.type, value: item.total }));
  const typeProfitData = typeAnalytics.slice().sort((a, b) => b.avgReward - a.avgReward).slice(0, 8).map(item => ({ label: item.type, value: Math.round(item.avgReward) }));
  const typeDurationData = typeAnalytics.filter(item => item.avgMinutes > 0).slice().sort((a, b) => b.avgMinutes - a.avgMinutes).slice(0, 8).map(item => ({ label: item.type, value: Math.round(item.avgMinutes) }));
  const typeSuccessData = typeAnalytics.slice().sort((a, b) => b.successRate - a.successRate).slice(0, 8).map(item => ({ label: item.type, value: Math.round(item.successRate) }));
  const quickMissionRankings = missionEconomics
    .filter(item => item.completed > 0 && item.rewardPerHour > 0)
    .sort((a, b) => b.rewardPerHour - a.rewardPerHour)
    .slice(0, 8);
  const mostProfitableMissions = missionEconomics
    .filter(item => item.completed > 0)
    .sort((a, b) => b.avgReward - a.avgReward)
    .slice(0, 5);

  return (
    <div>
      <div className="mission-stats-toolbar" style={{display:'flex',gap:6,marginBottom:16,alignItems:'center',flexWrap:'wrap'}}>
        <span style={{fontSize:11,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.08em'}}>Período:</span>
        {[{v:7,l:'7 dias'},{v:14,l:'14 dias'},{v:30,l:'30 dias'},{v:90,l:'3 meses'},{v:365,l:'12 meses'}].map(o=>(
          <button key={o.v} className={`filter-chip ${period===o.v?'active':''}`} onClick={()=>setPeriod(o.v)}>{o.l}</button>
        ))}
        <button className="mission-stats-reset-button" type="button" onClick={onReset} title="Apagar todas as missões e perdas usadas no histórico e nas estatísticas"><Trash2 size={12}/> Resetar estatísticas e histórico</button>
      </div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:10,padding:'9px 11px',background:'rgba(56,189,248,0.05)',border:'1px solid rgba(56,189,248,0.16)',borderRadius:7,fontSize:10,color:'var(--text-muted)',lineHeight:1.5}}><span style={{color:'var(--accent-primary)',fontWeight:700}}>Como ler:</span><span>recompensas e média usam somente missões concluídas;</span><span>taxa de sucesso usa todas as missões do período;</span><span>tempo e retorno/h usam apenas missões com cronômetro.</span></div>
      <div className="mission-stats-kpi-grid" style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:10,marginBottom:18}}>
        {[
          {l:'Recompensas concluídas', v:`${ptWholeMoney(totalEarned)} aUEC`, c:'var(--accent-green)', s:`${completedN} missões no período`},
          {l:'Saídas financeiras',v:`${ptWholeMoney(totalWalletOut)} aUEC`,c:'var(--accent-red)', s:'carteira + custos de acesso'},
          {l:'Perdas Manuais',    v:`${ptWholeMoney(totalLost)} aUEC`, c:'var(--accent-red)', s:'registros de perdas'},
          {l:'Falhas (não recebido)',v:`${ptWholeMoney(totalFailed)} aUEC`, c:'#fb923c', s:'recompensa não creditada'},
          {l:'Bugadas (perdido)', v:`${ptWholeMoney(totalBugged)} aUEC`, c:'#e17055', s:'perda atribuída a bug'},
          {l:'Resultado líquido', v:`${netTotal>=0?'+':''}${ptWholeMoney(netTotal)} aUEC`, c:netTotal>=0?'var(--accent-green)':'var(--accent-red)', s:'recompensas - saídas - perdas'},
          {l:'Taxa de Sucesso',   v:`${successRate}%`,              c:'var(--accent-primary)', s:`${completedN} de ${inAlcance.length}`},
          {l:'Média por conclusão', v:`${ptWholeMoney(avgReward)} aUEC`, c:'var(--accent-gold)', s:`${completedN} concluídas`},
          {l:'Tempo médio registrado', v:avgMin>0?`${avgMin} min`:'—', c:'var(--accent-primary)', s:`${timedM.length} com cronômetro`},
        ].map(({l,v,c,s})=>(
          <div key={l} className="mission-stats-kpi" style={{background:'var(--bg-card)',border:'1px solid var(--border-subtle)',borderRadius:8,padding:'11px 13px'}}>
            <div style={{fontFamily:'Michroma,sans-serif',fontSize:14,fontWeight:800,color:c,marginBottom:2}}>{v}</div>
            <div style={{fontSize:10,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.06em'}}>{l}</div>
            <div style={{fontSize:10,color:'var(--text-muted)',marginTop:2,fontStyle:'italic'}}>{s}</div>
          </div>
        ))}
      </div>
      <div className="mission-stats-status-panel" style={{background:'var(--bg-card)',border:'1px solid var(--border-subtle)',borderRadius:8,padding:'14px',marginBottom:14}}>
        <div className="modal-section-title">Distribuição de Status — {inAlcance.length} missões</div>
        <div style={{display:'flex',gap:20,justifyContent:'center',flexWrap:'wrap'}}>
          <DonutStat value={inAlcance.filter(m=>m.status==='Completed').length}  total={inAlcance.length} label="Concluídas"  color="var(--accent-green)"/>
          <DonutStat value={inAlcance.filter(m=>m.status==='Active').length}     total={inAlcance.length} label="Ativas"      color="var(--accent-primary)"/>
          <DonutStat value={inAlcance.filter(m=>m.status==='Failed').length}     total={inAlcance.length} label="Falhas"      color="var(--accent-red)"/>
          <DonutStat value={inAlcance.filter(m=>m.status==='Bugged').length}     total={inAlcance.length} label="Bugadas"     color="#e17055"/>
          <DonutStat value={inAlcance.filter(m=>m.status==='Abandoned').length}  total={inAlcance.length} label="Abandonadas" color="var(--text-muted)"/>
          <DonutStat value={inAlcance.filter(m=>m.status==='Pending').length}    total={inAlcance.length} label="Pendentes"   color="var(--accent-gold)"/>
          <DonutStat value={inAlcance.filter(m=>m.status==='Saiu da carteira').length} total={inAlcance.length} label="Saídas" color="var(--accent-red)"/>
        </div>
      </div>
      <div className="mission-stats-chart-grid" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:14}}>
        <div className="mission-stats-chart-card" style={{background:'var(--bg-card)',border:'1px solid var(--border-subtle)',borderRadius:8,padding:'13px'}}>
          <div className="modal-section-title"><TrendingUp size={11}/> Lucro por Dia (aUEC)</div>
          <BarChart data={dailyData} valueKey="earned" labelKey="label" color="var(--accent-green)" height={100}/>
          <div style={{display:'flex',gap:10,marginTop:5,fontSize:10,color:'var(--text-muted)'}}>
            <span>Total: <span style={{color:'var(--accent-green)'}}>{ptMoney(totalEarned)}</span></span>
            <span>Pico: <span style={{color:'var(--accent-primary)'}}>{ptMoney(Math.max(...dailyData.map(d=>d.earned)))}</span></span>
          </div>
        </div>
        <div className="mission-stats-chart-card" style={{background:'var(--bg-card)',border:'1px solid var(--border-subtle)',borderRadius:8,padding:'13px'}}>
          <div className="modal-section-title"><DollarSign size={11}/> Resultado Líquido (NET)</div>
          <BarChart data={dailyData} valueKey="net" labelKey="label" color="var(--accent-primary)" height={100}/>
          <div style={{display:'flex',gap:10,marginTop:5,fontSize:10,color:'var(--text-muted)'}}>
            <span>+{ptMoney(totalEarned)}</span><span style={{color:'var(--accent-red)'}}>-{ptMoney(totalWalletOut)} saídas</span><span style={{color:'var(--accent-red)'}}>-{ptMoney(totalLost)} perdas</span>
            <span style={{color:netTotal>=0?'var(--accent-green)':'var(--accent-red)',fontWeight:700}}>NET: {ptMoney(netTotal)}</span>
          </div>
        </div>
        <div className="mission-stats-chart-card" style={{background:'var(--bg-card)',border:'1px solid var(--border-subtle)',borderRadius:8,padding:'13px'}}>
          <div className="modal-section-title"><BarChart3 size={11}/> Missões por Dia</div>
          <BarChart data={dailyData} valueKey="count" labelKey="label" color="var(--accent-primary)" height={100}/>
          <div style={{display:'flex',gap:10,marginTop:5,fontSize:10,color:'var(--text-muted)'}}>
            <span>Total: {inAlcance.length}</span><span>Média: {inAlcance.length>0?(inAlcance.length/period).toFixed(1):0}/dia</span>
          </div>
        </div>
        <div className="mission-stats-chart-card" style={{background:'var(--bg-card)',border:'1px solid var(--border-subtle)',borderRadius:8,padding:'13px'}}>
          <div className="modal-section-title"><Clock size={11}/> Tempo por Missão (min)</div>
          <BarChart data={timedM.slice(-20).map((m,index)=>({label:`#${index+1}`,title:displayMissionAnalysisTitle(m.title),duration:Math.round((m.timer_elapsed||0)/60000)}))} valueKey="duration" labelKey="label" color="var(--accent-gold)" height={100} suffix=" min" noDataMsg="Nenhuma missão cronometrada"/>
          <div style={{fontSize:10,color:'var(--text-muted)',marginTop:5}}>Média: {avgMin} min · {timedM.length} cronometradas</div>
        </div>
      </div>

      <div style={{background:'var(--bg-card)',border:'1px solid rgba(56,189,248,0.25)',borderRadius:8,padding:'14px',marginBottom:14}}>
        <div className="modal-section-title"><TrendingUp size={11}/> Evolução no período selecionado</div>
        <div style={{fontSize:10,color:'var(--text-muted)',marginBottom:10}}>Compare blocos consecutivos do período para identificar mudanças de volume, recompensas e taxa de sucesso.</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
          <div><div style={{fontSize:10,fontWeight:700,color:'var(--text-secondary)',marginBottom:4}}>Recompensas por bloco</div><BarChart data={evolutionData} valueKey="earned" labelKey="label" color="var(--accent-green)" height={92} suffix=" aUEC" noDataMsg="Sem dados no período"/></div>
          <div><div style={{fontSize:10,fontWeight:700,color:'var(--text-secondary)',marginBottom:4}}>Taxa de sucesso por bloco</div><BarChart data={evolutionData} valueKey="success" labelKey="label" color="var(--accent-primary)" height={92} suffix="%" noDataMsg="Sem dados no período"/></div>
        </div>
        {evolutionTrend && <div style={{display:'flex',gap:12,flexWrap:'wrap',marginTop:9,paddingTop:8,borderTop:'1px solid var(--border-subtle)',fontSize:10,color:'var(--text-muted)'}}>
          <span>Recompensa na segunda metade: <strong style={{color:evolutionTrend.earnedDelta === null ? 'var(--text-muted)' : evolutionTrend.earnedDelta >= 0 ? 'var(--accent-green)' : 'var(--accent-red)'}}>{evolutionTrend.earnedDelta === null ? 'sem base' : `${evolutionTrend.earnedDelta >= 0 ? '+' : ''}${evolutionTrend.earnedDelta.toFixed(1)}%`}</strong></span>
          <span>Taxa de sucesso: <strong style={{color:evolutionTrend.successDelta >= 0 ? 'var(--accent-green)' : 'var(--accent-red)'}}>{evolutionTrend.successDelta >= 0 ? '+' : ''}{evolutionTrend.successDelta.toFixed(1)} p.p.</strong></span>
        </div>}
      </div>

      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(270px,1fr))',gap:12,marginBottom:14}}>
        <div className="mission-stats-chart-card" style={{background:'var(--bg-card)',border:'1px solid var(--border-subtle)',borderRadius:8,padding:'13px'}}>
          <div className="modal-section-title"><BarChart3 size={11}/> Tipos mais realizados</div>
          <BarChart data={typeFrequencyData} valueKey="value" labelKey="label" color="var(--accent-primary)" height={115} suffix=" missões" noDataMsg="Nenhuma missão no período"/>
          <div style={{fontSize:10,color:'var(--text-muted)',marginTop:5}}>Mostra os tipos que você mais repetiu no período selecionado.</div>
        </div>
        <div className="mission-stats-chart-card" style={{background:'var(--bg-card)',border:'1px solid var(--border-subtle)',borderRadius:8,padding:'13px'}}>
          <div className="modal-section-title"><DollarSign size={11}/> Recompensa média por conclusão</div>
          <BarChart data={typeProfitData} valueKey="value" labelKey="label" color="var(--accent-green)" height={115} suffix=" aUEC" noDataMsg="Nenhuma recompensa concluída"/>
          <div style={{fontSize:10,color:'var(--text-muted)',marginTop:5}}>Média recebida por missão concluída dentro de cada tipo.</div>
        </div>
        <div className="mission-stats-chart-card" style={{background:'var(--bg-card)',border:'1px solid var(--border-subtle)',borderRadius:8,padding:'13px'}}>
          <div className="modal-section-title"><Clock size={11}/> Duração média por tipo</div>
          <BarChart data={typeDurationData} valueKey="value" labelKey="label" color="var(--accent-gold)" height={115} suffix=" min" noDataMsg="Nenhuma duração registrada"/>
          <div style={{fontSize:10,color:'var(--text-muted)',marginTop:5}}>Usa somente missões com tempo registrado pelo cronômetro.</div>
        </div>
        <div className="mission-stats-chart-card" style={{background:'var(--bg-card)',border:'1px solid var(--border-subtle)',borderRadius:8,padding:'13px'}}>
          <div className="modal-section-title"><CheckCircle2 size={11}/> Taxa de sucesso por tipo</div>
          <BarChart data={typeSuccessData} valueKey="value" labelKey="label" color="var(--accent-green)" height={115} suffix="%" noDataMsg="Nenhuma missão no período"/>
          <div style={{fontSize:10,color:'var(--text-muted)',marginTop:5}}>Percentual de missões concluídas dentro de cada tipo.</div>
        </div>
      </div>

      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(300px,1fr))',gap:12,marginBottom:14}}>
        <div style={{background:'var(--bg-card)',border:'1px solid rgba(52,211,153,0.25)',borderRadius:8,padding:'14px'}}>
          <div className="modal-section-title"><TrendingUp size={11}/> Melhor retorno por hora</div>
          <div style={{fontSize:10,color:'var(--text-muted)',marginBottom:9}}>Ranking de missões concluídas com duração registrada. Útil para escolher o que fazer quando o tempo é curto.</div>
          {quickMissionRankings.length === 0 ? <div style={{padding:'18px 8px',textAlign:'center',fontSize:11,color:'var(--text-muted)'}}>Registre duração e conclusão para calcular a rentabilidade por hora.</div> : (
            <div style={{display:'grid',gap:6}}>{quickMissionRankings.map((item,index)=><div key={item.title} style={{display:'grid',gridTemplateColumns:'24px minmax(0,1fr) auto',alignItems:'center',gap:7,padding:'7px 8px',background:'rgba(52,211,153,0.05)',border:'1px solid rgba(52,211,153,0.13)',borderRadius:6}}><span style={{fontFamily:'Michroma,sans-serif',fontSize:11,color:'var(--accent-green)',fontWeight:800}}>#{index+1}</span><div style={{minWidth:0}}><div style={{fontSize:11,fontWeight:700,color:'var(--text-primary)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={item.title}>{item.title}</div><div style={{fontSize:9,color:'var(--text-muted)',marginTop:2}}>{Math.round(item.avgMinutes)} min médios · {item.completed} concluída(s)</div></div><strong style={{fontFamily:'Share Tech Mono,monospace',fontSize:11,color:'var(--accent-green)',whiteSpace:'nowrap'}}>{ptWholeMoney(item.rewardPerHour)}/h</strong></div>)}</div>
          )}
        </div>
        <div style={{background:'var(--bg-card)',border:'1px solid rgba(251,191,36,0.25)',borderRadius:8,padding:'14px'}}>
          <div className="modal-section-title"><DollarSign size={11}/> Missões de maior recompensa média</div>
          <div style={{fontSize:10,color:'var(--text-muted)',marginBottom:9}}>Indica quais títulos entregaram mais aUEC por conclusão no período selecionado.</div>
          {mostProfitableMissions.length === 0 ? <div style={{padding:'18px 8px',textAlign:'center',fontSize:11,color:'var(--text-muted)'}}>Nenhuma missão concluída com recompensa registrada.</div> : (
            <div style={{display:'grid',gap:6}}>{mostProfitableMissions.map((item,index)=><div key={item.title} style={{display:'grid',gridTemplateColumns:'24px minmax(0,1fr) auto',alignItems:'center',gap:7,padding:'7px 8px',background:'rgba(251,191,36,0.05)',border:'1px solid rgba(251,191,36,0.13)',borderRadius:6}}><span style={{fontFamily:'Michroma,sans-serif',fontSize:11,color:'var(--accent-gold)',fontWeight:800}}>#{index+1}</span><div style={{minWidth:0}}><div style={{fontSize:11,fontWeight:700,color:'var(--text-primary)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={item.title}>{item.title}</div><div style={{fontSize:9,color:'var(--text-muted)',marginTop:2}}>{item.completed} conclusão(ões) · {Math.round(item.successRate)}% de sucesso</div></div><strong style={{fontFamily:'Share Tech Mono,monospace',fontSize:11,color:'var(--accent-gold)',whiteSpace:'nowrap'}}>{ptWholeMoney(item.avgReward)}</strong></div>)}</div>
          )}
        </div>
      </div>

      {(totalFailed>0||totalBugged>0)&&(
        <div className="mission-stats-loss-panel" style={{background:'var(--bg-card)',border:'1px solid var(--border-subtle)',borderRadius:8,padding:'14px'}}>
          <div className="modal-section-title">⚠️ Recompensas Perdidas — Falha vs Bug</div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
            <div style={{padding:'11px',background:'rgba(251,113,133,0.06)',border:'1px solid rgba(251,113,133,0.2)',borderRadius:7}}>
              <div style={{fontSize:10,fontWeight:700,color:'var(--accent-red)',textTransform:'uppercase',letterSpacing:'0.06em',marginBottom:5}}>❌ Falhadas (sua responsabilidade)</div>
              <div style={{fontFamily:'Michroma,sans-serif',fontSize:18,fontWeight:800,color:'var(--accent-red)'}}>{ptMoney(totalFailed)} aUEC</div>
              <div style={{fontSize:11,color:'var(--text-muted)',marginTop:3}}>{inAlcance.filter(m=>m.status==='Failed').length} missão(ões) · recompensas não ganhas</div>
            </div>
            <div style={{padding:'11px',background:'rgba(225,112,85,0.06)',border:'1px solid rgba(225,112,85,0.2)',borderRadius:7}}>
              <div style={{fontSize:10,fontWeight:700,color:'#e17055',textTransform:'uppercase',letterSpacing:'0.06em',marginBottom:5}}>🐛 Bugadas (bug do jogo)</div>
              <div style={{fontFamily:'Michroma,sans-serif',fontSize:18,fontWeight:800,color:'#e17055'}}>{ptMoney(totalBugged)} aUEC</div>
              <div style={{fontSize:11,color:'var(--text-muted)',marginTop:3}}>{inAlcance.filter(m=>m.status==='Bugged').length} missão(ões) · perdas por bug técnico</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function autoMonitorDate(value) {
  if (!value) return '—';
  try { return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(value)); } catch { return '—'; }
}

function autoMonitorEventTitle(event) {
  return event.type === 'blueprint_received' ? (event.productName || 'Blueprint recebido') : (event.debugName || 'Missão detectada no Game.log');
}

function MissionAutoInlinePanel({ onAutomaticEvent }) {
  const [monitor, setMonitor] = useState(() => loadMissionAutoMonitor());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const refreshLocal = useCallback(() => setMonitor(loadMissionAutoMonitor()), []);
  const reconcileActiveMissions = useCallback((status) => {
    const active = Array.isArray(status?.activeMissions) ? status.activeMissions : [];
    if (!active.length || typeof onAutomaticEvent !== 'function') return;
    console.info('[MissionAutoMonitor][panel][reconcile.active_from_status]', { count: active.length, guids: active.map(item => item.guid) });
    active.forEach(mission => onAutomaticEvent({
      type: 'mission_start',
      guid: mission.guid,
      debugName: mission.debugName,
      generator: mission.generator,
      contractDefinitionId: mission.contractDefinitionId,
      reward: mission.reward,
      startTs: mission.startTs,
      ts: mission.startTs,
      channel: status.channel || mission.channel || 'UNKNOWN',
      source: 'watcher_status_reconciliation',
    }));
  }, [onAutomaticEvent]);
  const refreshStatus = useCallback(async () => {
    console.info('[MissionAutoMonitor][panel][status.request]');
    const api = window.electronAPI;
    if (!api?.missionMonitorStatus) return null;
    try {
      const status = await api.missionMonitorStatus();
      console.info('[MissionAutoMonitor][panel][status.response]', status);
      setMonitor(setMissionAutoMonitorStatus(status));
      reconcileActiveMissions(status);
      return status;
    } catch (err) {
      const message = err.message || 'Não foi possível consultar o monitor automático.';
      setMonitor(saveMissionAutoMonitor({ running: false, lastError: message, debug: { ...(loadMissionAutoMonitor().debug || {}), phase: 'status_error', lastErrorCode: 'STATUS_FAILED', lastErrorMessage: message } }));
      setError(message);
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const resumeMonitorIfEnabled = async () => {
      const status = await refreshStatus();
      if (cancelled || status?.running) return;
      const saved = loadMissionAutoMonitor();
      const api = window.electronAPI;
      if (!saved.enabled || !saved.logPath || !api?.missionMonitorStart) return;
      try {
        const nextStatus = await api.missionMonitorStart(saved.logPath);
        if (!cancelled) setMonitor(saveMissionAutoMonitor({ ...nextStatus, enabled: true, logPath: saved.logPath }));
      } catch (err) {
        if (!cancelled) {
          const message = err.message || 'Não foi possível retomar o monitor automático.';
          setMonitor(saveMissionAutoMonitor({ running: false, lastError: message, debug: { ...(loadMissionAutoMonitor().debug || {}), phase: 'resume_error', lastErrorCode: 'RESUME_FAILED', lastErrorMessage: message } }));
          setError(err.message || 'Não foi possível retomar o monitor automático.');
        }
      }
    };
    resumeMonitorIfEnabled();
    window.addEventListener(MISSION_AUTO_MONITOR_UPDATED_EVENT, refreshLocal);
    return () => {
      cancelled = true;
      window.removeEventListener(MISSION_AUTO_MONITOR_UPDATED_EVENT, refreshLocal);
    };
  }, [refreshLocal, refreshStatus, reconcileActiveMissions]);

  useEffect(() => {
    const api = window.electronAPI;
    const cleanStatus = api?.onMissionMonitorStatus ? api.onMissionMonitorStatus(next => {
      console.info('[MissionAutoMonitor][panel][ipc.status]', next);
      setMonitor(setMissionAutoMonitorStatus(next));
      reconcileActiveMissions(next);
    }) : null;
    const cleanEvent = api?.onMissionMonitorEvent ? api.onMissionMonitorEvent(event => {
      console.info('[MissionAutoMonitor][panel][ipc.event]', event);
      const next = appendMissionAutoMonitorEvent(event);
      setMonitor(next);
      if (typeof onAutomaticEvent === 'function') {
        console.info('[MissionAutoMonitor][panel][frontend.upsert.start]', { type: event?.type, guid: event?.guid || null });
        onAutomaticEvent(event);
        console.info('[MissionAutoMonitor][panel][frontend.upsert.dispatched]', { type: event?.type, guid: event?.guid || null });
      }
    }) : null;
    return () => {
      if (typeof cleanStatus === 'function') cleanStatus();
      if (typeof cleanEvent === 'function') cleanEvent();
    };
  }, [onAutomaticEvent]);

  const running = Boolean(monitor.running);
  const stats = getMissionAutoMonitorStats(monitor);
  const debug = monitor.debug || {};
  const apiAvailable = Boolean(window.electronAPI?.missionMonitorStart && window.electronAPI?.missionMonitorStop);

  async function chooseLog() {
    setError('');
    const api = window.electronAPI;
    if (!api?.missionMonitorChooseLog) {
      setError('A seleção do Game.log está disponível na versão Electron do aplicativo.');
      return;
    }
    try {
      const selected = await api.missionMonitorChooseLog();
      console.info('[MissionAutoMonitor][panel][choose.result]', { selected, type: typeof selected });
      if (selected) {
        setMonitor(saveMissionAutoMonitor({ logPath: selected, lastError: '' }));
        setMessage('Game.log selecionado. O monitor está pronto para ser ligado.');
      }
    } catch (err) {
      const message = err.message || 'Não foi possível selecionar o Game.log.';
      setMonitor(saveMissionAutoMonitor({ lastError: message, debug: { ...(loadMissionAutoMonitor().debug || {}), phase: 'choose_error', lastErrorCode: 'CHOOSE_FAILED', lastErrorMessage: message } }));
      setError(message);
    }
  }

  async function toggleMonitor() {
    const api = window.electronAPI;
    setError('');
    setMessage('');
    if (!apiAvailable) {
      setError('O monitor automático precisa ser executado na versão Electron do aplicativo.');
      return;
    }
    setBusy(true);
    try {
      if (running) {
        const status = await api.missionMonitorStop();
        setMonitor(saveMissionAutoMonitor({ ...status, enabled: false }));
        setMessage('Monitor automático desligado. As missões já registradas permanecem no Rastreador.');
      } else {
        let logPath = monitor.logPath || '';
        if (!logPath) logPath = await api.missionMonitorChooseLog();
        if (!logPath) throw new Error('Escolha o arquivo Game.log antes de ligar o monitor.');
        console.info('[MissionAutoMonitor][panel][start.request]', { logPath, type: typeof logPath });
        const status = await api.missionMonitorStart(logPath);
        console.info('[MissionAutoMonitor][panel][start.response]', status);
        setMonitor(saveMissionAutoMonitor({ ...status, enabled: true, logPath }));
        reconcileActiveMissions(status);
        setMessage('Monitor ligado. Novas missões serão preenchidas automaticamente nesta tela.');
      }
    } catch (err) {
      const message = err.message || 'Não foi possível alterar o monitor.';
      setMonitor(saveMissionAutoMonitor({ running: false, lastError: message, debug: { ...(loadMissionAutoMonitor().debug || {}), phase: 'toggle_error', lastErrorCode: 'TOGGLE_FAILED', lastErrorMessage: message } }));
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  function clearAutoHistory() {
    if (!window.confirm('Deseja apagar somente o histórico de eventos automáticos? As missões AUTO já registradas no Rastreador serão preservadas.')) return;
    setMonitor(clearMissionAutoMonitorEvents());
    setMessage('Histórico de eventos limpo. As missões AUTO continuam preservadas.');
  }

  return <section className={`mission-auto-inline ${expanded ? 'expanded' : 'collapsed'}`}>
    <div className="mission-auto-inline-header"><button type="button" className="mission-auto-inline-heading" onClick={() => setExpanded(value => !value)}><span className="mission-auto-inline-icon"><Radio size={16} /></span><span><strong>Monitor automático integrado</strong><small>Preenche o Rastreador com as missões detectadas no Game.log</small></span></button><div className="mission-auto-inline-actions"><span className={`mission-auto-connection ${running ? 'connected' : 'disconnected'}`}><span />{running ? `Ligado · ${monitor.channel || 'UNKNOWN'}` : 'Desligado'}</span><button type="button" className={`mission-auto-power ${running ? 'on' : 'off'}`} onClick={toggleMonitor} disabled={busy}>{busy ? 'Alterando...' : running ? <><Square size={12} /> Desligar</> : <><Play size={12} /> Ligar monitor</>}</button></div></div>
    {expanded && <div className="mission-auto-inline-body"><div className="mission-auto-inline-boundary"><Tag size={14} /><span>As missões criadas automaticamente recebem a etiqueta <strong>AUTO</strong> e continuam dentro desta lista normal do Rastreador. Missões manuais não são alteradas.</span></div><div className="mission-auto-inline-source"><div className="mission-auto-path"><FileSearch size={14} /><span title={monitor.logPath || ''}>{monitor.logPath || 'Nenhum Game.log selecionado'}</span></div><button type="button" className="mission-auto-secondary-button" onClick={chooseLog} disabled={running}><FolderOpen size={13} /> Escolher Game.log</button><button type="button" className="mission-auto-secondary-button" onClick={refreshStatus}><RefreshCw size={13} /> Atualizar</button></div>{ENABLE_MISSION_MONITOR_DEBUG && <details className="mission-auto-debug"><summary>Diagnóstico do leitor</summary><div className="mission-auto-debug-grid"><span>Fase: <strong>{debug.phase || 'idle'}</strong></span><span>Arquivo: <strong>{debug.fileExists ? (debug.fileReadable ? 'legível' : 'encontrado, não legível') : 'não encontrado'}</strong></span><span>Código: <strong>{debug.lastErrorCode || '—'}</strong></span><span>Leituras: <strong>{debug.readCount || 0}</strong></span><span>Linhas lidas: <strong>{debug.linesRead || 0}</strong></span><span>Linhas processadas: <strong>{debug.linesProcessed || 0}</strong></span><span>Bytes: <strong>{debug.bytesRead || 0}</strong></span><span>Eventos: <strong>{debug.eventsEmitted || 0}</strong></span><span>Posição: <strong>{debug.position || 0} / {debug.fileSize || 0}</strong></span><span>Candidatas: <strong>{debug.candidateMatches || 0}</strong></span><span>Último padrão: <strong>{debug.lastMatch || 'nenhum'}</strong></span><span>Etapas: <strong>{(debug.trace || []).length}</strong></span><span>Última etapa: <strong>{debug.trace?.[debug.trace.length - 1]?.step || 'nenhuma'}</strong></span></div><pre>{JSON.stringify({ lastError: monitor.lastError || null, lastErrorMessage: debug.lastErrorMessage || null, pendingAccepted: debug.pendingAccepted || null, patternMatches: debug.patternMatches || {}, lastCandidate: debug.lastCandidate || null, candidateHistory: debug.candidateHistory || [], lastLinePreview: debug.lastLinePreview || '', lastFileCheckAt: debug.lastFileCheckAt || null, lastReadAt: debug.lastReadAt || null, lastLineAt: debug.lastLineAt || null, trace: debug.trace || [] }, null, 2)}</pre></details>}{error && <div className="mission-auto-error"><AlertTriangle size={13} />{error}</div>}{message && <div className="mission-auto-success"><CheckCircle2 size={13} />{message}</div>}<div className="mission-auto-inline-stats"><span><strong>{stats.active}</strong> ativas</span><span><strong>{stats.completed}</strong> concluídas</span><span><strong>{stats.ended}</strong> encerradas</span><span><strong>{stats.blueprints}</strong> blueprints</span><span><strong>{stats.totalEvents}</strong> eventos</span></div><div className="mission-auto-inline-footer"><span>{stats.active > 0 ? `${stats.active} missão(ões) acompanhada(s) agora` : 'Nenhuma missão automática em andamento'}</span><div><button type="button" className="mission-auto-text-button" onClick={() => setShowHistory(value => !value)}>{showHistory ? 'Ocultar eventos' : 'Ver eventos'}</button><button type="button" className="mission-auto-text-button danger" onClick={clearAutoHistory} disabled={!stats.totalEvents}>Limpar histórico</button></div></div>{showHistory && <div className="mission-auto-inline-history">{(monitor.events || []).slice(0, 8).map(event => <div key={event.eventId} className="mission-auto-inline-event"><span className="mission-auto-badge"><Tag size={9} /> AUTO</span><div><strong>{autoMonitorEventTitle(event)}</strong><small>{event.type === 'mission_complete' ? 'Missão concluída' : event.type === 'mission_ended' ? (event.completionLabel || 'Missão encerrada') : event.type === 'mission_start' ? 'Missão iniciada' : event.type === 'blueprint_received' ? 'Blueprint recebido' : event.type}</small></div><time>{autoMonitorDate(event.ts)}</time></div>)}{!monitor.events?.length && <div className="mission-auto-inline-no-events">Nenhum evento automático registrado.</div>}</div>}<div className="mission-auto-inline-note">O monitor lê somente o arquivo local do jogo e não altera os arquivos do Star Citizen. Desligar interrompe apenas novas capturas.</div></div>}
  </section>;
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function MissionTrackerPage() {
  const [missions,setMissions]=useState(()=>load(MISSIONS_KEY,[]));
  const [losses,setLosses]    =useState(()=>load(LOSSES_KEY,[]));
  const [missionCatalog,setMissionCatalog]=useState(()=>loadMissionAdmin());
  const [activeTab,setActiveTab]=useState('today');
  const syncMissionCatalog = useCallback(() => {
    setMissionCatalog(current => {
      const next = loadMissionAdmin();
      return JSON.stringify(current) === JSON.stringify(next) ? current : next;
    });
  }, []);
  useEffect(() => {
    const refreshMissionCatalog = () => syncMissionCatalog();
    const refreshAutomaticMissions = () => setMissions(load(MISSIONS_KEY, []));
    const refreshFromStorage = event => {
      if (!event.key || event.key === 'sc_mission_admin_v1' || event.key === 'sc_mission_catalog_v1') refreshMissionCatalog();
      if (event.key === MISSIONS_KEY) refreshAutomaticMissions();
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refreshMissionCatalog();
    };
    window.addEventListener(MISSION_ADMIN_UPDATED_EVENT, refreshMissionCatalog);
    window.addEventListener(MISSION_AUTO_MONITOR_UPDATED_EVENT, refreshAutomaticMissions);
    window.addEventListener('storage', refreshFromStorage);
    window.addEventListener('focus', refreshMissionCatalog);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.removeEventListener(MISSION_ADMIN_UPDATED_EVENT, refreshMissionCatalog);
      window.removeEventListener(MISSION_AUTO_MONITOR_UPDATED_EVENT, refreshAutomaticMissions);
      window.removeEventListener('storage', refreshFromStorage);
      window.removeEventListener('focus', refreshMissionCatalog);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [syncMissionCatalog]);
  const [lootMission,setLootMission]=useState(null); // missão aguardando modal de loot
  const {lib:objLibrary,addToLib}=useObjLibrary();

  function persistMissions(updated){setMissions(updated);save(MISSIONS_KEY,updated);}
  const handleAutomaticEvent = useCallback((event) => {
    const typeNames = getMissionAdminOptions('types', '', missionCatalog).map(option => option.name);
    const mission = upsertAutomaticMissionRecord(event, typeNames);
    if (mission) setMissions(load(MISSIONS_KEY, []));
  }, [missionCatalog]);
  function persistLosses(updated) {setLosses(updated);save(LOSSES_KEY,updated);}

  async function handleSave(m) {
    if(m.objectives?.length>0) addToLib(m.objectives.map(o=>o.text));
    const existingMission = missions.find(item => String(item?.id) === String(m?.id));
    const preservedMission = preserveMissionCreatedAt(existingMission, m);
    const statusResult = isMissionScripFailureStatus(preservedMission.status)
      ? markMissionScripFailed(preservedMission, `Missão marcada como ${preservedMission.status}.`)
      : { mission: preservedMission };
    let normalizedMission = statusResult.mission || m;
    let updated=missions.some(x=>x.id===normalizedMission.id)?missions.map(x=>x.id===normalizedMission.id?normalizedMission:x):[normalizedMission,...missions];
    persistMissions(updated);
    if (normalizedMission.status === 'Completed') {
      const rewardResult = await dispatchMissionRewardsToDefaultInventory(normalizedMission);
      normalizedMission = rewardResult.mission || normalizedMission;
      updated = updated.map(item => item.id === normalizedMission.id ? normalizedMission : item);
      persistMissions(updated);
    }
  }
  function handleDelete(id) {
    const mission = missions.find(item => String(item?.id) === String(id));
    if (mission?.auto) rememberDeletedAutomaticMission(mission);
    persistMissions(missions.filter(m => m.id !== id));
  }

  function handleResetStatisticsAndHistory() {
    const active = missions.filter(mission => mission.status === 'Active');
    const autoActive = missions.filter(mission => mission.auto === true && mission.status === 'Active');
    const confirmed = window.confirm(`Isso apagará ${missions.length} registro(s) do Rastreador e ${losses.length} perda(s) do histórico. O catálogo de objetivos, o Monitor Automático e as configurações serão preservados.\n\nDeseja continuar?`);
    if (!confirmed) return;
    persistMissions([]);
    persistLosses([]);
    setLootMission(null);
    window.dispatchEvent(new CustomEvent('sc_missions_reset', { detail: { removedMissions: missions.length, removedLosses: losses.length, activeMissions: active.length, activeAutoMissions: autoActive.length } }));
  }

  async function handleStatusChange(id, status) {
    const mission = missions.find(m => m.id === id);
    const changedMission = mission ? {
      ...mission,
      status,
      completed_at: status === 'Completed' ? localISOString() : status === 'Saiu da carteira' ? null : mission.completed_at,
      wallet_out_at: status === 'Saiu da carteira' ? localISOString() : null,
      objectives: status === 'Completed' ? (mission.objectives||[]).map(o=>({...o,done:true})) : mission.objectives,
    } : null;
    const statusResult = isMissionScripFailureStatus(status) && changedMission
      ? markMissionScripFailed(changedMission, `Missão marcada como ${status}.`)
      : { mission: changedMission };
    let updatedMission = statusResult.mission || changedMission;
    let updated = missions.map(m => m.id === id ? (updatedMission || m) : m);
    persistMissions(updated);
    if (status === 'Completed' && updatedMission) {
      const rewardResult = await dispatchMissionRewardsToDefaultInventory(updatedMission);
      updatedMission = rewardResult.mission || updatedMission;
      updated = updated.map(item => item.id === id ? updatedMission : item);
      persistMissions(updated);
      setLootMission({ ...updatedMission, status: 'Completed' });
    }
  }

  function handleClockUpdate(id, timerMission) {
    const elapsed = Number(timerMission?.timer_elapsed) || 0;
    persistMissions(missions.map(m => m.id === id ? {
      ...m,
      timer_elapsed: elapsed,
      timer_running: Boolean(timerMission?.timer_running),
      timer_started_at: timerMission?.timer_running ? (timerMission.timer_started_at || null) : null,
    } : m));
  }

  function handleAddLoss(amount,note,date) {
    const entry={id:Date.now(),amount:Number(amount)||0,note:note||'',date:date||todayStr(),created_at:new Date().toISOString()};
    persistLosses([entry,...losses]);
  }
  function handleRemoveLoss(id){ persistLosses(losses.filter(l=>l.id!==id)); }

  function handleLootSave(loot) {
    if (lootMission) {
      persistMissions(missions.map(m => m.id === lootMission.id ? { ...m, loot } : m));
    }
    setLootMission(null);
  }
  function handleLootSkip() {
    setLootMission(null);
  }
  function handleLootUpdate(missionId, loot) {
    persistMissions(missions.map(m => m.id === missionId ? { ...m, loot } : m));
  }

  const today=todayStr();
  const todayM=missions.filter(m=>localDateStr(m.created_at)===today);
  const totalRewards=missions.filter(m=>m.status==='Completed').reduce((a,m)=>a+(m.reward||0),0);
  const activeCount=missions.filter(m=>m.status==='Active').length;
  const buggedCount=missions.filter(m=>m.status==='Bugged').length;
  const pendingAutoCount=missions.filter(hasPendingAutoReward).length;
  const automaticActiveMissions = missions.filter(mission => mission.auto === true && mission.status === 'Active');

  const TABS=[
    {id:'today',   label:'Hoje',          icon:Calendar,  badge:todayM.length>0?String(todayM.length):null},
    {id:'selector', label:'Seletor de Missões', icon:Crosshair, badge:null},
    {id:'history', label:'Histórico',      icon:Clock,     badge:null},
    {id:'stats',   label:'Estatísticas',   icon:BarChart3,  badge:null},
  ];

  return (
    <div style={{display:'flex',flexDirection:'column',height:'100%',overflow:'hidden'}}>
      {/* Modal de loot — aparece sobre tudo */}
      {lootMission&&(
        <LootDistributionModal
          mission={lootMission}
          initialLoot={lootMission.loot}
          onSave={handleLootSave}
          onSkip={handleLootSkip}
        />
      )}

      {/* Header */}
      <div className="page-header">
        <div>
          <div className="page-title">RASTREADOR DE MISSÕES</div>
          <div className="page-subtitle">
            {missions.length} missões · {activeCount} ativas
            {buggedCount>0&&<span style={{marginLeft:8,color:'#e17055'}}>· 🐛 {buggedCount} bugadas</span>}
            {totalRewards>0&&<span style={{marginLeft:8,color:'var(--accent-gold)'}}>· {ptMoney(totalRewards)} aUEC ganhos</span>}
            {pendingAutoCount>0&&<span className="mission-pending-header-count"><AlertTriangle size={11}/> {pendingAutoCount} AUTO sem aUEC</span>}
          </div>
        </div>
      </div>

      <MissionAutoInlinePanel onAutomaticEvent={handleAutomaticEvent} />


      {/* Tabs */}
      <div style={{padding:'0 32px',borderBottom:'1px solid var(--border-subtle)',background:'var(--bg-panel)',display:'flex',flexShrink:0}}>
        {TABS.map(t=>(
          <button key={t.id} onClick={()=>setActiveTab(t.id)} style={{
            display:'flex',alignItems:'center',gap:7,padding:'11px 18px',
            background:'transparent',border:'none',
            borderBottom:`2px solid ${activeTab===t.id?'var(--accent-primary)':'transparent'}`,
            color:activeTab===t.id?'var(--accent-primary)':'var(--text-secondary)',
            fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,
            letterSpacing:'0.06em',textTransform:'uppercase',cursor:'pointer',transition:'all 0.2s',
          }}>
            <t.icon size={13}/>
            {t.label}
            {t.badge&&<span style={{fontFamily:'Share Tech Mono,monospace',fontSize:10,padding:'1px 6px',background:activeTab===t.id?'rgba(56,189,248,0.15)':'rgba(255,255,255,0.05)',borderRadius:8}}>{t.badge}</span>}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="page-body">
        {activeTab==='today'&&(
          <TodayTab missions={missions} losses={losses}
            onSave={handleSave} onDelete={handleDelete}
            onStatusChange={handleStatusChange} onClockUpdate={handleClockUpdate}
            onAddLoss={handleAddLoss} onRemoveLoss={handleRemoveLoss}
            objLibrary={objLibrary} onLootSave={handleLootSave} onLootUpdate={handleLootUpdate} onOpenLoot={setLootMission} missionCatalog={missionCatalog}/>
        )}
        {activeTab==='selector'&&<MissionSelectorTab missions={missions} onSave={handleSave} onDelete={handleDelete} onStatusChange={handleStatusChange} onClockUpdate={handleClockUpdate} onLootUpdate={handleLootUpdate} onOpenLoot={setLootMission} objLibrary={objLibrary} missionCatalog={missionCatalog}/>}
        {activeTab==='history'&&<HistoryTab missions={missions} losses={losses}
          onSave={handleSave} onDelete={handleDelete} onStatusChange={handleStatusChange}
          onClockUpdate={handleClockUpdate} onLootUpdate={handleLootUpdate} onOpenLoot={setLootMission} objLibrary={objLibrary} missionCatalog={missionCatalog}/>}
                {activeTab==='stats'&&<StatsTab missions={missions} losses={losses} onReset={handleResetStatisticsAndHistory}/>}

      </div>
    </div>
  );
}
