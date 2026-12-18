import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  Pickaxe, Plus, Trash2, Edit3, Save, X, Search,
  MapPin, Star, CheckCircle2, Package, FlaskConical,
  ChevronDown, ChevronUp, RefreshCw, AlertTriangle, Archive,
  Gem, Minus, ArrowLeft, Camera, Download, Copy,
  Diamond, Sprout, History
} from 'lucide-react';
import { loadVault, addOreEntry, removeOreEntry, adjustOreEntryQuantity, transferOreEntry, wipeVault, loadVaultHistory, clearVaultHistory, auditVaultHistory, loadOreVaultPreferences, saveOreVaultDefaultDestination, clearOreVaultDefaultDestination, moveAllOreEntriesToLocation, ORE_VAULT_PREFERENCES_UPDATED_EVENT, ORE_VAULT_HISTORY_UPDATED_EVENT } from '../data/oreVault';
import TransferModal from '../components/TransferModal';
import { buildManagedLocationOptions, LOCATIONS_UPDATED_EVENT } from '../data/locations';
import { getOreColor as getSharedOreColor } from '../data/oreColors';
import {
  CARGO_UNITS,
  normalizeCargoUnit,
  isCargoUnit,
  areCargoUnitsCompatible,
  toCargoBase,
  fromCargoBase,
  roundCargo,
  formatCargoNumber,
  cargoInputStep,
  parseCargoInput,
  cargoInputToStorage,
  formatCargoBreakdown,
  cargoEquivalentTotal,
  cargoComposition,
  analyzeCargoQuantityInput,
} from '../data/cargoUnits';
import { summarizeOreVaultByOre, findMixedOreUnits } from '../data/oreVaultAnalytics';

// ── Lista completa de minérios do Star Citizen (atualizada SCMDB/SCMINER 2026) ──
const ORE_DATABASE = {
  // SHIP MINING (Prospector / MOLE / Orion)
  'Minério de Nave': {
    color: '#38bdf8',
    icon: Gem,
    ores: [
      { name:'Agricium',     rarity:'uncommon',  notes:'Bom valor, luas de Crusader' },
      { name:'Aluminium',    rarity:'common',    notes:'Muito comum, baixo valor' },
      { name:'Aslarite',     rarity:'uncommon',  notes:'Pyro e Nyx' },
      { name:'Beryl',        rarity:'rare',      notes:'Alto valor, luas externas' },
      { name:'Bexalite',     rarity:'rare',      notes:'Alto valor, asteroid belts' },
      { name:'Borase',       rarity:'rare',      notes:'Luas de Hurston' },
      { name:'Copper',       rarity:'common',    notes:'Comum, Yela Belt' },
      { name:'Corundum',     rarity:'common',    notes:'Luas de microTech' },
      { name:'Gold',         rarity:'rare',      notes:'Hurston e luas' },
      { name:'Hephaestanite',rarity:'common',    notes:'Luas de Crusader' },
      { name:'Ice',          rarity:'common',    notes:'Luas geladas' },
      { name:'Iron',         rarity:'common',    notes:'Muito comum, baixo valor' },
      { name:'Laranite',     rarity:'uncommon',  notes:'Hurston, bom valor' },
      { name:'Lindinium',    rarity:'epic',      notes:'Raro, alto valor' },
      { name:'Ouratite',     rarity:'epic',      notes:'Muito raro' },
      { name:'Quantainium',  rarity:'legendary', notes:'⚠ INSTÁVEL! Mais valioso do jogo' },
      { name:'Quartz',       rarity:'common',    notes:'Comum, baixo valor' },
      { name:'Riccite',      rarity:'epic',      notes:'Raro, Pyro' },
      { name:'Savrilium',    rarity:'legendary', notes:'Extremamente raro' },
      { name:'Silicon',      rarity:'common',    notes:'Comum, subproduto' },
      { name:'Stileron',     rarity:'legendary', notes:'Extremamente raro' },
      { name:'Taranite',     rarity:'rare',      notes:'microTech, bom valor' },
      { name:'Tin',          rarity:'common',    notes:'Comum, baixo valor' },
      { name:'Titanium',     rarity:'uncommon',  notes:'Bom valor, luas rochosas' },
      { name:'Torite',       rarity:'uncommon',  notes:'Pyro' },
      { name:'Tungsten',     rarity:'uncommon',  notes:'Hurston, médio valor' },
    ],
  },
  // VEHICLE MINING (ROC)
  'Vehicle Mining': {
    color: '#fbbf24',
    icon: Diamond,
    ores: [
      { name:'Beradom',      rarity:'uncommon', notes:'ROC mining' },
      { name:'Carinite',     rarity:'common',   notes:'ROC mining, comum' },
      { name:'Feynmaline',   rarity:'rare',     notes:'ROC mining, raro' },
      { name:'Glacosite',    rarity:'uncommon', notes:'ROC mining, luas geladas' },
    ],
  },
  // FPS MINING (hand mining)
  'FPS Mining': {
    color: '#34d399',
    icon: Diamond,
    ores: [
      { name:'Aphorite',     rarity:'rare',     notes:'Gema, alto valor, sem refino' },
      { name:'Carinite',     rarity:'common',   notes:'FPS mining, comum' },
      { name:'Carinite Pure',rarity:'rare',     notes:'Versão pura do Carinite' },
      { name:'Dolivine',     rarity:'rare',     notes:'Gema, sem refino necessário' },
      { name:'Hadanite',     rarity:'epic',     notes:'Gema mais valiosa do FPS mining' },
      { name:'Jaclium',      rarity:'uncommon', notes:'FPS mining' },
      { name:'Janalite',     rarity:'uncommon', notes:'FPS mining' },
      { name:'Sadaryx',      rarity:'rare',     notes:'FPS mining, raro' },
      { name:'Saldynium',    rarity:'rare',     notes:'FPS mining, raro' },
    ],
  },
  // PLANTAS / FLORES
  'Plants': {
    color: '#55efc4',
    icon: Sprout,
    ores: [
      { name:'Amiant',         rarity:'uncommon', notes:'Planta colhível' },
      { name:'Decari',         rarity:'uncommon', notes:'Planta colhível' },
      { name:'Degnous',        rarity:'uncommon', notes:'Planta colhível' },
      { name:'Flareweed',      rarity:'uncommon', notes:'Planta colhível' },
      { name:'Fotia',          rarity:'rare',     notes:'Planta colhível, rara' },
      { name:'Golden Medmon',  rarity:'rare',     notes:'Planta colhível preciosa' },
      { name:'Heart of the Woods',rarity:'epic',  notes:'Planta muito rara' },
      { name:'Pingala',        rarity:'uncommon', notes:'Planta colhível' },
      { name:'Pitambu',        rarity:'uncommon', notes:'Planta colhível' },
      { name:'Prota',          rarity:'uncommon', notes:'Planta colhível' },
      { name:'Revenant',       rarity:'rare',     notes:'Planta colhível rara' },
      { name:'Sunset Berry',   rarity:'uncommon', notes:'Planta colhível' },
      { name:'Wuotan',         rarity:'rare',     notes:'Planta colhível rara' },
    ],
  },
};

// Todas as categorias
const CATEGORIES = Object.keys(ORE_DATABASE);

// Todos os nomes de minérios (deduplicated)
const ALL_ORE_NAMES = [...new Set(
  Object.values(ORE_DATABASE).flatMap(cat => cat.ores.map(o => o.name))
)].sort();

// Qual categoria pertence um minério
function getOreCategory(name) {
  for (const [cat, data] of Object.entries(ORE_DATABASE)) {
    if (data.ores.some(o => o.name === name)) return cat;
  }
  return null;
}

// Info de um minério específico
function getOreInfo(name) {
  for (const data of Object.values(ORE_DATABASE)) {
    const ore = data.ores.find(o => o.name === name);
    if (ore) return ore;
  }
  return null;
}

const RARITY_COLORS = {
  common:'#7a90b0', uncommon:'#38bdf8', rare:'#fbbf24', epic:'#a29bfe', legendary:'#fb7185'
};

function getOreColor(name) { return getSharedOreColor(name); }

const QUALITY_PRESETS = ['Grade A','Grade B','Grade C','Pristine','High','Medium','Low','Raw'];

// ── Helpers ───────────────────────────────────────────────────────────────────
function ptNum(v, unit = '') {
  return formatCargoNumber(v, isCargoUnit(unit) ? 9 : 3);
}

function quantityLabel(quantity, unit = '') {
  const normalized = normalizeCargoUnit(unit || 'un');
  if (!isCargoUnit(normalized)) return `${ptNum(quantity, normalized)} ${normalized}`;
  const composition = cargoComposition(quantity, normalized);
  return `${formatCargoNumber(composition.scu, 9)} SCU (${composition.text}; ${formatCargoNumber(composition.base, 9)} cSCU)`;
}

function getStoredDisplay(entry) {
  const storedUnit = normalizeCargoUnit(entry?.unit || 'un');
  if (!isCargoUnit(storedUnit)) return { quantity:Number(entry?.quantity || 0) || 0, unit:storedUnit };
  const displayUnit = normalizeCargoUnit(entry?.input_unit || storedUnit);
  const base = toCargoBase(entry?.quantity, storedUnit);
  return { quantity:fromCargoBase(base, displayUnit), unit:displayUnit };
}

function VaultQualitySummary({ entries }) {
  const summaries = useMemo(() => summarizeOreVaultByOre(entries), [entries]);
  const mixedUnits = useMemo(() => findMixedOreUnits(entries), [entries]);
  if (!summaries.length) return null;
  return (
    <div style={{ marginBottom: 14, padding: 12, background: 'rgba(56,189,248,.045)', border: '1px solid rgba(56,189,248,.18)', borderRadius: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8, color: 'var(--accent-primary)', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em' }}><Star size={12} /> Lotes separados por qualidade, unidade e local</div>
      {mixedUnits.length > 0 && <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, marginBottom: 9, padding: '7px 8px', background: 'rgba(251,191,36,.08)', border: '1px solid rgba(251,191,36,.25)', borderRadius: 6, color: 'var(--accent-gold)', fontSize: 10, lineHeight: 1.45 }}><AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 1 }} /><span><strong>Unidades misturadas:</strong> {mixedUnits.map(item => `${item.ore_name} (${item.units.join(' + ')})`).join(', ')}. Os lotes permanecem separados e não são somados silenciosamente.</span></div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(250px,1fr))', gap: 6 }}>
        {summaries.map(summary => <div key={summary.ore_name} style={{ padding: '7px 9px', background: 'rgba(0,0,0,.12)', border: '1px solid var(--border-subtle)', borderRadius: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11, fontWeight: 800, color: getOreColor(summary.ore_name) }}><span>{summary.ore_name}</span><span style={{ color: 'var(--text-muted)', fontSize: 9 }}>{summary.total_entries} entrada(s)</span></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>{summary.lots.map(lot => <span key={lot.key} title={`${lot.location} · ${lot.refined ? 'Refinado' : 'Não refinado'}`} style={{ padding: '2px 5px', borderRadius: 4, background: lot.quality !== '—' ? 'rgba(251,191,36,.1)' : 'rgba(148,163,184,.1)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: 9, fontFamily: 'Share Tech Mono,monospace' }}>Q{lot.quality} · {lot.unit} · {lot.location}</span>)}</div>
        </div>)}
      </div>
    </div>
  );
}

function mergeOreQuantities(existing, incoming) {
  const existingUnit = normalizeCargoUnit(existing.unit || 'un');
  const incomingUnit = normalizeCargoUnit(incoming.unit || 'un');
  if (areCargoUnitsCompatible(existingUnit, incomingUnit)) {
    const unit = existingUnit;
    const totalBase = toCargoBase(existing.quantity, existingUnit) + toCargoBase(incoming.quantity, incomingUnit);
    return { quantity: fromCargoBase(totalBase, unit), unit };
  }
  return { quantity: Number(existing.quantity || 0) + Number(incoming.quantity || 0), unit: existingUnit };
}
function ptDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'});
}

// ── Modal de confirmação de duplicata ─────────────────────────────────────────
function DuplicateModal({ existing, newEntry, onMerge, onNew, onCancel }) {
  return (
    <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.8)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000,padding:16}}>
      <div style={{background:'var(--bg-card)',border:'1px solid rgba(255,200,0,0.4)',borderRadius:12,padding:22,width:'100%',maxWidth:480,boxShadow:'0 20px 60px rgba(0,0,0,0.7)'}}>
        <div style={{display:'flex',alignItems:'center',gap:9,marginBottom:6}}>
          <AlertTriangle size={16} style={{color:'var(--accent-gold)'}}/>
          <span style={{fontFamily:'Michroma,sans-serif',fontSize:12,fontWeight:700,color:'var(--accent-gold)',letterSpacing:'0.06em'}}>MINÉRIO DUPLICADO DETECTADO</span>
        </div>
        <div style={{fontSize:11,color:'var(--text-secondary)',marginBottom:16,lineHeight:1.6}}>
          Você já tem <strong style={{color:'var(--text-primary)'}}>{existing.ore_name}</strong>
          {existing.quality ? <span> com qualidade <strong style={{color:'var(--accent-gold)'}}>{existing.quality}</strong></span> : ''} registrado
          (              {quantityLabel(existing.quantity, existing.unit)} em {existing.location||'—'}).

          <br/>O que deseja fazer?
        </div>

        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,marginBottom:12}}>
          <div style={{padding:'10px',background:'rgba(52,211,153,0.06)',border:'1px solid rgba(52,211,153,0.2)',borderRadius:7}}>
            <div style={{fontSize:10,fontWeight:700,color:'var(--accent-green)',textTransform:'uppercase',marginBottom:5}}>Somar ao existente</div>
            <div style={{fontSize:12,color:'var(--text-secondary)'}}>
              {quantityLabel(existing.quantity, existing.unit)} + {quantityLabel(newEntry.quantity, newEntry.unit)} = <strong style={{color:'var(--accent-green)'}}>{(() => { const merged = mergeOreQuantities(existing, newEntry); return quantityLabel(merged.quantity, merged.unit); })()}</strong>
            </div>
          </div>
          <div style={{padding:'10px',background:'rgba(56,189,248,0.06)',border:'1px solid rgba(56,189,248,0.2)',borderRadius:7}}>
            <div style={{fontSize:10,fontWeight:700,color:'var(--accent-primary)',textTransform:'uppercase',marginBottom:5}}>Novo registro separado</div>
            <div style={{fontSize:12,color:'var(--text-secondary)'}}>
              Cria entrada independente com {quantityLabel(newEntry.quantity, newEntry.unit)}
            </div>
          </div>
        </div>

        <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
          <button onClick={onCancel} style={{padding:'7px 14px',background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:6,color:'var(--text-secondary)',fontFamily:'"Exo 2",sans-serif',fontSize:11,fontWeight:700,cursor:'pointer',textTransform:'uppercase'}}>Cancelar</button>
          <button onClick={onNew} style={{padding:'7px 14px',background:'rgba(56,189,248,0.1)',border:'1px solid rgba(56,189,248,0.3)',borderRadius:6,color:'var(--accent-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:11,fontWeight:700,cursor:'pointer',textTransform:'uppercase'}}>Novo Separado</button>
          <button onClick={onMerge} style={{display:'flex',alignItems:'center',gap:5,padding:'7px 14px',background:'rgba(52,211,153,0.1)',border:'1px solid rgba(52,211,153,0.3)',borderRadius:6,color:'var(--accent-green)',fontFamily:'"Exo 2",sans-serif',fontSize:11,fontWeight:700,cursor:'pointer',textTransform:'uppercase'}}>
            <Plus size={11}/> Somar
          </button>
        </div>
      </div>
    </div>
  );
}

// ── OreForm ───────────────────────────────────────────────────────────────────
function OreForm({ initial, onSave, onCancel, preselectedOre, locationsVersion = 0, defaultDestination = null }) {
  const empty = { id:null, ore_name:preselectedOre||'', quantity:'', unit:'un', quality:'', location:defaultDestination?.label || '', refined:false, notes:'' };
  const [d, setD] = useState(() => {
    if (!initial) return empty;
    const display = getStoredDisplay(initial);
    return {...initial, unit:display.unit, quantity:String(display.quantity ?? '')};
  });
  const [showQP, setShowQP] = useState(false);
  const [advancedUnit, setAdvancedUnit] = useState(() => Boolean(initial && ['mSCU','μSCU'].includes(normalizeCargoUnit(initial.unit || ''))));
  const [error, setError]   = useState('');
  const set = (k,v) => setD(p=>({...p,[k]:v}));
  const cargoMode = isCargoUnit(d.unit);

  const oreInfo = getOreInfo(d.ore_name);
  const oreCat  = getOreCategory(d.ore_name);
  const quantityAnalysis = useMemo(() => analyzeCargoQuantityInput(d.quantity, d.unit), [d.quantity, d.unit]);
  const LOCATIONS = useMemo(() => buildManagedLocationOptions(), [locationsVersion]);

  const IS = {width:'100%',padding:'8px 10px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:13,outline:'none'};
  const SS = {...IS,appearance:'none',WebkitAppearance:'none',backgroundImage:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%237a90b0' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",backgroundRepeat:'no-repeat',backgroundPosition:'right 7px center',paddingRight:26};
  const LS = {fontSize:10,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.08em',display:'block',marginBottom:4};

  function handleSave() {
    if (!d.ore_name.trim()) { setError('Nome do minério obrigatório.'); return; }
    const qty = parseCargoInput(d.quantity, d.unit);
    if (!Number.isFinite(qty) || qty <= 0) { setError('Quantidade deve ser maior que zero.'); return; }
    const normalizedUnit = normalizeCargoUnit(d.unit || 'un');
    const storage = isCargoUnit(normalizedUnit)
      ? cargoInputToStorage(qty, normalizedUnit)
      : { quantity: qty, unit: normalizedUnit, inputUnit: normalizedUnit };
    onSave({
      ...d,
      unit: storage.unit,
      input_unit: storage.inputUnit,
      ore_name:d.ore_name.trim(),
      quantity:roundCargo(storage.quantity),
    });
  }

  return (
    <div style={{background:'var(--bg-card)',border:'1px solid var(--border-normal)',borderRadius:10,padding:18,marginBottom:14}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:14}}>
        <div style={{fontFamily:'Michroma,sans-serif',fontSize:13,fontWeight:700,color:'var(--text-primary)',letterSpacing:'0.06em',display:'flex',alignItems:'center',gap:7}}>
          <Pickaxe size={15} style={{color:'var(--accent-primary)'}}/> {initial?.id?'EDITAR ENTRADA':'NOVO MINÉRIO NO BAÚ'}
        </div>
        <button onClick={onCancel} style={{background:'none',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-secondary)',cursor:'pointer',padding:'4px 8px'}}><X size={13}/></button>
      </div>

      {/* Info do minério selecionado */}
      {oreInfo && (
        <div style={{marginBottom:12,padding:'7px 12px',background:oreCat?`${ORE_DATABASE[oreCat].color}11`:'rgba(255,255,255,0.03)',border:`1px solid ${oreCat?ORE_DATABASE[oreCat].color+'33':'var(--border-subtle)'}`,borderRadius:6,fontSize:11,display:'flex',alignItems:'center',gap:10}}>
          {oreCat && (() => { const CatIcon = ORE_DATABASE[oreCat].icon; return <CatIcon size={15} strokeWidth={1.5} style={{color:ORE_DATABASE[oreCat].color,flexShrink:0}}/>; })()}
          <div>
            <span style={{fontWeight:700,color:'var(--text-primary)'}}>{d.ore_name}</span>
            {oreInfo.rarity && <span style={{marginLeft:8,fontSize:9,padding:'1px 5px',borderRadius:3,background:`${RARITY_COLORS[oreInfo.rarity]}22`,color:RARITY_COLORS[oreInfo.rarity],fontWeight:700}}>{oreInfo.rarity.toUpperCase()}</span>}
            {oreInfo.notes && <div style={{color:'var(--text-muted)',marginTop:2}}>{oreInfo.notes}</div>}
          </div>
        </div>
      )}

      <div style={{display:'grid',gridTemplateColumns:'2fr 120px 100px',gap:9,marginBottom:9}}>
        <div>
          <label style={LS}>Minério *</label>
          <input style={IS} list="ore-list-form" value={d.ore_name} onChange={e=>set('ore_name', e.target.value)} placeholder="ex: Caranite, Quantainium..."/>
          <datalist id="ore-list-form">{ALL_ORE_NAMES.map(o=><option key={o} value={o}/>)}</datalist>
        </div>
        <div>
          <label style={LS}>{cargoMode ? 'Quantidade mostrada no jogo *' : 'Quantidade *'}</label>
          <input style={{...IS,fontSize:15,fontWeight:700,borderColor:cargoMode?'rgba(56,189,248,0.45)':'var(--border-subtle)'}} type="text" inputMode="decimal" value={d.quantity} onChange={e=>set('quantity',e.target.value)} placeholder={cargoMode ? (d.unit === 'SCU' ? 'ex: 0,677' : 'ex: 67,7') : 'ex: 16'}/>
          {cargoMode && <div style={{marginTop:4,fontSize:9,color:'var(--accent-primary)',lineHeight:1.45}}>Digite exatamente o número e selecione a unidade exibida no jogo. <strong>1 SCU = 100 cSCU</strong>. Atenção: <strong>543 cSCU = 5,43 SCU</strong>; já <strong>0,543 SCU = 54,3 cSCU</strong>.</div>}
        </div>
        <div>
          <label style={LS}>Unidade de medida</label>
          <select style={SS} value={d.unit} onChange={e=>set('unit',e.target.value)}>
            <option value="un">un — quantidade de itens</option>
            <option value="SCU">SCU</option>
            <option value="cSCU">cSCU</option>
            <option value="mSCU">mSCU</option>
            <option value="μSCU">μSCU</option>
            <option value="kg">kg</option>
          </select>
          <div style={{marginTop:4,fontSize:9,color:'var(--text-muted)'}}>{d.unit === 'un' ? 'Use para Feynmaline, gemas e itens contados por unidade.' : d.unit === 'SCU' ? 'Use o valor SCU exibido no jogo; o cadastro também mostrará o restante em cSCU.' : d.unit === 'cSCU' ? 'Use quando o jogo mostrar cSCU; 100 cSCU formam 1 SCU.' : 'A quantidade será convertida e comparada como carga.'}</div>
        </div>
      </div>

      {quantityAnalysis.applicable && quantityAnalysis.valid && (
        <div style={{marginTop:-2,marginBottom:10,padding:'10px 11px',borderRadius:8,border:`1px solid ${quantityAnalysis.severity==='warning'?'rgba(251,191,36,0.42)':'rgba(56,189,248,0.22)'}`,background:quantityAnalysis.severity==='warning'?'rgba(251,191,36,0.07)':'rgba(56,189,248,0.05)',color:'var(--text-secondary)',fontSize:11}}>
          <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:8}}>
            {quantityAnalysis.severity==='warning' ? <AlertTriangle size={13} style={{color:'var(--accent-gold)'}}/> : <CheckCircle2 size={13} style={{color:'var(--accent-primary)'}}/>}
            <strong style={{fontSize:10,color:quantityAnalysis.severity==='warning'?'var(--accent-gold)':'var(--accent-primary)',textTransform:'uppercase',letterSpacing:'0.06em'}}>Conferência da quantidade</strong>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:6}}>
            <div style={{padding:'7px 8px',background:'rgba(0,0,0,0.12)',border:'1px solid var(--border-subtle)',borderRadius:5}}>
              <div style={{fontSize:8,color:'var(--text-muted)',textTransform:'uppercase',marginBottom:3}}>Você digitou</div>
              <strong style={{fontFamily:'Share Tech Mono,monospace',fontSize:12,color:'var(--text-primary)',wordBreak:'break-word'}}>{formatCargoNumber(quantityAnalysis.input, 9)} {quantityAnalysis.unit}</strong>
            </div>
            <div style={{padding:'7px 8px',background:'rgba(0,0,0,0.12)',border:'1px solid var(--border-subtle)',borderRadius:5}}>
              <div style={{fontSize:8,color:'var(--text-muted)',textTransform:'uppercase',marginBottom:3}}>Total em SCU</div>
              <strong style={{fontFamily:'Share Tech Mono,monospace',fontSize:12,color:'var(--accent-primary)',wordBreak:'break-word'}}>{formatCargoNumber(quantityAnalysis.scu, 9)} SCU</strong>
            </div>
            <div style={{padding:'7px 8px',background:'rgba(52,211,153,0.06)',border:'1px solid rgba(52,211,153,0.2)',borderRadius:5}}>
              <div style={{fontSize:8,color:'var(--text-muted)',textTransform:'uppercase',marginBottom:3}}>Valor interno, sem perda</div>
              <strong style={{fontFamily:'Share Tech Mono,monospace',fontSize:12,color:'var(--accent-green)',wordBreak:'break-word'}}>{formatCargoNumber(quantityAnalysis.cscu, 9)} cSCU</strong>
            </div>
          </div>
          {(() => {
            const composition = cargoComposition(quantityAnalysis.input, quantityAnalysis.unit);
            return <div style={{marginTop:8,padding:'7px 9px',borderRadius:5,background:'rgba(255,255,255,0.03)',border:'1px solid var(--border-subtle)',fontSize:10,color:'var(--text-secondary)'}}>
              <strong style={{color:'var(--text-primary)'}}>Cálculo em SCU:</strong> {composition.formulaText} <span style={{color:'var(--text-muted)'}}>({composition.cscuText})</span>
            </div>;
          })()}
          {quantityAnalysis.suggestedUnit && (
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginTop:8,paddingTop:8,borderTop:'1px solid var(--border-subtle)',flexWrap:'wrap'}}>
              <span style={{fontSize:10,color:'var(--accent-gold)'}}>Confira a unidade: este valor pode ter sido digitado na unidade errada.</span>
              <button type="button" onClick={()=>{set('unit',quantityAnalysis.suggestedUnit);set('quantity',quantityAnalysis.suggestedValue);}} style={{padding:'5px 8px',background:'rgba(251,191,36,0.11)',border:'1px solid rgba(251,191,36,0.35)',borderRadius:4,color:'var(--accent-gold)',cursor:'pointer',fontFamily:'"Exo 2",sans-serif',fontSize:10,fontWeight:700}}>
                Trocar para {quantityAnalysis.suggestedUnit} · {formatCargoNumber(quantityAnalysis.suggestedValue, 9)}
              </button>
            </div>
          )}
        </div>
      )}

      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr auto',gap:9,marginBottom:9,alignItems:'end'}}>
        <div>
          <label style={LS}>Qualidade <span style={{fontWeight:500,textTransform:'none',letterSpacing:0}}>(ex.: 916)</span></label>
          <div style={{fontSize:9,color:'var(--text-muted)',marginBottom:4}}>A qualidade é separada da quantidade e não participa da conversão SCU/cSCU.</div>
          <div style={{position:'relative'}}>
            <input style={IS} value={d.quality} onChange={e=>set('quality',e.target.value)}
              onFocus={()=>setShowQP(true)} onBlur={()=>setTimeout(()=>setShowQP(false),150)}
              placeholder="ex: Grade A, 94%, Pristine..."/>
            {showQP && (
              <div style={{position:'absolute',top:'100%',left:0,right:0,background:'var(--bg-card)',border:'1px solid var(--border-normal)',borderRadius:6,zIndex:50,overflow:'hidden',boxShadow:'0 8px 20px rgba(0,0,0,0.4)'}}>
                {QUALITY_PRESETS.map(q=>(
                  <button key={q} onMouseDown={()=>set('quality',q)} style={{display:'block',width:'100%',textAlign:'left',padding:'6px 12px',background:'none',border:'none',borderBottom:'1px solid var(--border-subtle)',color:'var(--text-secondary)',cursor:'pointer',fontSize:12,fontFamily:'"Exo 2",sans-serif'}}>{q}</button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div>
          <label style={LS}>Local onde guardou</label>
          <select style={SS} value={d.location} onChange={e=>set('location',e.target.value)}>
            <option value="">— Selecionar —</option>
            {d.location && !LOCATIONS.some(option => option.location_name === d.location) && (
              <option value={d.location}>{d.location} (legado)</option>
            )}
            {LOCATIONS.map(option => (
              <option key={option.key} value={option.location_name}>{option.label}</option>
            ))}
          </select>
        </div>
        <button onClick={()=>set('refined',!d.refined)} style={{display:'flex',alignItems:'center',gap:7,padding:'8px 12px',background:d.refined?'rgba(52,211,153,0.1)':'transparent',border:`1px solid ${d.refined?'rgba(52,211,153,0.4)':'var(--border-subtle)'}`,borderRadius:5,color:d.refined?'var(--accent-green)':'var(--text-muted)',cursor:'pointer',fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,textTransform:'uppercase',whiteSpace:'nowrap',marginBottom:2}}>
          <FlaskConical size={13}/>{d.refined?'Refinado ✓':'Refinado?'}
        </button>
      </div>

      <div style={{marginBottom:12}}>
        <label style={LS}>Notas</label>
        <textarea value={d.notes||''} onChange={e=>set('notes',e.target.value)} placeholder="Observações..."
          style={{width:'100%',minHeight:40,padding:'7px 10px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:12,outline:'none',resize:'vertical',boxSizing:'border-box'}}/>
      </div>

      {error && <div style={{color:'var(--accent-red)',fontSize:12,marginBottom:9,display:'flex',alignItems:'center',gap:6}}><AlertTriangle size={13}/>{error}</div>}

      <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
        <button onClick={onCancel} style={{padding:'8px 16px',background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:6,color:'var(--text-secondary)',fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,cursor:'pointer',textTransform:'uppercase'}}>Cancelar</button>
        <button onClick={handleSave} style={{display:'flex',alignItems:'center',gap:6,padding:'8px 18px',background:'rgba(52,211,153,0.1)',border:'1px solid rgba(52,211,153,0.3)',borderRadius:6,color:'var(--accent-green)',fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,cursor:'pointer',textTransform:'uppercase'}}>
          <Save size={13}/> {initial?.id?'Salvar':'Adicionar ao Baú'}
        </button>
      </div>
    </div>
  );
}

// ── OreCard com +/- inline ────────────────────────────────────────────────────
function OreCard({ entry, onEdit, onDelete, onAdjustQty, transferDestinations, onTransfer }) {
  const [delConf,  setDelConf]  = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [adjMode,  setAdjMode]  = useState(false);
  const [adjVal,   setAdjVal]   = useState('');
  const [adjType,  setAdjType]  = useState('add'); // add | sub
  const color   = getOreColor(entry.ore_name);
  const oreInfo = getOreInfo(entry.ore_name);
  const oreCat  = getOreCategory(entry.ore_name);

  function applyAdj() {
    const n = parseCargoInput(adjVal, entry.unit);
    if (!n || n <= 0) return;
    const newQty = adjType==='add' ? entry.quantity+n : Math.max(0, entry.quantity-n);
    onAdjustQty(entry.id, newQty);
    setAdjMode(false); setAdjVal('');
  }

  return (
    <div style={{background:'var(--bg-card)',border:`1px solid ${color}33`,borderLeft:`3px solid ${color}`,borderRadius:8,padding:'11px 13px',overflow:'hidden'}}>
      <div style={{display:'flex',alignItems:'center',gap:10}}>
        {/* Dot de cor */}
        <div style={{width:32,height:32,borderRadius:'50%',background:`${color}22`,border:`1px solid ${color}44`,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,fontSize:14}}>
          {(() => { const CatIcon = oreCat ? ORE_DATABASE[oreCat]?.icon : Pickaxe; return CatIcon ? <CatIcon size={15} strokeWidth={1.5} style={{color}}/> : null; })()}
        </div>
        {/* Info */}
        <div style={{flex:1,minWidth:0}}>
          <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginBottom:2}}>
            <span style={{fontFamily:'"Exo 2",sans-serif',fontSize:13,fontWeight:700,color}}>{entry.ore_name}</span>
            {entry.refined && <span title="Este minério foi marcado como refinado" style={{fontSize:9,padding:'2px 7px',borderRadius:4,background:'rgba(52,211,153,0.14)',color:'var(--accent-green)',border:'1px solid rgba(52,211,153,0.4)',fontWeight:800,letterSpacing:'0.04em'}}>REFINADO ✓</span>}
            {entry.quality && <span style={{fontSize:9,padding:'1px 5px',borderRadius:3,background:'rgba(255,200,0,0.1)',color:'var(--accent-gold)',border:'1px solid rgba(255,200,0,0.25)',fontWeight:700}}>★ {entry.quality}</span>}
            {oreInfo?.rarity && <span style={{fontSize:9,padding:'1px 5px',borderRadius:3,background:`${RARITY_COLORS[oreInfo.rarity]}18`,color:RARITY_COLORS[oreInfo.rarity],fontWeight:700}}>{oreInfo.rarity}</span>}
          </div>
          <div style={{display:'flex',gap:10,fontSize:10,color:'var(--text-muted)',flexWrap:'wrap'}}>
            {entry.location && <span style={{display:'flex',alignItems:'center',gap:3}}><MapPin size={9}/>{entry.location}</span>}
            <span style={{color:'var(--text-secondary)',fontFamily:'Share Tech Mono,monospace'}}>{ptDate(entry.created_at)}</span>
            {entry.notes && <span style={{fontStyle:'italic'}}>{entry.notes}</span>}
          </div>
        </div>
        {/* Quantidade */}
        <div style={{textAlign:'right',flexShrink:0}}>
          {(() => {
            const display = getStoredDisplay(entry);
            const storedUnit = normalizeCargoUnit(entry.unit || 'un');
            const isStoredCargo = isCargoUnit(storedUnit);
            const composition = isStoredCargo ? cargoComposition(entry.quantity, storedUnit) : null;
            return <>
              <div style={{fontFamily:'Michroma,sans-serif',fontSize:18,fontWeight:800,color,lineHeight:1}}>{isStoredCargo ? `${formatCargoNumber(composition.scu, 9)} SCU` : `${ptNum(display.quantity, display.unit)} ${display.unit}`}</div>
              {isStoredCargo ? <>
                <div style={{fontSize:9,color:'var(--text-secondary)',marginTop:3,whiteSpace:'nowrap'}}>{composition.text}</div>
                <div style={{fontSize:9,color:'var(--text-muted)',marginTop:2,whiteSpace:'nowrap'}}>{formatCargoNumber(composition.base, 9)} cSCU interno</div>
              </> : <div style={{fontSize:10,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.06em'}}>{display.unit}</div>}
              {isStoredCargo && display.unit !== storedUnit && <div style={{fontSize:9,color:'var(--text-secondary)',marginTop:3,whiteSpace:'nowrap'}}>= entrada: {ptNum(display.quantity, display.unit)} {display.unit}</div>}
            </>;
          })()}
        </div>
        {/* Ações */}
        <div style={{display:'flex',gap:4,flexShrink:0}}>
          {/* Transferir */}
          <button onClick={()=>setShowTransfer(true)} disabled={Number(entry.quantity)<=0} title="Transferir para..."
            style={{width:26,height:26,borderRadius:4,border:'1px solid rgba(56,189,248,0.25)',background:'rgba(56,189,248,0.07)',color:'var(--accent-primary)',cursor:Number(entry.quantity)>0?'pointer':'not-allowed',display:'flex',alignItems:'center',justifyContent:'center',opacity:Number(entry.quantity)>0?1:0.5}}>
            <MapPin size={11}/>
          </button>
          {/* +/- toggle */}
          <button onClick={()=>{setAdjMode(!adjMode);setAdjVal('');}} title={`Ajustar quantidade em ${entry.unit || 'un'}`}
            style={{width:26,height:26,borderRadius:4,border:`1px solid ${adjMode?'rgba(56,189,248,0.4)':'var(--border-normal)'}`,background:adjMode?'rgba(56,189,248,0.1)':'rgba(255,255,255,0.03)',color:adjMode?'var(--accent-primary)':'var(--text-muted)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',fontSize:14,fontWeight:700}}>
            ±
          </button>
          <button onClick={()=>onEdit(entry)} style={{width:26,height:26,borderRadius:4,border:'1px solid var(--border-normal)',background:'rgba(56,189,248,0.06)',color:'var(--accent-primary)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
            <Edit3 size={11}/>
          </button>
          {delConf ? (
            <div style={{display:'flex',gap:3,alignItems:'center'}}>
              <button onClick={()=>onDelete(entry.id)} style={{padding:'2px 6px',background:'rgba(251,113,133,0.15)',border:'1px solid rgba(251,113,133,0.4)',borderRadius:3,color:'var(--accent-red)',cursor:'pointer',fontSize:10,fontWeight:700}}>Sim</button>
              <button onClick={()=>setDelConf(false)} style={{padding:'2px 6px',background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:3,color:'var(--text-secondary)',cursor:'pointer',fontSize:10}}>Não</button>
            </div>
          ) : (
            <button onClick={()=>setDelConf(true)} style={{width:26,height:26,borderRadius:4,border:'1px solid rgba(251,113,133,0.2)',background:'rgba(251,113,133,0.06)',color:'var(--accent-red)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
              <Trash2 size={11}/>
            </button>
          )}
        </div>
      </div>

      {/* Painel de ajuste inline */}
      {adjMode && (
        <div style={{marginTop:8,padding:'9px 10px',background:'rgba(56,189,248,0.05)',border:'1px solid rgba(56,189,248,0.2)',borderRadius:6,display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
          <div style={{width:'100%',display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
            <span style={{fontSize:10,fontWeight:700,color:'var(--accent-primary)',textTransform:'uppercase',letterSpacing:'0.08em'}}>Ajustar quantidade</span>
            <span style={{fontSize:10,color:'var(--text-secondary)',fontFamily:'Share Tech Mono,monospace'}}>Atual: {ptNum(entry.quantity, entry.unit)} {entry.unit || 'un'} · todos os valores abaixo estão em {entry.unit || 'un'}</span>
          </div>
          {/* Toggle add/sub */}
          <div style={{display:'flex',borderRadius:5,overflow:'hidden',border:'1px solid var(--border-subtle)'}}>
            <button onClick={()=>setAdjType('add')} style={{padding:'4px 10px',background:adjType==='add'?'rgba(52,211,153,0.15)':'transparent',border:'none',borderRight:'1px solid var(--border-subtle)',color:adjType==='add'?'var(--accent-green)':'var(--text-muted)',cursor:'pointer',fontSize:11,fontWeight:700,fontFamily:'"Exo 2",sans-serif',textTransform:'uppercase'}}>
              + Adicionar {entry.unit || 'un'}
            </button>
            <button onClick={()=>setAdjType('sub')} style={{padding:'4px 10px',background:adjType==='sub'?'rgba(251,113,133,0.12)':'transparent',border:'none',color:adjType==='sub'?'var(--accent-red)':'var(--text-muted)',cursor:'pointer',fontSize:11,fontWeight:700,fontFamily:'"Exo 2",sans-serif',textTransform:'uppercase'}}>
              − Remover {entry.unit || 'un'}
            </button>
          </div>
          {/* Atalhos rápidos */}
          {[1,5,10,25,50].map(n=>(
            <button key={n} onClick={()=>onAdjustQty(entry.id, adjType==='add'?entry.quantity+n:Math.max(0,entry.quantity-n))}
              style={{padding:'3px 8px',background:adjType==='add'?'rgba(52,211,153,0.08)':'rgba(251,113,133,0.08)',border:`1px solid ${adjType==='add'?'rgba(52,211,153,0.2)':'rgba(251,113,133,0.2)'}`,borderRadius:4,color:adjType==='add'?'var(--accent-green)':'var(--accent-red)',cursor:'pointer',fontSize:11,fontFamily:'Share Tech Mono,monospace'}}>
              {adjType==='add'?'+':'-'}{n} {entry.unit || 'un'}
            </button>
          ))}
          {/* Input manual */}
          <div style={{display:'flex',alignItems:'center',gap:0,border:'1px solid var(--border-subtle)',borderRadius:4,overflow:'hidden',background:'var(--bg-base)'}}>
            <input type="text" inputMode="decimal" value={adjVal} onChange={e=>setAdjVal(e.target.value)}
              onKeyDown={e=>e.key==='Enter'&&applyAdj()}
              placeholder={`Quantidade em ${entry.unit || 'un'}`}
              aria-label={`Quantidade para ${adjType==='add'?'adicionar':'remover'} em ${entry.unit || 'un'}`}
              style={{width:115,padding:'4px 7px',background:'transparent',border:'none',color:'var(--text-primary)',fontFamily:'Share Tech Mono,monospace',fontSize:12,outline:'none',textAlign:'center'}}/>
            <span style={{padding:'4px 7px',borderLeft:'1px solid var(--border-subtle)',color:'var(--accent-gold)',fontFamily:'Share Tech Mono,monospace',fontSize:11,fontWeight:700,whiteSpace:'nowrap'}}>{entry.unit || 'un'}</span>
          </div>
          <button onClick={applyAdj} style={{display:'flex',alignItems:'center',gap:4,padding:'4px 10px',background:adjType==='add'?'rgba(52,211,153,0.1)':'rgba(251,113,133,0.1)',border:`1px solid ${adjType==='add'?'rgba(52,211,153,0.3)':'rgba(251,113,133,0.3)'}`,borderRadius:4,color:adjType==='add'?'var(--accent-green)':'var(--accent-red)',cursor:'pointer',fontSize:11,fontWeight:700,fontFamily:'"Exo 2",sans-serif',textTransform:'uppercase'}}>
            <CheckCircle2 size={10}/> OK
          </button>
          <button onClick={()=>{setAdjMode(false);setAdjVal('');}} style={{width:24,height:24,background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:4,color:'var(--text-muted)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
            <X size={10}/>
          </button>
        </div>
      )}
      {showTransfer && (
        <TransferModal
          itemName={entry.ore_name}
          quantity={entry.quantity}
          unit={entry.unit}
          decimal={isCargoUnit(entry.unit) || entry.unit === 'kg'}
          destinations={transferDestinations}
          currentKey={entry.location || ''}
          onCancel={()=>setShowTransfer(false)}
          onConfirm={({destination, quantity})=>{onTransfer(entry, destination, quantity);setShowTransfer(false);}}
        />
      )}
    </div>
  );
}

// ── Geração de imagem do Baú (tabela em PNG para compartilhar) ───────────────
async function generateVaultImage(summary) {
  try { await document.fonts.ready; } catch { /* segue mesmo assim */ }

  // Agrupar por categoria de minério (mesma organização do baú)
  const grouped = CATEGORIES.map(cat => ({
    cat,
    color: ORE_DATABASE[cat].color,
    items: summary.filter(s => getOreCategory(s.name) === cat).sort((a,b)=>b.total-a.total),
  })).filter(g => g.items.length > 0);

  const uncategorized = summary.filter(s => !getOreCategory(s.name));
  if (uncategorized.length) grouped.push({ cat:'Outros', color:'#7a90b0', items:uncategorized });

  const WIDTH = 760;
  const PAD = 28;
  const ROW_H = 36;
  const SECTION_H = 32;
  const HEADER_H = 78;
  const FOOTER_H = 50;

  const totalRows = grouped.reduce((a,g)=>a+g.items.length,0);
  const height = HEADER_H + grouped.length*SECTION_H + totalRows*ROW_H + FOOTER_H + PAD;

  const canvas = document.createElement('canvas');
  const scale = 2; // retina, texto nítido
  canvas.width = WIDTH*scale;
  canvas.height = height*scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.textBaseline = 'top';

  // Fundo
  const bg = ctx.createLinearGradient(0,0,0,height);
  bg.addColorStop(0,'#0d1220'); bg.addColorStop(1,'#080b12');
  ctx.fillStyle = bg;
  ctx.fillRect(0,0,WIDTH,height);
  ctx.strokeStyle = 'rgba(56,189,248,0.3)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5,0.5,WIDTH-1,height-1);

  let y = PAD;
  const totalTypes = summary.length;
  const totalEntradas = summary.reduce((a,s)=>a+s.entries,0);

  ctx.fillStyle = '#fbbf24';
  ctx.font = '800 20px Michroma, sans-serif';
  ctx.fillText('⛏ BAÚ DE MINÉRIO', PAD, y);
  y += 27;
  ctx.fillStyle = '#7a90b0';
  ctx.font = '600 12px Exo 2, sans-serif';
  ctx.fillText(`${totalTypes} tipo${totalTypes!==1?'s':''} · ${totalEntradas} entrada${totalEntradas!==1?'s':''} · gerado em ${new Date().toLocaleString('pt-BR')}`, PAD, y);
  y += 22;
  ctx.strokeStyle = 'rgba(56,189,248,0.15)';
  ctx.beginPath(); ctx.moveTo(PAD,y); ctx.lineTo(WIDTH-PAD,y); ctx.stroke();
  y += 12;

  grouped.forEach(g => {
    ctx.fillStyle = `${g.color}18`;
    ctx.fillRect(PAD-10, y, WIDTH-2*(PAD-10), SECTION_H-6);
    ctx.fillStyle = g.color;
    ctx.font = '700 13px Michroma, sans-serif';
    ctx.fillText(g.cat.toUpperCase(), PAD, y+7);
    y += SECTION_H;

    g.items.forEach((it,i) => {
      if (i%2===1) {
        ctx.fillStyle = 'rgba(255,255,255,0.02)';
        ctx.fillRect(PAD-10, y, WIDTH-2*(PAD-10), ROW_H);
      }
      ctx.fillStyle = g.color;
      ctx.beginPath(); ctx.arc(PAD+2, y+ROW_H/2, 4, 0, Math.PI*2); ctx.fill();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#e8f0ff';
      ctx.font = '600 14px Exo 2, sans-serif';
      ctx.fillText(it.displayName || it.name, PAD+16, y+7);
      ctx.fillStyle = '#3d5070';
      ctx.font = '400 10px Exo 2, sans-serif';
      let sub = `${it.entries} entrada${it.entries!==1?'s':''}`;
      if (it.refined>0) sub += ` · ${it.refined} refinada${it.refined!==1?'s':''}`;
      if (it.quality) sub += ` · qualidade: ${it.quality}`;
      if (it.location) sub += ` · ${it.location}`;
      ctx.fillText(sub, PAD+16, y+23);

      ctx.textAlign = 'right';
      ctx.fillStyle = g.color;
      ctx.font = '800 16px "Share Tech Mono", monospace';
      ctx.fillText(ptNum(it.total, it.unit), WIDTH-PAD, y+6);
      ctx.fillStyle = '#7a90b0';
      ctx.font = '600 9px Exo 2, sans-serif';
      ctx.fillText((it.unit||'un').toUpperCase(), WIDTH-PAD, y+24);
      ctx.textAlign = 'left';

      y += ROW_H;
    });
  });

  y += 10;
  ctx.strokeStyle = 'rgba(56,189,248,0.15)';
  ctx.beginPath(); ctx.moveTo(PAD,y); ctx.lineTo(WIDTH-PAD,y); ctx.stroke();
  y += 14;
  ctx.fillStyle = '#3d5070';
  ctx.font = '600 10px Exo 2, sans-serif';
  ctx.fillText('Gerado por Companheiro Emoto — Star Citizen Companion App', PAD, y);

  return canvas.toDataURL('image/png');
}

function ImageOptionsModal({ entries, onClose, onGenerate }) {
  const oreNames = [...new Set(entries.map(entry => entry.ore_name).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const qualityByOre = useMemo(() => Object.fromEntries(oreNames.map(name => [name, [...new Set(entries.filter(entry => entry.ore_name === name).map(entry => String(entry.quality || '—')))].sort((a, b) => a.localeCompare(b, 'pt-BR'))])), [entries, oreNames.join('|')]);
  const [selectedOres, setSelectedOres] = useState(() => new Set(oreNames.slice(0, 1)));
  const [selectedQualities, setSelectedQualities] = useState(() => Object.fromEntries(oreNames.map(name => [name, new Set(qualityByOre[name] || [])])));

  useEffect(() => {
    setSelectedOres(previous => new Set([...previous].filter(name => oreNames.includes(name))));
    setSelectedQualities(previous => Object.fromEntries(oreNames.map(name => [name, previous[name] ? new Set([...previous[name]].filter(quality => (qualityByOre[name] || []).includes(quality))) : new Set(qualityByOre[name] || [])])));
  }, [entries, oreNames.join('|')]);

  function toggleOre(name) {
    setSelectedOres(previous => {
      const next = new Set(previous);
      if (next.has(name)) next.delete(name); else next.add(name);
      return next;
    });
  }

  function toggleQuality(oreName, quality) {
    setSelectedQualities(previous => {
      const next = Object.fromEntries(Object.entries(previous).map(([name, values]) => [name, new Set(values)]));
      if (!next[oreName]) next[oreName] = new Set();
      if (next[oreName].has(quality)) next[oreName].delete(quality); else next[oreName].add(quality);
      return next;
    });
  }

  const matchingCount = entries.filter(entry => selectedOres.has(entry.ore_name) && selectedQualities[entry.ore_name]?.has(String(entry.quality || '—'))).length;
  const selection = oreNames.filter(name => selectedOres.has(name)).map(name => ({ oreName: name, qualities: [...(selectedQualities[name] || [])] }));

  return (
    <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.82)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000,padding:20}}>
      <div style={{background:'var(--bg-card)',border:'1px solid var(--border-normal)',borderRadius:12,padding:20,maxWidth:560,width:'100%',maxHeight:'90vh',overflowY:'auto',boxShadow:'0 20px 60px rgba(0,0,0,0.7)'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}><div style={{fontFamily:'Michroma,sans-serif',fontSize:13,fontWeight:700,color:'var(--accent-gold)',display:'flex',alignItems:'center',gap:7}}><Camera size={15}/> GERAR IMAGEM SELETIVA</div><button onClick={onClose} style={{background:'none',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-secondary)',cursor:'pointer',padding:'4px 8px'}}><X size={13}/></button></div>
        <div style={{fontSize:11,color:'var(--text-muted)',lineHeight:1.5,marginBottom:14}}>Selecione vários minérios e, dentro de cada um, as qualidades que devem aparecer. Cada lote exibirá quantidade, unidade, local e qualidade.</div>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,marginBottom:7}}><label style={{fontSize:10,fontWeight:800,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'.08em'}}>Minérios incluídos</label><div style={{display:'flex',gap:5}}><button type="button" onClick={() => setSelectedOres(new Set(oreNames))} style={{padding:'4px 7px',background:'rgba(56,189,248,.08)',border:'1px solid rgba(56,189,248,.25)',borderRadius:4,color:'var(--accent-primary)',fontSize:9,cursor:'pointer'}}>Todos</button><button type="button" onClick={() => setSelectedOres(new Set())} style={{padding:'4px 7px',background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:4,color:'var(--text-muted)',fontSize:9,cursor:'pointer'}}>Nenhum</button></div></div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:6,marginBottom:14}}>{oreNames.map(name => <label key={name} style={{display:'flex',alignItems:'center',gap:7,padding:'8px 9px',background:selectedOres.has(name)?'rgba(56,189,248,.1)':'rgba(255,255,255,.025)',border:`1px solid ${selectedOres.has(name)?'rgba(56,189,248,.35)':'var(--border-subtle)'}`,borderRadius:6,color:selectedOres.has(name)?'var(--accent-primary)':'var(--text-muted)',fontSize:11,cursor:'pointer'}}><input type="checkbox" checked={selectedOres.has(name)} onChange={() => toggleOre(name)} />{name}</label>)}</div>
        {[...selectedOres].map(name => <div key={name} style={{marginBottom:12,padding:10,border:'1px solid var(--border-subtle)',borderRadius:7}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,marginBottom:7}}><strong style={{fontSize:11,color:'var(--accent-gold)'}}>{name}</strong><div style={{display:'flex',gap:5}}><button type="button" onClick={() => setSelectedQualities(previous => ({...previous, [name]: new Set(qualityByOre[name] || [])}))} style={{padding:'3px 6px',background:'rgba(251,191,36,.08)',border:'1px solid rgba(251,191,36,.25)',borderRadius:4,color:'var(--accent-gold)',fontSize:9,cursor:'pointer'}}>Todas</button><button type="button" onClick={() => setSelectedQualities(previous => ({...previous, [name]: new Set()}))} style={{padding:'3px 6px',background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:4,color:'var(--text-muted)',fontSize:9,cursor:'pointer'}}>Nenhuma</button></div></div><div style={{display:'flex',flexWrap:'wrap',gap:6}}>{(qualityByOre[name] || []).map(quality => <label key={quality} style={{display:'flex',alignItems:'center',gap:5,color:selectedQualities[name]?.has(quality)?'var(--accent-gold)':'var(--text-muted)',fontSize:10,cursor:'pointer'}}><input type="checkbox" checked={selectedQualities[name]?.has(quality) || false} onChange={() => toggleQuality(name, quality)} />★ {quality}</label>)}</div></div>)}
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}><span style={{fontSize:10,color:'var(--text-muted)'}}>{matchingCount} lote(s) serão incluídos</span><button type="button" disabled={!matchingCount} onClick={() => onGenerate({ selections: selection })} style={{display:'flex',alignItems:'center',gap:6,padding:'9px 14px',background:'rgba(255,200,0,.1)',border:'1px solid rgba(255,200,0,.35)',borderRadius:6,color:'var(--accent-gold)',fontWeight:800,fontSize:11,cursor:matchingCount?'pointer':'not-allowed',opacity:matchingCount?1:.5}}><Camera size={13}/> Gerar PNG</button></div>
      </div>
    </div>
  );
}

// ── Modal de exportação de imagem ─────────────────────────────────────────────
function ImageExportModal({ dataUrl, onClose }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');

  async function handleCopy() {
    setCopyError('');
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([new window.ClipboardItem({ [blob.type]: blob })]);
      setCopied(true);
      setTimeout(()=>setCopied(false), 2500);
    } catch (e) {
      setCopyError('Não foi possível copiar. Use "Baixar PNG" e envie o arquivo.');
    }
  }

  function handleDownload() {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `bau-minerio-${new Date().toISOString().slice(0,10)}.png`;
    a.click();
  }

  return (
    <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.85)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000,padding:20}}>
      <div style={{background:'var(--bg-card)',border:'1px solid var(--border-normal)',borderRadius:12,padding:20,maxWidth:540,width:'100%',maxHeight:'90vh',display:'flex',flexDirection:'column',boxShadow:'0 20px 60px rgba(0,0,0,0.7)'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:14}}>
          <div style={{fontFamily:'Michroma,sans-serif',fontSize:13,fontWeight:700,color:'var(--accent-gold)',display:'flex',alignItems:'center',gap:7}}>
            <Camera size={15}/> IMAGEM GERADA
          </div>
          <button onClick={onClose} style={{background:'none',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-secondary)',cursor:'pointer',padding:'4px 8px'}}><X size={13}/></button>
        </div>
        <div style={{overflowY:'auto',marginBottom:14,border:'1px solid var(--border-subtle)',borderRadius:8,background:'var(--bg-base)'}}>
          <img src={dataUrl} alt="Baú de Minério" style={{width:'100%',display:'block'}}/>
        </div>
        {copyError && <div style={{fontSize:11,color:'var(--accent-red)',marginBottom:8}}>{copyError}</div>}
        <div style={{display:'flex',gap:8}}>
          <button onClick={handleDownload} style={{flex:1,display:'flex',alignItems:'center',justifyContent:'center',gap:6,padding:'10px',background:'rgba(255,200,0,0.1)',border:'1px solid rgba(255,200,0,0.35)',borderRadius:7,color:'var(--accent-gold)',fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,textTransform:'uppercase',cursor:'pointer'}}>
            <Download size={13}/> Baixar PNG
          </button>
          <button onClick={handleCopy} style={{flex:1,display:'flex',alignItems:'center',justifyContent:'center',gap:6,padding:'10px',background:copied?'rgba(52,211,153,0.15)':'rgba(56,189,248,0.1)',border:`1px solid ${copied?'rgba(52,211,153,0.4)':'rgba(56,189,248,0.35)'}`,borderRadius:7,color:copied?'var(--accent-green)':'var(--accent-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,textTransform:'uppercase',cursor:'pointer'}}>
            {copied?<><CheckCircle2 size={13}/> Copiado!</>:<><Copy size={13}/> Copiar Imagem</>}
          </button>
        </div>
      </div>
    </div>
  );
}

const HISTORY_LABELS = { entry:'Entrada', update:'Edição', consume:'Saída/consumo', deduct:'Consumo no Tracking', transfer:'Transferência', remove:'Remoção', wipe:'Wipe total', adjust:'Ajuste manual' };

function OreHistoryModal({ history, vault, onClose, onClear }) {
  const audit = auditVaultHistory(vault, history);
  return (
    <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.82)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000,padding:20}}>
      <div style={{background:'var(--bg-card)',border:'1px solid var(--border-normal)',borderRadius:12,padding:20,maxWidth:920,width:'100%',maxHeight:'90vh',display:'flex',flexDirection:'column',boxShadow:'0 20px 60px rgba(0,0,0,0.7)'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,marginBottom:12}}>
          <div>
            <div style={{fontFamily:'Michroma,sans-serif',fontSize:13,fontWeight:700,color:'var(--accent-gold)',display:'flex',alignItems:'center',gap:7}}><History size={15}/> HISTÓRICO DO BAÚ</div>
            <div style={{fontSize:10,color:'var(--text-muted)',marginTop:4}}>Registros de entrada, saída, consumo, transferência e ajuste de quantidade.</div>
          </div>
          <div style={{display:'flex',gap:7}}>
            <button onClick={onClear} disabled={!history.length} style={{padding:'6px 9px',border:'1px solid rgba(251,113,133,.3)',borderRadius:5,background:'rgba(251,113,133,.08)',color:'var(--accent-red)',cursor:history.length?'pointer':'not-allowed',opacity:history.length?1:.5,fontSize:10,fontWeight:700}}>Limpar histórico</button>
            <button onClick={onClose} style={{background:'none',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-secondary)',cursor:'pointer',padding:'4px 8px'}}><X size={13}/></button>
          </div>
        </div>
        <div style={{marginBottom:10,padding:'8px 10px',borderRadius:7,background:audit.consistent?'rgba(52,211,153,0.06)':'rgba(251,191,36,0.07)',border:`1px solid ${audit.consistent?'rgba(52,211,153,0.2)':'rgba(251,191,36,0.28)'}`,fontSize:10,color:'var(--text-secondary)'}}>
          <strong style={{color:audit.consistent?'var(--accent-green)':'var(--accent-gold)'}}>{audit.consistent ? '✓ Auditoria consistente' : '⚠ Auditoria requer conferência'}</strong>
          <span> · {audit.checkedEntries} entradas atuais comparadas com {audit.historyRecords} registros.</span>
          {!audit.consistent && <span> {audit.discrepancies.length} divergência(s) de saldo e {audit.missingHistoryEntries.length} entrada(s) sem histórico rastreável.</span>}
        </div>
        {!audit.consistent && <div style={{marginBottom:10,padding:'7px 10px',background:'rgba(251,113,133,0.045)',border:'1px solid rgba(251,113,133,0.18)',borderRadius:6,fontSize:10,color:'var(--text-muted)'}}>A auditoria é apenas diagnóstica. Nenhum valor será corrigido ou apagado automaticamente.</div>}
        <div style={{overflowY:'auto',border:'1px solid var(--border-subtle)',borderRadius:8}}>
          {!history.length ? <div style={{padding:35,textAlign:'center',color:'var(--text-muted)',fontSize:12}}>Nenhuma movimentação registrada.</div> : history.map(record => (
            <div key={record.id} style={{padding:'10px 12px',borderBottom:'1px solid var(--border-subtle)',fontSize:11}}>
              <div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}><strong style={{color:'var(--accent-primary)'}}>{HISTORY_LABELS[record.action] || record.action}</strong><span style={{color:'var(--text-muted)',fontFamily:'Share Tech Mono,monospace'}}>{new Date(record.timestamp).toLocaleString('pt-BR')}</span></div>
              <div style={{color:'var(--text-muted)',fontSize:10,margin:'3px 0 7px'}}>Origem: {record.source}{record.note ? ` · ${record.note}` : ''}{record.requested_quantity !== null ? ` · solicitado: ${record.requested_quantity} ${record.requested_unit}` : ''}</div>
              <div style={{display:'flex',flexDirection:'column',gap:3}}>{(record.changes || []).map((change, index) => <div key={`${record.id}-${index}`} style={{display:'grid',gridTemplateColumns:'minmax(120px,1fr) minmax(150px,auto) minmax(150px,auto)',gap:8,color:'var(--text-secondary)',fontFamily:'Share Tech Mono,monospace',fontSize:10}}><span>{change.ore_name || 'Minério'} · Q{change.quality || '—'}</span><span>antes: {change.quantity_before} {change.unit_before}</span><span>depois: {change.quantity_after} {change.unit_after}{change.location_after ? ` · ${change.location_after}` : ''}</span></div>)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Página principal ──────────────────────────────────────────────────────────
export default function OreVaultPage() {
  const [vault,       setVault]       = useState(() => loadVault());
  const [showForm,    setShowForm]    = useState(false);
  const [editEntry,   setEditEntry]   = useState(null);
  const [preOre,      setPreOre]      = useState(null); // pré-selecionar minério no form
  const [search,      setSearch]      = useState('');
  const [sortBy,      setSortBy]      = useState('date');
  // Navegação hierárquica
  const [selCategory, setSelCategory] = useState(null); // null = tela de categorias
  const [selOre,      setSelOre]      = useState(null); // null = tela de nomes de ore
  // Modal de duplicata
  const [dupData,     setDupData]     = useState(null); // { existing, newEntry }
  // Exportar imagem
  const [exportDataUrl, setExportDataUrl] = useState(null);
  const [showImageOptions, setShowImageOptions] = useState(false);
  const [generatingImg, setGeneratingImg] = useState(false);
  const [activeTab, setActiveTab] = useState('estoque');
  const [history, setHistory] = useState(() => loadVaultHistory());
  const [showHistory, setShowHistory] = useState(false);
  const [locationsVersion, setLocationsVersion] = useState(0);
  const [oreVaultDefaultDestination, setOreVaultDefaultDestination] = useState(() => loadOreVaultPreferences().defaultDestination);
  const [showOreVaultDefault, setShowOreVaultDefault] = useState(false);
  const [showBulkLocation, setShowBulkLocation] = useState(false);
  const [bulkLocationKey, setBulkLocationKey] = useState('');
  const [bulkMoving, setBulkMoving] = useState(false);
  const [bulkMessage, setBulkMessage] = useState(null);

  useEffect(() => {
    const refreshLocations = () => setLocationsVersion(version => version + 1);
    const refreshOrePreference = event => setOreVaultDefaultDestination(event?.detail?.defaultDestination || loadOreVaultPreferences().defaultDestination || null);
    window.addEventListener(LOCATIONS_UPDATED_EVENT, refreshLocations);
    window.addEventListener(ORE_VAULT_PREFERENCES_UPDATED_EVENT, refreshOrePreference);
    window.addEventListener('storage', refreshOrePreference);
    return () => {
      window.removeEventListener(LOCATIONS_UPDATED_EVENT, refreshLocations);
      window.removeEventListener(ORE_VAULT_PREFERENCES_UPDATED_EVENT, refreshOrePreference);
      window.removeEventListener('storage', refreshOrePreference);
    };
  }, []);

  useEffect(() => {
    const refreshHistory = () => setHistory(loadVaultHistory());
    window.addEventListener(ORE_VAULT_HISTORY_UPDATED_EVENT, refreshHistory);
    window.addEventListener('storage', refreshHistory);
    return () => {
      window.removeEventListener(ORE_VAULT_HISTORY_UPDATED_EVENT, refreshHistory);
      window.removeEventListener('storage', refreshHistory);
    };
  }, []);

  const transferDestinations = useMemo(
    () => buildManagedLocationOptions(),
    [locationsVersion]
  );

  function refresh() { setVault(loadVault()); }

  function handleClearHistory() {
    if (!history.length || !window.confirm('Limpar todo o histórico do Baú de Minério? O estoque atual não será alterado.')) return;
    clearVaultHistory();
    setHistory(loadVaultHistory());
  }

  function handleOreVaultDefaultChange(key) {
    const selected = transferDestinations.find(option => option.key === key) || null;
    const next = selected ? { key: selected.key, label: selected.label, system: selected.system, location_type: selected.location_type, location_name: selected.location_name } : null;
    setOreVaultDefaultDestination(next);
    if (next) saveOreVaultDefaultDestination(next);
    else clearOreVaultDefaultDestination();
  }

  function handleBulkLocationMove() {
    const destination = transferDestinations.find(option => option.key === bulkLocationKey);
    if (!destination || bulkMoving) return;
    const total = (vault.entries || []).length;
    if (!window.confirm(`Mover a localização de ${total} entrada(s) do Baú de Minério para "${destination.label}"? Quantidades, qualidades e demais dados serão preservados.`)) return;
    setBulkMoving(true); setBulkMessage(null);
    const next = { key: destination.key, label: destination.label, system: destination.system, location_type: destination.location_type, location_name: destination.location_name };
    const result = moveAllOreEntriesToLocation(next);
    if (!result?.success) setBulkMessage({ type:'error', text: result?.message || 'Não foi possível mover as localizações.' });
    else {
      saveOreVaultDefaultDestination(next);
      setOreVaultDefaultDestination(next);
      setVault(result.vault);
      setHistory(loadVaultHistory());
      setBulkMessage({ type:'ok', text:`${result.moved || 0} entrada(s) movida(s) para ${destination.label}. O local também foi definido como padrão.` });
    }
    setBulkMoving(false);
  }

  function handleTransfer(entry, destination, quantity) {
    const result = transferOreEntry(entry.id, destination.value || destination.label || destination, quantity);
    if (!result.success) {
      console.error(result.message);
      return;
    }
    refresh();
  }

  // ── Ajuste de quantidade inline (sem reabrir form) ──
  function handleAdjustQty(id, newQty) {
    adjustOreEntryQuantity(id, newQty);
    refresh();
  }

  // ── Salvar com verificação de duplicata ──
  function handleSave(entry) {
    if (!entry.id) {
      // Verificar duplicata: mesmo nome E mesma qualidade
      const v = loadVault();
      const dup = v.entries.find(e =>
        e.ore_name.toLowerCase() === entry.ore_name.toLowerCase() &&
        (e.quality||'').toLowerCase() === (entry.quality||'').toLowerCase() &&
        (areCargoUnitsCompatible(e.unit, entry.unit)
          ? true
          : normalizeCargoUnit(e.unit || 'un') === normalizeCargoUnit(entry.unit || 'un'))
      );
      if (dup) {
        setDupData({ existing: dup, newEntry: entry });
        return; // aguardar decisão no modal
      }
    }
    commitSave(entry);
  }

  function commitSave(entry) {
    addOreEntry(entry);
    refresh();
    setShowForm(false); setEditEntry(null); setPreOre(null);
  }

  function handleMerge() {
    if (!dupData) return;
    const quantities = mergeOreQuantities(dupData.existing, dupData.newEntry);
    const merged = {
      ...dupData.existing,
      ...quantities,
      input_unit: dupData.newEntry.input_unit || dupData.existing.input_unit || quantities.unit,
      updated_at: new Date().toISOString(),
    };
    addOreEntry(merged);
    refresh();
    setDupData(null); setShowForm(false); setEditEntry(null); setPreOre(null);
  }
  function handleNewSeparate() {
    commitSave(dupData.newEntry);
    setDupData(null);
  }

  function handleDelete(id) { removeOreEntry(id); refresh(); }

  function handleWipeVault() {
    const total = Array.isArray(vault.entries) ? vault.entries.length : 0;
    if (total === 0) return;
    const confirmed = window.confirm(`Deu wipe no Baú de Minério?\n\nTodas as ${total} entradas de minério serão apagadas permanentemente desta lista. Essa ação não pode ser desfeita.`);
    if (!confirmed) return;
    const result = wipeVault();
    refresh();
    setSelCategory(null);
    setSelOre(null);
    setSearch('');
    window.alert(`Wipe concluído. ${result.removed} entrada(s) foram removida(s) do Baú de Minério.`);
  }

  async function handleGenerateImage({ selections = [], oreName, qualities } = {}) {
    setGeneratingImg(true);
    try {
      const normalizedSelections = selections.length ? selections : (oreName ? [{ oreName, qualities: qualities || [] }] : []);
      const selectedByOre = new Map(normalizedSelections.map(selection => [selection.oreName, new Set(selection.qualities || [])]));
      const selectedEntries = (vault.entries || []).filter(entry => {
        const selectedQualities = selectedByOre.get(entry.ore_name);
        return selectedQualities && selectedQualities.has(String(entry.quality || '—'));
      });
      const imageRows = selectedEntries.map(entry => ({
        name: entry.ore_name,
        displayName: entry.ore_name,
        total: Number(entry.quantity) || 0,
        unit: normalizeCargoUnit(entry.unit || 'un'),
        entries: 1,
        refined: entry.refined ? 1 : 0,
        quality: entry.quality || '—',
        location: entry.location || 'Local não informado',
      }));
      const dataUrl = await generateVaultImage(imageRows);
      setExportDataUrl(dataUrl);
      setShowImageOptions(false);
    } catch (e) {
      console.error(e);
      alert('Erro ao gerar imagem: ' + e.message);
    } finally {
      setGeneratingImg(false);
    }
  }

  // ── Dados derivados ──
  const entries = useMemo(() => {
    let list = vault.entries || [];
    if (selCategory) {
      const oreNames = (ORE_DATABASE[selCategory]?.ores||[]).map(o=>o.name.toLowerCase());
      list = list.filter(e => oreNames.includes(e.ore_name.toLowerCase()));
    }
    if (selOre) {
      list = list.filter(e => e.ore_name.toLowerCase() === selOre.toLowerCase());
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(e => e.ore_name.toLowerCase().includes(q) || e.location?.toLowerCase().includes(q) || e.quality?.toLowerCase().includes(q));
    }
    if (sortBy==='name') list = [...list].sort((a,b)=>a.ore_name.localeCompare(b.ore_name));
    if (sortBy==='qty')  list = [...list].sort((a,b)=>b.quantity-a.quantity);
    if (sortBy==='date') list = [...list].sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));
    return list;
  }, [vault, selCategory, selOre, search, sortBy]);

  // Resumo geral por nome. Entradas mistas de SCU/cSCU/mSCU/μSCU são
  // convertidas para a primeira unidade de carga cadastrada antes da soma.
  const summary = useMemo(() => {
    const map = {};
    (vault.entries||[]).forEach(e => {
      if (!map[e.ore_name]) map[e.ore_name] = {name:e.ore_name, entries:[], unit:normalizeCargoUnit(e.unit || 'un'), refined:0};
      map[e.ore_name].entries.push(e);
      map[e.ore_name].unit = normalizeCargoUnit(map[e.ore_name].unit || e.unit || 'un');
      if (e.refined) map[e.ore_name].refined++;
    });
    return Object.values(map).map(item => {
      const total = cargoEquivalentTotal(item.entries, item.unit);
      return { name:item.name, total:total.total, unit:total.unit, entries:item.entries.length, refined:item.refined };
    }).sort((a,b)=>b.total-a.total);
  }, [vault]);

  // Quantos itens por categoria
  const catCounts = useMemo(() => {
    const map = {};
    (vault.entries||[]).forEach(e => {
      const cat = getOreCategory(e.ore_name);
      if (cat) map[cat] = (map[cat]||0)+1;
    });
    return map;
  }, [vault]);

  // Nomes de ores dentro da categoria selecionada que têm entradas
  const oresInCategory = useMemo(() => {
    if (!selCategory) return [];
    const catOres = (ORE_DATABASE[selCategory]?.ores||[]).map(o=>o.name);
    const inVault = new Set((vault.entries||[]).map(e=>e.ore_name));
    // Mostrar todos da categoria, mas destacar os que têm entradas
    return catOres.map(name => ({
      name,
      hasEntries: inVault.has(name),
      count: (vault.entries||[]).filter(e=>e.ore_name===name).length,
      total: (() => { const oreEntries = (vault.entries||[]).filter(e=>e.ore_name===name); return cargoEquivalentTotal(oreEntries, oreEntries[0]?.unit || 'un').total; })(),
      unit:  (() => { const oreEntries = (vault.entries||[]).filter(e=>e.ore_name===name); return cargoEquivalentTotal(oreEntries, oreEntries[0]?.unit || 'un').unit; })(),
      info:  getOreInfo(name),
    }));
  }, [selCategory, vault]);

  const totalEntries = (vault.entries||[]).length;
  const totalTypes   = summary.length;

  const SS = {padding:'5px 22px 5px 8px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:12,outline:'none',appearance:'none',WebkitAppearance:'none',backgroundImage:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='%237a90b0' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",backgroundRepeat:'no-repeat',backgroundPosition:'right 5px center'};

  return (
    <div style={{display:'flex',flexDirection:'column',height:'100%',overflow:'hidden'}}>

      {/* Modal duplicata */}
      {dupData && <DuplicateModal existing={dupData.existing} newEntry={dupData.newEntry} onMerge={handleMerge} onNew={handleNewSeparate} onCancel={()=>setDupData(null)}/>}

      {/* Modal de imagem exportada */}
      {exportDataUrl && <ImageExportModal dataUrl={exportDataUrl} onClose={()=>setExportDataUrl(null)}/>}

      {showImageOptions && <ImageOptionsModal entries={vault.entries || []} onClose={()=>setShowImageOptions(false)} onGenerate={handleGenerateImage}/>}

      {showHistory && <OreHistoryModal history={history} vault={vault} onClose={()=>setShowHistory(false)} onClear={handleClearHistory}/>}

      {/* Header */}
      <div className="page-header">
        <div>
          <div className="page-title" style={{display:'flex',alignItems:'center',gap:10}}>
            <Archive size={20} style={{color:'var(--accent-gold)'}}/> BAÚ DE MINÉRIO
          </div>
          <div className="page-subtitle">
            {totalEntries} entrada{totalEntries!==1?'s':''} · {totalTypes} tipo{totalTypes!==1?'s':''} de minério armazenado{totalTypes!==1?'s':''}
          </div>
        </div>
        <div style={{display:'flex',gap:8}}>
          <button onClick={()=>setShowHistory(true)} style={{display:'flex',alignItems:'center',gap:7,padding:'9px 12px',background:'rgba(167,139,250,0.08)',border:'1px solid rgba(167,139,250,0.3)',borderRadius:7,color:'#c4b5fd',fontFamily:'"Exo 2",sans-serif',fontSize:11,fontWeight:700,textTransform:'uppercase',cursor:'pointer'}}>
            <History size={14}/> Histórico{history.length ? ` (${history.length})` : ''}
          </button>
          <button onClick={()=>setShowImageOptions(true)} disabled={totalEntries===0||generatingImg} style={{display:'flex',alignItems:'center',gap:7,padding:'9px 16px',background:'rgba(56,189,248,0.08)',border:'1px solid rgba(56,189,248,0.3)',borderRadius:7,color:'var(--accent-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,textTransform:'uppercase',cursor:totalEntries===0?'not-allowed':'pointer',opacity:totalEntries===0?0.5:1}}>
            {generatingImg ? <><RefreshCw size={14} style={{animation:'spin 1s linear infinite'}}/> Gerando...</> : <><Camera size={14}/> Gerar Imagem</>}
          </button>
          <button onClick={handleWipeVault} disabled={totalEntries === 0} data-help="Apaga todas as entradas do Baú de Minério depois de uma confirmação. Use quando ocorrer um wipe no jogo." style={{display:'flex',alignItems:'center',gap:7,padding:'9px 12px',background:totalEntries?'rgba(251,113,133,0.08)':'transparent',border:'1px solid rgba(251,113,133,0.28)',borderRadius:7,color:'var(--accent-red)',fontFamily:'"Exo 2",sans-serif',fontSize:11,fontWeight:800,textTransform:'uppercase',cursor:totalEntries?'pointer':'not-allowed',opacity:totalEntries?1:0.5}}>
            <Trash2 size={13}/> Deu wipe
          </button>
          <button onClick={()=>{setShowBulkLocation(value=>!value);setBulkMessage(null);}} title="Mover todas as entradas do Baú de Minério para uma nova localização" style={{display:'flex',alignItems:'center',gap:7,padding:'9px 12px',background:'rgba(251,191,36,0.08)',border:'1px solid rgba(251,191,36,0.3)',borderRadius:7,color:'var(--accent-gold)',fontFamily:'"Exo 2",sans-serif',fontSize:11,fontWeight:800,textTransform:'uppercase',cursor:'pointer'}}>
            <MapPin size={13}/> mover localização padrao em massa
          </button>
          <button onClick={()=>{setShowForm(true);setEditEntry(null);setPreOre(selOre||null);}} style={{display:'flex',alignItems:'center',gap:7,padding:'9px 16px',background:'rgba(255,200,0,0.1)',border:'1px solid rgba(255,200,0,0.35)',borderRadius:7,color:'var(--accent-gold)',fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,textTransform:'uppercase',cursor:'pointer'}}>
            <Plus size={14}/> Adicionar Minério
          </button>
        </div>
      </div>

      <div className="ore-vault-default-bar" style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap',padding:'9px 16px',background:'rgba(251,191,36,0.045)',borderBottom:'1px solid rgba(251,191,36,0.16)',flexShrink:0}}>
        <div style={{display:'flex',alignItems:'center',gap:7,flex:'1 1 250px',minWidth:0}}>
          <MapPin size={14} style={{color:'var(--accent-gold)',flexShrink:0}}/>
          <div style={{minWidth:0}}>
            <strong style={{display:'block',color:'var(--accent-gold)',fontSize:10,textTransform:'uppercase',letterSpacing:'0.08em'}}>Local padrão do Baú de Minério</strong>
            <span style={{display:'block',marginTop:2,color:'var(--text-muted)',fontSize:10,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{oreVaultDefaultDestination?.label || 'Nenhum local definido — cada registro usará o local informado no formulário'}</span>
          </div>
        </div>
        <button type="button" onClick={() => setShowOreVaultDefault(value => !value)} className="ore-vault-default-toggle"><MapPin size={12}/>{oreVaultDefaultDestination ? 'Alterar padrão do Baú' : 'Definir padrão do Baú'}</button>
        {oreVaultDefaultDestination && <button type="button" onClick={() => handleOreVaultDefaultChange('')} className="ore-vault-default-clear"><X size={12}/> Limpar</button>}
        {showOreVaultDefault && <select className="filter-select ore-vault-default-select" value={oreVaultDefaultDestination?.key || ''} onChange={event => handleOreVaultDefaultChange(event.target.value)}><option value="">Sem local padrão</option>{transferDestinations.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select>}
      </div>

      <div style={{display:'flex',gap:4,padding:'8px 16px 0',background:'var(--bg-base)',borderBottom:'1px solid var(--border-subtle)',flexShrink:0}}>
        <button type="button" onClick={() => setActiveTab('estoque')} style={{padding:'9px 14px',border:'1px solid var(--border-subtle)',borderBottom:activeTab==='estoque'?'2px solid var(--accent-primary)':'1px solid var(--border-subtle)',borderRadius:'7px 7px 0 0',background:activeTab==='estoque'?'rgba(56,189,248,.08)':'transparent',color:activeTab==='estoque'?'var(--accent-primary)':'var(--text-muted)',fontFamily:'"Exo 2",sans-serif',fontSize:11,fontWeight:800,textTransform:'uppercase',cursor:'pointer'}}>Estoque atual</button>
        <button type="button" onClick={() => setActiveTab('qualidades')} style={{padding:'9px 14px',border:'1px solid var(--border-subtle)',borderBottom:activeTab==='qualidades'?'2px solid var(--accent-gold)':'1px solid var(--border-subtle)',borderRadius:'7px 7px 0 0',background:activeTab==='qualidades'?'rgba(251,191,36,.08)':'transparent',color:activeTab==='qualidades'?'var(--accent-gold)':'var(--text-muted)',fontFamily:'"Exo 2",sans-serif',fontSize:11,fontWeight:800,textTransform:'uppercase',cursor:'pointer'}}>Lotes por qualidade</button>
      </div>

      {showBulkLocation && (
        <div style={{margin:'10px 16px 0',padding:'12px 14px',background:'rgba(251,191,36,0.06)',border:'1px solid rgba(251,191,36,0.3)',borderRadius:8,display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>
          <div style={{flex:'1 1 280px',minWidth:0}}>
            <div style={{fontSize:10,fontWeight:800,color:'var(--accent-gold)',textTransform:'uppercase',letterSpacing:'0.07em'}}>Mover localização padrao em massa</div>
            <div style={{fontSize:11,color:'var(--text-secondary)',marginTop:3}}>Atualiza as {totalEntries} entrada(s) do baú e define o mesmo local como padrão para novos registros.</div>
          </div>
          <select value={bulkLocationKey} onChange={event=>setBulkLocationKey(event.target.value)} style={{...SS,flex:'1 1 260px',minWidth:220}}>
            <option value="">Escolha a nova localização</option>
            {transferDestinations.map(option=><option key={option.key} value={option.key}>{option.label}</option>)}
          </select>
          <button type="button" disabled={!bulkLocationKey || bulkMoving || totalEntries === 0} onClick={handleBulkLocationMove} style={{display:'inline-flex',alignItems:'center',gap:5,padding:'7px 10px',background:'rgba(251,191,36,0.13)',border:'1px solid rgba(251,191,36,0.4)',borderRadius:5,color:'var(--accent-gold)',cursor:(!bulkLocationKey||bulkMoving||totalEntries===0)?'not-allowed':'pointer',fontSize:10,fontWeight:800,opacity:(!bulkLocationKey||bulkMoving||totalEntries===0)?0.5:1}}>{bulkMoving?'Movendo...':'Confirmar mudança'}</button>
          {bulkMessage && <div style={{width:'100%',fontSize:11,color:bulkMessage.type==='ok'?'var(--accent-green)':'var(--accent-red)'}}>{bulkMessage.text}</div>}
        </div>
      )}

      <div style={{flex:1,display:'grid',gridTemplateColumns:'240px 1fr',overflow:'hidden'}}>

        {/* ── PAINEL ESQUERDO: Resumo total ── */}
        <div style={{borderRight:'1px solid var(--border-subtle)',overflowY:'auto',padding:12}}>
          <div style={{fontFamily:'Michroma,sans-serif',fontSize:10,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.1em',marginBottom:10,display:'flex',alignItems:'center',gap:6}}>
            <Package size={11}/> Estoque Geral
          </div>
          {summary.length===0 ? (
            <div style={{fontSize:11,color:'var(--text-muted)',textAlign:'center',padding:'20px 0'}}>Baú vazio</div>
          ) : (
            summary.map(s=>{
              const color = getOreColor(s.name);
              const isActive = selOre===s.name;
              return (
                <button key={s.name} onClick={()=>{
                  const cat = getOreCategory(s.name);
                  setSelCategory(cat);
                  setSelOre(s.name);
                  setSearch('');
                }} style={{width:'100%',textAlign:'left',display:'flex',alignItems:'center',gap:8,padding:'7px 9px',marginBottom:4,background:isActive?`${color}18`:'var(--bg-card)',border:`1px solid ${isActive?color+'55':''+color+'22'}`,borderLeft:`3px solid ${color}`,borderRadius:7,cursor:'pointer',transition:'all 0.15s'}}>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:11,fontWeight:700,color,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{s.name}</div>
                    <div style={{fontSize:9,color:'var(--text-muted)'}}>{s.entries} entrada{s.entries!==1?'s':''}{s.refined>0?` · ${s.refined} ref.`:''}</div>
                  </div>
                  <div style={{textAlign:'right',flexShrink:0}}>
                    {isCargoUnit(s.unit) ? (() => { const composition = cargoComposition(s.total, s.unit); return <>
                      <div style={{fontFamily:'Michroma,sans-serif',fontSize:12,fontWeight:800,color}}>{formatCargoNumber(composition.scu, 9)} SCU</div>
                      <div style={{fontSize:9,color:'var(--text-secondary)',whiteSpace:'nowrap'}}>{composition.text}</div>
                      <div style={{fontSize:9,color:'var(--text-muted)',whiteSpace:'nowrap'}}>{formatCargoNumber(composition.base, 9)} cSCU total</div>
                    </> })() : <>
                      <div style={{fontFamily:'Michroma,sans-serif',fontSize:12,fontWeight:800,color}}>{ptNum(s.total, s.unit)}</div>
                      <div style={{fontSize:9,color:'var(--text-muted)',textTransform:'uppercase'}}>{s.unit}</div>
                    </>}
                  </div>
                </button>
              );
            })
          )}
          {totalEntries>0 && (
            <div style={{marginTop:12,padding:'9px 11px',background:'rgba(99,102,241,0.05)',border:'1px solid rgba(99,102,241,0.12)',borderRadius:7}}>
              <div style={{fontSize:10,fontWeight:700,color:'var(--accent-primary)',textTransform:'uppercase',letterSpacing:'0.08em',marginBottom:4,display:'flex',alignItems:'center',gap:4}}>
                <FlaskConical size={10}/> Integração
              </div>
              <div style={{fontSize:10,color:'var(--text-secondary)',lineHeight:1.5}}>Material Tracker detecta automaticamente o que está no baú.</div>
            </div>
          )}
        </div>

        {/* ── PAINEL DIREITO: Navegação hierárquica ── */}
        <div style={{overflowY:'auto',padding:'12px 16px'}}>

          {/* Formulário */}
          {(showForm||editEntry) && (
            <OreForm initial={editEntry} preselectedOre={preOre} locationsVersion={locationsVersion} defaultDestination={editEntry ? null : oreVaultDefaultDestination} onSave={handleSave} onCancel={()=>{setShowForm(false);setEditEntry(null);setPreOre(null);}}/>
          )}

          {activeTab === 'qualidades' && <VaultQualitySummary entries={vault.entries || []} />}

          {/* Breadcrumb */}
          <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:14,flexWrap:'wrap'}}>
            <button onClick={()=>{setSelCategory(null);setSelOre(null);setSearch('');}} style={{background:'none',border:'none',cursor:'pointer',color:selCategory?'var(--accent-primary)':'var(--text-primary)',fontFamily:'Michroma,sans-serif',fontSize:11,fontWeight:700,padding:0}}>
              🗃 Todos os Grupos
            </button>
            {selCategory && (
              <>
                <span style={{color:'var(--text-muted)'}}>›</span>
                <button onClick={()=>{setSelOre(null);setSearch('');}} style={{background:'none',border:'none',cursor:selOre?'pointer':'default',color:selOre?'var(--accent-primary)':'var(--text-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,padding:0,display:'flex',alignItems:'center',gap:4}}>
                  {(() => { const CatIcon = ORE_DATABASE[selCategory].icon; return <CatIcon size={13} strokeWidth={1.5}/>; })()}{selCategory}
                </button>
              </>
            )}
            {selOre && (
              <>
                <span style={{color:'var(--text-muted)'}}>›</span>
                <span style={{fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,color:getOreColor(selOre)}}>{selOre}</span>
              </>
            )}
            <span style={{marginLeft:'auto',fontFamily:'Share Tech Mono,monospace',fontSize:11,color:'var(--text-muted)'}}>{entries.length} entrada{entries.length!==1?'s':''}</span>
          </div>

          {/* NÍVEL 1 — Categorias */}
          {!selCategory && !search.trim() && (
            <div>
              <div style={{fontFamily:'Michroma,sans-serif',fontSize:11,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.1em',marginBottom:12}}>
                Selecione um Grupo de Minério
              </div>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))',gap:10,marginBottom:20}}>
                {CATEGORIES.map(cat=>{
                  const data = ORE_DATABASE[cat];
                  const count = catCounts[cat]||0;
                  const totalOres = data.ores.length;
                  return (
                    <button key={cat} onClick={()=>setSelCategory(cat)} style={{
                      textAlign:'left',padding:'16px 14px',
                      background:`linear-gradient(135deg, ${data.color}14, ${data.color}06)`,
                      border:`1px solid ${data.color}44`,borderRadius:10,cursor:'pointer',transition:'all 0.2s',
                    }}
                    onMouseEnter={e=>{e.currentTarget.style.transform='translateY(-2px)';e.currentTarget.style.boxShadow=`0 6px 20px ${data.color}22`;}}
                    onMouseLeave={e=>{e.currentTarget.style.transform='';e.currentTarget.style.boxShadow='';}}>
                      <div style={{marginBottom:8}}><data.icon size={26} strokeWidth={1.5} style={{color:data.color}}/></div>
                      <div style={{fontFamily:'Michroma,sans-serif',fontSize:12,fontWeight:800,color:data.color,marginBottom:4,letterSpacing:'0.04em'}}>{cat}</div>
                      <div style={{fontFamily:'Share Tech Mono,monospace',fontSize:18,fontWeight:800,color:'var(--text-primary)',marginBottom:2}}>{count}</div>
                      <div style={{fontSize:10,color:'var(--text-muted)'}}>entrada{count!==1?'s':''} de {totalOres} tipos</div>
                    </button>
                  );
                })}
                {/* Ver tudo */}
                <button onClick={()=>setSelCategory('__all')} style={{
                  textAlign:'left',padding:'16px 14px',background:'rgba(255,255,255,0.02)',
                  border:'1px dashed var(--border-normal)',borderRadius:10,cursor:'pointer',transition:'all 0.2s',
                }}
                onMouseEnter={e=>{e.currentTarget.style.borderColor='var(--accent-primary)';e.currentTarget.style.background='rgba(56,189,248,0.04)';}}
                onMouseLeave={e=>{e.currentTarget.style.borderColor='var(--border-normal)';e.currentTarget.style.background='rgba(255,255,255,0.02)';}}>
                  <Archive size={22} style={{color:'var(--text-muted)',marginBottom:8}}/>
                  <div style={{fontFamily:'Michroma,sans-serif',fontSize:11,fontWeight:700,color:'var(--text-muted)',marginBottom:4}}>VER TUDO</div>
                  <div style={{fontFamily:'Share Tech Mono,monospace',fontSize:18,fontWeight:800,color:'var(--text-primary)',marginBottom:2}}>{totalEntries}</div>
                  <div style={{fontSize:10,color:'var(--text-muted)'}}>todas as entradas</div>
                </button>
              </div>
            </div>
          )}

          {/* NÍVEL 2 — Nomes de ore dentro da categoria */}
          {selCategory && selCategory!=='__all' && !selOre && !search.trim() && (
            <div>
              <div style={{fontFamily:'Michroma,sans-serif',fontSize:11,fontWeight:700,color:ORE_DATABASE[selCategory]?.color,textTransform:'uppercase',letterSpacing:'0.1em',marginBottom:12}}>
                {(() => { const CatIcon = ORE_DATABASE[selCategory].icon; return <CatIcon size={13} strokeWidth={1.5} style={{display:'inline-block',verticalAlign:'-2px',marginRight:4}}/>; })()} Minérios em {selCategory}
              </div>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(180px,1fr))',gap:8,marginBottom:16}}>
                {oresInCategory.map(({name,hasEntries,count,total,unit,info})=>{
                  const color = getOreColor(name);
                  return (
                    <button key={name} onClick={()=>setSelOre(name)} style={{
                      textAlign:'left',padding:'12px 12px',
                      background:hasEntries?`${color}10`:'rgba(255,255,255,0.02)',
                      border:`1px solid ${hasEntries?color+'44':'var(--border-subtle)'}`,
                      borderLeft:`3px solid ${hasEntries?color:'var(--border-subtle)'}`,
                      borderRadius:8,cursor:'pointer',transition:'all 0.15s',
                      opacity:hasEntries?1:0.45,
                    }}
                    onMouseEnter={e=>{e.currentTarget.style.opacity='1';e.currentTarget.style.borderColor=color+'88';}}
                    onMouseLeave={e=>{e.currentTarget.style.opacity=hasEntries?'1':'0.45';e.currentTarget.style.borderColor=hasEntries?color+'44':'var(--border-subtle)';}}>
                      <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:4}}>
                        <span style={{fontFamily:'"Exo 2",sans-serif',fontSize:12,fontWeight:700,color:hasEntries?color:'var(--text-muted)',flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{name}</span>
                        {info?.rarity && <span style={{fontSize:8,padding:'1px 4px',borderRadius:3,background:`${RARITY_COLORS[info.rarity]}18`,color:RARITY_COLORS[info.rarity],fontWeight:700,flexShrink:0}}>{info.rarity}</span>}
                      </div>
                      {hasEntries ? (
                        <div>
                          {isCargoUnit(unit) ? (() => { const composition = cargoComposition(total, unit); return <>
                            <div style={{fontFamily:'Michroma,sans-serif',fontSize:14,fontWeight:800,color,lineHeight:1}}>{formatCargoNumber(composition.scu, 9)} SCU</div>
                            <div style={{fontSize:9,color:'var(--text-secondary)',marginTop:3}}>{composition.text}</div>
                            <div style={{fontSize:9,color:'var(--text-muted)',marginTop:2}}>{formatCargoNumber(composition.base, 9)} cSCU · {count} entrada{count!==1?'s':''}</div>
                          </> })() : <>
                            <div style={{fontFamily:'Michroma,sans-serif',fontSize:14,fontWeight:800,color,lineHeight:1}}>{ptNum(total, unit)}</div>
                            <div style={{fontSize:9,color:'var(--text-muted)',textTransform:'uppercase'}}>{unit} · {count} entrada{count!==1?'s':''}</div>
                          </>}
                        </div>
                      ) : (
                        <div style={{fontSize:10,color:'var(--text-muted)',fontStyle:'italic'}}>sem estoque</div>
                      )}
                      {info?.notes && <div style={{fontSize:9,color:'var(--text-muted)',marginTop:4,lineHeight:1.3}}>{info.notes}</div>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* NÍVEL 3 — Entradas do minério selecionado (ou ver tudo) */}
          {(selOre || selCategory==='__all' || search.trim()) && (
            <div>
              {/* Controles */}
              <div style={{display:'flex',gap:8,marginBottom:12,flexWrap:'wrap',alignItems:'center'}}>
                <div style={{position:'relative',flex:1,minWidth:160}}>
                  <Search size={11} style={{position:'absolute',left:8,top:'50%',transform:'translateY(-50%)',color:'var(--text-muted)',pointerEvents:'none'}}/>
                  <input style={{width:'100%',padding:'6px 10px 6px 26px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:12,outline:'none',boxSizing:'border-box'}}
                    placeholder="Buscar..." value={search} onChange={e=>setSearch(e.target.value)}/>
                </div>
                <select style={SS} value={sortBy} onChange={e=>setSortBy(e.target.value)}>
                  <option value="date">Mais recente</option>
                  <option value="name">Nome A-Z</option>
                  <option value="qty">Maior quantidade</option>
                </select>
              </div>

              {entries.length===0 ? (
                <div style={{textAlign:'center',padding:'40px 0',color:'var(--text-muted)'}}>
                  <Archive size={40} style={{display:'block',margin:'0 auto 12px',opacity:0.15}}/>
                  <div style={{fontFamily:'Michroma,sans-serif',fontSize:12,fontWeight:700,marginBottom:6}}>SEM ENTRADAS</div>
                  <div style={{fontSize:11}}>Nenhum {selOre||'minério'} registrado. Clique em "Adicionar Minério".</div>
                </div>
              ) : (
                <div style={{display:'flex',flexDirection:'column',gap:6}}>
                  {entries.map(e=>(
                    <OreCard key={e.id} entry={e}
                      onEdit={entry=>{setEditEntry(entry);setShowForm(false);}}
                      onDelete={handleDelete}
                      onAdjustQty={handleAdjustQty}
                      transferDestinations={transferDestinations}
                      onTransfer={handleTransfer}/>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Busca global — sem categoria selecionada */}
          {!selCategory && search.trim() && (
            <div>
              <div style={{fontFamily:'Michroma,sans-serif',fontSize:11,fontWeight:700,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'0.1em',marginBottom:12}}>
                Resultados para "{search}"
              </div>
              <div style={{display:'flex',flexDirection:'column',gap:6}}>
                {entries.map(e=>(
                  <OreCard key={e.id} entry={e}
                    onEdit={entry=>{setEditEntry(entry);setShowForm(false);}}
                    onDelete={handleDelete}
                    onAdjustQty={handleAdjustQty}
                    transferDestinations={transferDestinations}
                    onTransfer={handleTransfer}/>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
