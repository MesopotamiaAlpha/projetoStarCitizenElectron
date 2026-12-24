import React, { useEffect, useMemo, useState } from 'react';
import { Pickaxe, Star, Plus, Trash2, Edit3, Save, X, ChevronDown, ChevronUp, RefreshCw, FlaskConical, Trophy, Calculator, Clock3, BellRing } from 'lucide-react';
import { loadUexMiningDB } from '../data/uexMiningDB';
import { UEX_INSIGHTS_KEYS, fetchRefineryMethods, fetchRefineryYields, fetchRefineryCapacities, loadUexInsight, saveUexInsight } from '../data/uexInsights';
import { formatCargoNumber, normalizeCargoUnit, parseCargoInput, CARGO_UNITS } from '../data/cargoUnits';
import { calculateRefineEstimate, filterRefineryYields, isOreOrRawCommodity, refineryCommodityName, refineryTerminalName, sortRefineryRecommendations } from '../data/refineryPlanner';
import { addRefineryTimer, createRefineryTimer, formatRefineryTimer, getRefineryTimerRemaining, loadRefineryTimers, removeRefineryTimer } from '../data/refineryTimers';

export const DEFAULT_MINEABLE_ORES = [
  { name:'Quantainium', value:7950, rarity:'Raro', locations:['Yela Asteroid Belt','Aaron Halo','Cellin','Daymar'], color:'#34d399', hazardous:true, notes:'Instável — pode explodir. Use laser em baixa potência. Vale a pena pelo alto valor.' },
  { name:'Bexalite', value:4800, rarity:'Raro', locations:['Aberdeen','Daymar','Yela','Aaron Halo'], color:'#a29bfe', hazardous:false, notes:'Alta pureza. Excelente valor por SCU. Prioridade após Quantainium.' },
  { name:'Taranite', value:5800, rarity:'Incomum', locations:['microTech','Calliope','Clio','Euterpe'], color:'#74b9ff', hazardous:false, notes:'Encontrado em alta concentração nas luas de microTech.' },
  { name:'Laranite', value:4200, rarity:'Incomum', locations:['Hurston','Arial','Ita','Magda'], color:'#fd79a8', hazardous:false, notes:'Abundante em Hurston e suas luas. Boa relação risco/recompensa.' },
  { name:'Hephaestanite', value:2650, rarity:'Incomum', locations:['Cellin','Daymar','Aberdeen'], color:'#e17055', hazardous:false, notes:'Luas de Crusader. Frequentemente em veios mistos com outros minérios.' },
  { name:'Dolivine', value:3450, rarity:'Incomum', locations:['Daymar','Yela','Cellin'], color:'#55efc4', hazardous:false, notes:'Crusader e suas luas. Boa opção para mineração superficial.' },
  { name:'Gold', value:5400, rarity:'Incomum', locations:['Hurston','Aberdeen','Ita'], color:'#fbbf24', hazardous:false, notes:'Planeta Hurston e luas. Veios maiores do que a média.' },
  { name:'Diamond', value:7200, rarity:'Raro', locations:['microTech','Calliope','Clio'], color:'#dfe6e9', hazardous:false, notes:'Luas geladas de microTech. Difícil de encontrar mas extremamente valioso.' },
  { name:'Titanium', value:1140, rarity:'Comum', locations:['Daymar','Aberdeen','Yela','Cellin','Arial'], color:'#b2bec3', hazardous:false, notes:'Abundante em quase todas as luas rochosas. Essencial para crafting.' },
  { name:'Tungsten', value:4600, rarity:'Incomum', locations:['Hurston','Arial','Magda','Ita'], color:'#636e72', hazardous:false, notes:'Luas de Hurston. Pesado — planeje a carga com cuidado.' },
  { name:'Copper', value:5530, rarity:'Comum', locations:['Yela','Daymar','Aberdeen','Cellin'], color:'#fdcb6e', hazardous:false, notes:'Amplamente encontrado. Ótimo para crafting e venda.' },
  { name:'Iron', value:912, rarity:'Comum', locations:['Hurston','Aberdeen','Arial','Ita','Magda'], color:'#b2bec3', hazardous:false, notes:'Muito comum. Use apenas como complemento de carga.' },
  { name:'Aluminum', value:3850, rarity:'Comum', locations:['Cellin','Daymar','Yela'], color:'#a29bfe', hazardous:false, notes:'Luas de Crusader. Mining rápida em campos rasos.' },
  { name:'Corundum', value:1450, rarity:'Comum', locations:['microTech','Calliope','Clio','Euterpe'], color:'#fd79a8', hazardous:false, notes:'Luas de microTech. Bom complemento quando buscando Taranite.' },
  { name:'Quartz', value:2960, rarity:'Comum', locations:['Daymar','Yela','Aberdeen'], color:'#dfe6e9', hazardous:false, notes:'Crusader luas. Encontrado em grandes veios cristalinos.' },
  { name:'Borase', value:3200, rarity:'Incomum', locations:['Arial','Ita','Aberdeen'], color:'#00cec9', hazardous:false, notes:'Luas de Hurston. Veios médios, boa pureza.' },
  { name:'Agricium', value:2800, rarity:'Incomum', locations:['Cellin','Daymar'], color:'#00b894', hazardous:false, notes:'Crusader luas. Frequentemente junto com Dolivine.' },
  { name:'Inert Material', value:0, rarity:'Comum', locations:['Em toda parte'], color:'#636e72', hazardous:false, notes:'Sem valor de venda. Necessário para crafting de munição e consumíveis.' },
];

// NOTA: DEFAULT_SHIP_LASERS e DEFAULT_MINING_MODULES são derivados mais abaixo,
// a partir de MINING_LASERS_DB / MINING_MODULES_DB (fonte única verificada contra a UEX API,
// categoria "Utility, Mining Laser Heads" e "Utility, Mining Modules").

// Naves de mineração dedicadas e ativas no jogo (Vulture é nave de salvage, Orion e Expanse
// removidos: Orion não possui cabeça de mineração size 3 disponível na UEX e Expanse/Cutlass Blue
// não são naves de mineração de verdade — foram removidas por não corresponderem à realidade do jogo).
export const DEFAULT_MINING_SHIPS = [
  { name:'Prospector', cargo:48, lasers:1, crew:1, notes:'MISC. Mineradora solo padrão. Compatível com cabeças e módulos de mineração.' },
  { name:'MOLE',       cargo:96, lasers:3, crew:4, notes:'Argo. Mineradora para operações em grupo. Permite organizar cabeças e módulos de mineração.' },
  { name:'Golem',      cargo:32, lasers:1, crew:1, notes:'Drake. Mineradora solo de entrada, com cabeça de mineração dedicada.' },
];

export const DEFAULT_MINING_LOCATIONS = {
  'Yela Asteroid Belt': { system:'Stanton',type:'Asteroid Belt', best:['Quantainium','Copper','Titanium'], danger:'Médio', notes:'Melhor local para Quantainium. Densa concentração de asteroides.' },
  'Aaron Halo': { system:'Stanton',type:'Asteroid Belt', best:['Quantainium','Bexalite','Gold'], danger:'Alto', notes:'Maior asteroid belt de Stanton. Alto risco de PVP.' },
  'Daymar': { system:'Stanton',type:'Moon', best:['Titanium','Copper','Quartz','Dolivine'], danger:'Baixo', notes:'Lua de Crusader. Superfície acessível, boa para iniciantes.' },
  'Cellin': { system:'Stanton',type:'Moon', best:['Titanium','Hephaestanite','Aluminum','Agricium'], danger:'Baixo', notes:'Lua de Crusader. Terreno variado com bons depósitos.' },
  'Aberdeen': { system:'Stanton',type:'Moon', best:['Bexalite','Copper','Iron'], danger:'Médio', notes:'Lua de Hurston. Bom para Bexalite.' },
  'Calliope': { system:'Stanton',type:'Moon', best:['Taranite','Diamond','Corundum'], danger:'Baixo', notes:'Lua gelada de microTech. Excelente para minérios premium.' },
  'Clio': { system:'Stanton',type:'Moon', best:['Taranite','Diamond','Corundum'], danger:'Baixo', notes:'Lua gelada de microTech. Similar a Calliope.' },
  'Euterpe': { system:'Stanton',type:'Moon', best:['Taranite','Corundum'], danger:'Baixo', notes:'Menor lua de microTech. Menos concorrência.' },
  'Arial': { system:'Stanton',type:'Moon', best:['Laranite','Borase','Tungsten'], danger:'Baixo', notes:'Lua de Hurston com concentração de Laranite.' },
  'Ita': { system:'Stanton',type:'Moon', best:['Laranite','Gold','Iron'], danger:'Baixo', notes:'Lua de Hurston. Menor atmosfera — mais fácil de voar.' },
};

// ── Banco de dados completo de lasers e módulos de mineração ─────────────────
// Nomes, fabricantes, tamanhos e preços verificados contra a UEX API / uexcorp.space
// (categoria "Utility, Mining Laser Heads", id_category=29 — Star Citizen 4.8.3).
// Só existem cabeças size 1 e size 2 no jogo atualmente — não há size 3, por isso
// nenhuma nave com laser size 3 (como a Orion) está incluída na Guia.
// Potência/Alcance/Extração/Instabilidade são ESTIMATIVAS COMPARATIVAS da comunidade
// para ajudar a comparar cabeças entre si — a API da UEX não expõe esses números de
// balanceamento de jogo, então não devem ser lidos como valores oficiais exatos.
const MINING_LASERS_DB = [
  // Size 1 — Prospector / Golem
  { name:'Klein-S1',    manufacturer:'Shubin',   size:1, tier:'Iniciante',     price:10200,  power:1200, range:20, extr:0.8, instab:0.15, notes:'A opção mais barata e simples do tamanho 1. Ótima para começar.' },
  { name:'Pitman',      manufacturer:'Exclusivo do Golem', size:1, tier:'Iniciante', price:null, power:1000, range:18, extr:0.7, instab:0.10, notes:'Vem de fábrica na Golem, calibrado para reduzir acidentes. Não é vendido separadamente.' },
  { name:'Arbor MH1',   manufacturer:'Greycat',  size:1, tier:'Intermediário', price:10800,  power:1600, range:30, extr:1.0, instab:0.10, notes:'Altíssima estabilidade — favorito para minérios voláteis como Quantainium.' },
  { name:'Hofstede-S1', manufacturer:'Shubin',   size:1, tier:'Intermediário', price:12100,  power:2000, range:25, extr:1.2, instab:0.20, notes:'Boa relação custo-benefício, equilibrado entre potência e alcance.' },
  { name:'Helix I',     manufacturer:'Thermyte', size:1, tier:'Intermediário', price:55100,  power:2400, range:35, extr:1.4, instab:0.25, notes:'Um dos mais populares — melhor alcance da categoria size 1.' },
  { name:'Lancet MH1',  manufacturer:'Greycat',  size:1, tier:'Avançado',      price:22300,  power:2600, range:32, extr:1.5, instab:0.22, notes:'Grande raio de extração, bom equilíbrio geral.' },
  { name:'Impact I',    manufacturer:'Thermyte', size:1, tier:'Avançado',      price:54900,  power:3200, range:26, extr:1.8, instab:0.35, notes:'Maior potência de extração size 1 — mais instável, cuidado com Quantainium.' },
  // Size 2 — MOLE
  { name:'Klein-S2',    manufacturer:'Shubin',   size:2, tier:'Iniciante',     price:20200,  power:2200, range:24, extr:1.5, instab:0.18, notes:'Versão size 2 do Klein — opção econômica para equipar o MOLE.' },
  { name:'Arbor MH2',   manufacturer:'Greycat',  size:2, tier:'Intermediário', price:20400,  power:2800, range:34, extr:1.8, instab:0.12, notes:'Excelente estabilidade também no tamanho 2 — seguro para operações em grupo.' },
  { name:'Hofstede-S2', manufacturer:'Shubin',   size:2, tier:'Intermediário', price:21600,  power:3400, range:28, extr:2.0, instab:0.22, notes:'Equilibrado, boa escolha padrão para o MOLE.' },
  { name:'Lancet MH2',  manufacturer:'Greycat',  size:2, tier:'Avançado',      price:89300,  power:4600, range:36, extr:2.6, instab:0.25, notes:'Muito usado em operações de grupo de alto rendimento.' },
  { name:'Helix II',    manufacturer:'Thermyte', size:2, tier:'Avançado',      price:102600, power:4200, range:40, extr:2.4, instab:0.28, notes:'Um dos mais caros do jogo — maior alcance size 2.' },
  { name:'Impact II',   manufacturer:'Thermyte', size:2, tier:'Avançado',      price:54900,  power:5400, range:30, extr:3.0, instab:0.40, notes:'Maior potência de extração size 2 — maior instabilidade também.' },
];

export const DEFAULT_SHIP_LASERS = MINING_LASERS_DB.map(l => ({
  name: l.size===2 ? `${l.name} (Size 2)` : l.name,
  tier: l.tier, power: l.power, range: l.range, extraction: l.extr, instability: l.instab,
  notes: `${l.manufacturer} · ${l.notes}`,
}));

// Módulos de mineração verificados contra a UEX API (categoria "Utility, Mining Modules",
// id_category=30). Efeitos descritos de forma qualitativa — a UEX não expõe os percentuais
// exatos de balanceamento, e estes mudam com frequência a cada patch.
const MINING_MODULES_DB = [
  // Potência (aumentam extração/potência)
  { name:'Rieger',    manufacturer:'Shubin',   type:'Potência', slot:'Passivo', price:5700,  effect:'Aumenta a potência de extração do laser.', notes:'Primeiro tier da linha Rieger.' },
  { name:'Rieger-C2', manufacturer:'Shubin',   type:'Potência', slot:'Passivo', price:17100, effect:'Aumenta a potência de extração — tier intermediário.', notes:'Mais forte que o Rieger padrão.' },
  { name:'Rieger-C3', manufacturer:'Shubin',   type:'Potência', slot:'Passivo', price:57000, effect:'Maior potência de extração da linha Rieger.', notes:'Tier avançado, mais caro.' },
  { name:'Surge',     manufacturer:'Thermyte', type:'Potência', slot:'Ativo',   price:1400,  effect:'Aumento temporário de potência sob demanda.', notes:'Efeito ativo/burst, não permanente.' },
  { name:'Stampede',  manufacturer:'Thermyte', type:'Potência', slot:'Passivo', price:1300,  effect:'Aumenta a taxa de carregamento da janela ótima.', notes:'Ajuda a manter a extração na zona ideal.' },
  // Filtragem (reduzem Inert Material / aumentam pureza)
  { name:'FLTR',      manufacturer:'Greycat',  type:'Filtragem', slot:'Passivo', price:5700,  effect:'Reduz o Inert Material extraído, aumentando a pureza.', notes:'Primeiro tier da linha FLTR.' },
  { name:'FLTR-L',    manufacturer:'Greycat',  type:'Filtragem', slot:'Passivo', price:17100, effect:'Filtragem avançada — mais pureza que o FLTR padrão.', notes:'Tier intermediário.' },
  { name:'FLTR-XL',   manufacturer:'Greycat',  type:'Filtragem', slot:'Passivo', price:57000, effect:'Maior nível de filtragem da linha FLTR.', notes:'Tier avançado, mais caro.' },
  // Segurança / Estabilidade
  { name:'Lifeline',  manufacturer:'Greycat',  type:'Segurança', slot:'Passivo', price:760,   effect:'Reduz a instabilidade do laser.', notes:'Recomendado ao minerar Quantainium.' },
  { name:'Rime',      manufacturer:'Greycat',  type:'Segurança', slot:'Passivo', price:1000,  effect:'Reduz o superaquecimento do laser.', notes:'Ajuda em sessões de mineração longas.' },
  { name:'Torpid',    manufacturer:'Greycat',  type:'Segurança', slot:'Passivo', price:1900,  effect:'Reduz instabilidade, mas também reduz a resistência que o laser quebra.', notes:'Troca potência por segurança.' },
  { name:'XTR',       manufacturer:'Greycat',  type:'Segurança', slot:'Passivo', price:1900,  effect:'Reduz a instabilidade da rocha durante a extração.', notes:'Primeiro tier da linha XTR.' },
  { name:'XTR-L',     manufacturer:'Greycat',  type:'Segurança', slot:'Passivo', price:5700,  effect:'Redução de instabilidade — tier intermediário.', notes:'Mais forte que o XTR padrão.' },
  { name:'XTR-XL',    manufacturer:'Greycat',  type:'Segurança', slot:'Passivo', price:20000, effect:'Maior redução de instabilidade da linha XTR.', notes:'Tier avançado.' },
  // Fragmentação (reduzem resistência da rocha)
  { name:'Brandt',    manufacturer:'Shubin',   type:'Fragmentação', slot:'Passivo', price:2100, effect:'Reduz a resistência da rocha, facilitando a fratura.', notes:'Bom para rochas muito duras.' },
  { name:'Forel',     manufacturer:'Shubin',   type:'Fragmentação', slot:'Passivo', price:1900, effect:'Reduz resistência e favorece a formação de cristais/gemas.', notes:'Bom para rochas cristalizadas.' },
  { name:'Vaux',      manufacturer:'Shubin',   type:'Fragmentação', slot:'Passivo', price:1900, effect:'Reduz a resistência da rocha.', notes:'Primeiro tier da linha Vaux.' },
  { name:'Vaux-C2',   manufacturer:'Shubin',   type:'Fragmentação', slot:'Passivo', price:5700, effect:'Redução de resistência — tier intermediário.', notes:'Mais forte que o Vaux padrão.' },
  { name:'Vaux-C3',   manufacturer:'Shubin',   type:'Fragmentação', slot:'Passivo', price:20000,effect:'Maior redução de resistência da linha Vaux.', notes:'Tier avançado.' },
  // Foco / Controle
  { name:'Focus',     manufacturer:'Thermyte', type:'Foco', slot:'Passivo', price:3800,  effect:'Reduz o tamanho da zona de extração para mais controle e precisão.', notes:'Primeiro tier da linha Focus.' },
  { name:'Focus II',  manufacturer:'Thermyte', type:'Foco', slot:'Passivo', price:11400, effect:'Controle de zona mais refinado — tier intermediário.', notes:'Ideal para minérios instáveis como Quantainium.' },
  { name:'Focus III', manufacturer:'Thermyte', type:'Foco', slot:'Passivo', price:40000, effect:'Controle máximo de precisão na extração.', notes:'Tier avançado, para mineradores experientes.' },
  { name:'Optimum',   manufacturer:'Greycat',  type:'Foco', slot:'Passivo', price:3000,  effect:'Aumenta o tamanho da janela de carga ótima.', notes:'Facilita manter a extração na faixa ideal.' },
];

export const DEFAULT_MINING_MODULES = MINING_MODULES_DB.map(m => ({
  name: m.name, type: m.type, effect: m.effect, best_for: `${m.manufacturer} · ${m.notes}`,
}));

const MODULE_TYPE_COLORS = {
  Potência:'var(--accent-red)', Filtragem:'var(--accent-green)',
  Segurança:'var(--accent-primary)', Fragmentação:'var(--accent-gold)', Foco:'#a29bfe',
};

// Slots correspondem ao que cada nave realmente aceita no jogo.
const SHIP_CONFIGS = {
  'Prospector': { lasers:[{ id:'l1', size:1, label:'Cabeça principal' }], moduleSlots:3, desc:'Configure a cabeça e os módulos que você utiliza nesta nave.' },
  'MOLE':       { lasers:[{ id:'l1', size:2, label:'Cabeça central' },{ id:'l2', size:2, label:'Cabeça esquerda' },{ id:'l3', size:2, label:'Cabeça direita' }], moduleSlots:3, desc:'Organize as cabeças e os módulos utilizados em cada posição.' },
  'Golem':      { lasers:[{ id:'l1', size:1, label:'Cabeça dedicada' }], moduleSlots:3, desc:'Registre a cabeça e os módulos que fazem parte da sua configuração.' },
};

const BUILDS_KEY = 'sc_mining_builds_v1';
function loadBuilds()   { try { return JSON.parse(localStorage.getItem(BUILDS_KEY))||[]; } catch { return []; } }
function saveBuilds(d)  { localStorage.setItem(BUILDS_KEY, JSON.stringify(d)); }
function localISO()     { const d=new Date(); const p=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }

// ── Configuração por cabeça de mineração (módulos + craft) ────────────────────
function newCraftInfo() {
  return {
    isCrafted: false,
    ores: [{ name:'', quality:'' }, { name:'', quality:'' }, { name:'', quality:'' }],
    powerChangePct: 0,
    integrityChangePct: 0,
  };
}
function newHeadConfig() {
  return { moduleSlotCount: 3, modules: [], craft: newCraftInfo() };
}
/** Garante que a build tenha uma configuração de peças para cada posição da nave. */
function ensureHeadConfig(build, cfg) {
  const hc = { ...(build?.headConfig || {}) };
  cfg.lasers.forEach(slot => {
    const previous = hc[slot.id] || {};
    hc[slot.id] = {
      ...newHeadConfig(),
      ...previous,
      modules: Array.isArray(previous.modules) ? previous.modules : [],
      craft: previous.craft || newCraftInfo(),
    };
  });
  return hc;
}
// ── Build Editor ───────────────────────────────────────────────────────────────
function BuildEditor({ build, onSave, onCancel }) {
  const [name,    setName]    = useState(build?.name    || '');
  const [ship,    setShip]    = useState(build?.ship    || 'Prospector');
  const [notes,   setNotes]   = useState(build?.notes   || '');
  const [lasers,  setLasers]  = useState(build?.lasers  || {});
  const [active,  setActive]  = useState(build?.active  || false);
  const [error,   setError]   = useState('');

  const cfg = SHIP_CONFIGS[ship] || SHIP_CONFIGS['Prospector'];
  const [headConfig, setHeadConfig] = useState(() => ensureHeadConfig(build, cfg));

  const IS = { width:'100%', padding:'7px 10px', background:'var(--bg-base)', border:'1px solid var(--border-subtle)', borderRadius:5, color:'var(--text-primary)', fontFamily:'"Exo 2",sans-serif', fontSize:12, outline:'none' };
  const SS = { ...IS, appearance:'none', WebkitAppearance:'none', backgroundImage:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%237a90b0' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")", backgroundRepeat:'no-repeat', backgroundPosition:'right 7px center', paddingRight:26 };
  const LS = { fontSize:9, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.08em', display:'block', marginBottom:3 };
  const miniIS = { ...IS, padding:'5px 8px', fontSize:11 };

  function setLaser(slotId, laserName) { setLasers(p=>({...p,[slotId]:laserName})); }

  function updateHead(slotId, patch) {
    setHeadConfig(p => ({ ...p, [slotId]: { ...p[slotId], ...patch } }));
  }
  function addModuleToHead(slotId, mod) {
    setHeadConfig(p => {
      const head = p[slotId] || newHeadConfig();
      if (head.modules.length >= cfg.moduleSlots) return p;
      return { ...p, [slotId]: { ...head, modules: [...head.modules, mod] } };
    });
  }
  function removeModuleFromHead(slotId, idx) {
    setHeadConfig(p => {
      const head = p[slotId] || newHeadConfig();
      return { ...p, [slotId]: { ...head, modules: head.modules.filter((_,i)=>i!==idx) } };
    });
  }

  function handleShipChange(newShip) {
    setShip(newShip);
    setLasers({});
    setHeadConfig(ensureHeadConfig(null, SHIP_CONFIGS[newShip] || SHIP_CONFIGS['Prospector']));
  }

  function handleSave() {
    if (!name.trim()) { setError('Nome da build obrigatório.'); return; }
    onSave({ id:build?.id||Date.now(), name:name.trim(), ship, lasers, headConfig, notes, active, created_at:build?.created_at||localISO(), updated_at:localISO() });
  }

  const lasersBySize = (size) => MINING_LASERS_DB.filter(l=>l.size===size);

  return (
    <div style={{ background:'var(--bg-card)', border:'1px solid rgba(56,189,248,0.3)', borderRadius:10, padding:18, marginBottom:14 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14 }}>
        <div style={{ fontFamily:'Michroma,sans-serif', fontSize:13, fontWeight:700, color:'var(--accent-primary)', letterSpacing:'0.06em', display:'flex', alignItems:'center', gap:7 }}>
          <Pickaxe size={15}/> {build?.id ? 'EDITAR BUILD' : 'NOVA BUILD DE MINERAÇÃO'}
        </div>
        <button onClick={onCancel} style={{ background:'none', border:'1px solid var(--border-subtle)', borderRadius:5, color:'var(--text-secondary)', cursor:'pointer', padding:'4px 8px' }}><X size={13}/></button>
      </div>

      {/* Nome + Nave + Ativa */}
      <div style={{ display:'grid', gridTemplateColumns:'2fr 1fr auto', gap:9, marginBottom:12 }}>
        <div>
          <label style={LS}>Nome da Build *</label>
          <input style={IS} value={name} onChange={e=>setName(e.target.value)} placeholder="ex: Quant Hunter, Farm de Laranite..."/>
        </div>
        <div>
          <label style={LS}>Nave</label>
          <select style={SS} value={ship} onChange={e=>handleShipChange(e.target.value)}>
            {Object.keys(SHIP_CONFIGS).map(s=><option key={s}>{s}</option>)}
          </select>
        </div>
        <div style={{ display:'flex', alignItems:'flex-end', paddingBottom:2 }}>
          <button onClick={()=>setActive(!active)} style={{ display:'flex', alignItems:'center', gap:6, padding:'7px 12px', background:active?'rgba(255,200,0,0.1)':'transparent', border:`1px solid ${active?'rgba(255,200,0,0.4)':'var(--border-subtle)'}`, borderRadius:5, color:active?'var(--accent-gold)':'var(--text-muted)', cursor:'pointer', fontFamily:'"Exo 2",sans-serif', fontSize:11, fontWeight:700, textTransform:'uppercase', whiteSpace:'nowrap' }}>
            <Star size={12}/> {active ? 'Build Ativa ★' : 'Marcar Ativa'}
          </button>
        </div>
      </div>
      <div style={{ fontSize:10, color:'var(--text-muted)', marginBottom:14, padding:'5px 10px', background:'rgba(255,255,255,0.03)', borderRadius:5 }}>
        <strong style={{ color:'var(--accent-primary)' }}>{ship}:</strong> {cfg.desc}
      </div>

      {/* Cabeças de mineração — cada uma com seu laser, seus módulos e craft */}
      <div style={{ marginBottom:14, display:'flex', flexDirection:'column', gap:10 }}>
        <div style={{ fontSize:10, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.08em' }}>🔫 Cabeças de Mineração</div>
        {cfg.lasers.map(slot => {
          const available = lasersBySize(slot.size);
          const laser  = MINING_LASERS_DB.find(l=>l.name===lasers[slot.id]);
          const head   = headConfig[slot.id] || newHeadConfig();
          const usedModuleNames = head.modules.map(m=>m.name);

          return (
            <div key={slot.id} style={{ padding:'12px 14px', background:'rgba(56,189,248,0.04)', border:'1px solid rgba(56,189,248,0.15)', borderRadius:8 }}>
              <div style={{ fontSize:9, fontWeight:700, color:'var(--accent-primary)', textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:6 }}>
                {slot.label}
              </div>

              <select style={{...SS, marginBottom:8}} value={lasers[slot.id]||''} onChange={e=>setLaser(slot.id,e.target.value)}>
                <option value="">— Sem laser —</option>
                {available.map(l=><option key={l.name} value={l.name}>{l.name} · {l.tier}</option>)}
              </select>

              <div style={{ fontSize:9, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:6 }}>Peças equipadas nesta cabeça</div>
              {/* Módulos equipados nesta cabeça */}
              <div style={{ display:'flex', flexWrap:'wrap', gap:6, marginBottom:8 }}>
                {head.modules.map((m,i) => (
                  <div key={i} style={{ display:'flex', alignItems:'center', gap:5, padding:'4px 10px', borderRadius:20, background:`${MODULE_TYPE_COLORS[m.type]||'var(--accent-primary)'}18`, border:`1px solid ${MODULE_TYPE_COLORS[m.type]||'var(--accent-primary)'}44` }}>
                    <span style={{ fontSize:11, fontWeight:700, color:MODULE_TYPE_COLORS[m.type]||'var(--accent-primary)' }}>{m.name}</span>
                    <button onClick={()=>removeModuleFromHead(slot.id,i)} style={{ background:'none', border:'none', cursor:'pointer', color:'var(--text-muted)', padding:0, display:'flex', alignItems:'center' }}><X size={10}/></button>
                  </div>
                ))}
                {head.modules.length === 0 && <span style={{ fontSize:11, color:'var(--text-muted)', fontStyle:'italic' }}>Nenhum módulo equipado</span>}
              </div>
              {head.modules.length < cfg.moduleSlots && (
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(180px,1fr))', gap:5 }}>
                  {MINING_MODULES_DB.filter(m=>!usedModuleNames.includes(m.name)).map(m => (
                    <button key={m.name} onClick={()=>addModuleToHead(slot.id,m)} style={{
                      textAlign:'left', padding:'6px 10px', background:'rgba(255,255,255,0.02)',
                      border:`1px solid ${MODULE_TYPE_COLORS[m.type]||'var(--border-subtle)'}33`,
                      borderRadius:6, cursor:'pointer', transition:'all 0.15s',
                    }}
                    onMouseEnter={e=>{e.currentTarget.style.background=`${MODULE_TYPE_COLORS[m.type]||'var(--accent-primary)'}10`;}}
                    onMouseLeave={e=>{e.currentTarget.style.background='rgba(255,255,255,0.02)';}}>
                      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:5 }}>
                        <span style={{ fontSize:11, fontWeight:700, color:MODULE_TYPE_COLORS[m.type]||'var(--accent-primary)' }}>{m.name}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Notas */}
      <div style={{ marginBottom:12 }}>
        <label style={LS}>Anotações da configuração</label>
                  <textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Anote observações sobre esta configuração..."

          style={{ width:'100%', minHeight:44, padding:'7px 10px', background:'var(--bg-base)', border:'1px solid var(--border-subtle)', borderRadius:5, color:'var(--text-primary)', fontFamily:'"Exo 2",sans-serif', fontSize:12, outline:'none', resize:'vertical', boxSizing:'border-box' }}/>
      </div>

      {error && <div style={{ color:'var(--accent-red)', fontSize:12, marginBottom:8 }}>{error}</div>}
      <div style={{ display:'flex', gap:8, justifyContent:'flex-end' }}>
        <button onClick={onCancel} style={{ padding:'7px 16px', background:'transparent', border:'1px solid var(--border-subtle)', borderRadius:6, color:'var(--text-secondary)', fontFamily:'"Exo 2",sans-serif', fontSize:11, fontWeight:700, cursor:'pointer', textTransform:'uppercase' }}>Cancelar</button>
        <button onClick={handleSave} style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 16px', background:'rgba(52,211,153,0.1)', border:'1px solid rgba(52,211,153,0.3)', borderRadius:6, color:'var(--accent-green)', fontFamily:'"Exo 2",sans-serif', fontSize:11, fontWeight:700, cursor:'pointer', textTransform:'uppercase' }}>
          <Save size={12}/> {build?.id?'Salvar':'Criar Build'}
        </button>
      </div>
    </div>
  );
}

// ── Build Card ─────────────────────────────────────────────────────────────────
function BuildCard({ build, onEdit, onDelete, onToggleActive }) {
  const [expanded, setExpanded] = useState(false);
  const [delConf,  setDelConf]  = useState(false);
  const cfg = SHIP_CONFIGS[build.ship] || SHIP_CONFIGS['Prospector'];
  const headConfig = ensureHeadConfig(build, cfg);

  const laserList = cfg.lasers.map(slot => ({
    slot, laser: MINING_LASERS_DB.find(l=>l.name===build.lasers?.[slot.id]), head: headConfig[slot.id],
  }));

  return (
    <div style={{
      background: build.active ? 'rgba(255,200,0,0.05)' : 'var(--bg-card)',
      border: `1px solid ${build.active ? 'rgba(255,200,0,0.4)' : 'var(--border-subtle)'}`,
      borderRadius:9, overflow:'hidden', marginBottom:8, transition:'all 0.2s',
    }}>
      {/* Header */}
      <div style={{ display:'flex', alignItems:'center', gap:10, padding:'11px 14px', cursor:'pointer' }} onClick={()=>setExpanded(!expanded)}>
        <Pickaxe size={16} style={{ color:build.active?'var(--accent-gold)':'var(--accent-primary)', flexShrink:0 }}/>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginBottom:2 }}>
            <span style={{ fontFamily:'"Exo 2",sans-serif', fontSize:14, fontWeight:700, color:build.active?'var(--accent-gold)':'var(--text-primary)' }}>{build.name}</span>
            {build.active && <span style={{ fontSize:9, padding:'1px 6px', borderRadius:3, background:'rgba(255,200,0,0.15)', color:'var(--accent-gold)', border:'1px solid rgba(255,200,0,0.4)', fontWeight:700 }}>★ ATIVA</span>}
            <span style={{ fontSize:10, color:'var(--text-muted)' }}>🚀 {build.ship}</span>
          </div>
          <div style={{ display:'flex', gap:8, fontSize:10, color:'var(--text-muted)', flexWrap:'wrap' }}>
            {laserList.map(({slot,laser,head}) => laser && (
              <span key={slot.id} style={{ display:'flex', alignItems:'center', gap:3 }}>
                🔫 {laser.name}{head?.craft?.isCrafted ? ' · craftado' : ''}
              </span>
            ))}
            {laserList.some(({head}) => head?.modules?.length > 0) && <span>· módulos equipados</span>}
          </div>
        </div>
        <div style={{ display:'flex', gap:5, flexShrink:0 }} onClick={e=>e.stopPropagation()}>
          <button onClick={()=>onToggleActive(build.id)} title={build.active?'Desmarcar como ativa':'Marcar como ativa'}
            style={{ width:28,height:28,borderRadius:5,border:`1px solid ${build.active?'rgba(255,200,0,0.4)':'var(--border-normal)'}`,background:build.active?'rgba(255,200,0,0.12)':'transparent',color:build.active?'var(--accent-gold)':'var(--text-muted)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center' }}>
            <Star size={12}/>
          </button>
          <button onClick={()=>onEdit(build)} style={{ width:28,height:28,borderRadius:5,border:'1px solid var(--border-normal)',background:'rgba(56,189,248,0.06)',color:'var(--accent-primary)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center' }}>
            <Edit3 size={11}/>
          </button>
          {delConf ? (
            <>
              <button onClick={()=>onDelete(build.id)} style={{ padding:'3px 7px',background:'rgba(251,113,133,0.15)',border:'1px solid rgba(251,113,133,0.4)',borderRadius:3,color:'var(--accent-red)',cursor:'pointer',fontSize:10,fontWeight:700 }}>Sim</button>
              <button onClick={()=>setDelConf(false)} style={{ padding:'3px 7px',background:'transparent',border:'1px solid var(--border-subtle)',borderRadius:3,color:'var(--text-secondary)',cursor:'pointer',fontSize:10 }}>Não</button>
            </>
          ) : (
            <button onClick={()=>setDelConf(true)} style={{ width:28,height:28,borderRadius:5,border:'1px solid rgba(251,113,133,0.2)',background:'rgba(251,113,133,0.06)',color:'var(--accent-red)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center' }}>
              <Trash2 size={11}/>
            </button>
          )}
          {expanded ? <ChevronUp size={13} style={{ color:'var(--text-muted)' }}/> : <ChevronDown size={13} style={{ color:'var(--text-muted)' }}/>}
        </div>
      </div>

      {/* Detalhes expandidos */}
      {expanded && (
        <div style={{ padding:'0 14px 14px', borderTop:'1px solid var(--border-subtle)', background:'rgba(0,0,0,0.08)' }}>
          <div style={{ display:'flex', flexDirection:'column', gap:8, margin:'12px 0' }}>
            {laserList.map(({slot,laser,head}) => (
                <div key={slot.id} style={{ padding:'10px 12px', background:'rgba(56,189,248,0.04)', border:'1px solid rgba(56,189,248,0.12)', borderRadius:7 }}>
                  <div style={{ fontSize:9, fontWeight:700, color:'var(--accent-primary)', textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:5 }}>{slot.label}</div>
                  {laser ? (
                    <>
                      <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:6 }}>
                        <span style={{ fontSize:13, fontWeight:700, color:'var(--text-primary)' }}>{laser.name}</span>
                        {head?.craft?.isCrafted && <span style={{ fontSize:9, fontWeight:700, padding:'1px 6px', borderRadius:3, background:'rgba(251,191,36,0.12)', color:'var(--accent-gold)', border:'1px solid rgba(251,191,36,0.3)' }}>· CRAFTADO</span>}
                      </div>
                      {head?.modules?.length > 0 && (
                        <div style={{ display:'flex', flexWrap:'wrap', gap:5, marginTop:5 }}>
                          {head.modules.map((m,i) => (
                            <span key={i} style={{ fontSize:10, padding:'2px 8px', borderRadius:20, background:`${MODULE_TYPE_COLORS[m.type]||'var(--accent-primary)'}14`, border:`1px solid ${MODULE_TYPE_COLORS[m.type]||'var(--accent-primary)'}33`, color:MODULE_TYPE_COLORS[m.type]||'var(--accent-primary)', fontWeight:700 }}>{m.name}</span>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <div style={{ fontSize:11, color:'var(--text-muted)', fontStyle:'italic' }}>Sem laser</div>
                  )}
                </div>
              )
            )}
          </div>
          {build.notes && (
            <div style={{ padding:'7px 10px', background:'rgba(255,255,255,0.03)', border:'1px solid var(--border-subtle)', borderRadius:5, fontSize:11, color:'var(--text-secondary)', fontStyle:'italic' }}>
              📝 {build.notes}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Aba de Builds ─────────────────────────────────────────────────────────────
function BuildsTab() {
  const [builds,    setBuilds]    = useState(() => loadBuilds());
  const [showForm,  setShowForm]  = useState(false);
  const [editBuild, setEditBuild] = useState(null);
  const [filterShip,setFilterShip]= useState('all');

  function persist(updated) { setBuilds(updated); saveBuilds(updated); }

  function handleSave(build) {
    const updated = builds.some(b=>b.id===build.id)
      ? builds.map(b=>b.id===build.id?build:b)
      : [build, ...builds];
    persist(updated);
    setShowForm(false); setEditBuild(null);
  }

  function handleDelete(id) { persist(builds.filter(b=>b.id!==id)); }

  function handleToggleActive(id) {
    persist(builds.map(b => b.id===id ? {...b, active:!b.active} : b));
  }

  const filtered = filterShip==='all' ? builds : builds.filter(b=>b.ship===filterShip);
  const activeBuild = builds.find(b=>b.active);

  const SS2 = { padding:'5px 22px 5px 8px',background:'var(--bg-base)',border:'1px solid var(--border-subtle)',borderRadius:5,color:'var(--text-primary)',fontFamily:'"Exo 2",sans-serif',fontSize:12,outline:'none',appearance:'none',WebkitAppearance:'none',backgroundImage:"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%237a90b0' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",backgroundRepeat:'no-repeat',backgroundPosition:'right 5px center' };

  return (
    <div>
      {(showForm || editBuild) && (
        <BuildEditor
          build={editBuild}
          onSave={handleSave}
          onCancel={()=>{setShowForm(false);setEditBuild(null);}}
        />
      )}

      {/* Build ativa em destaque */}
      {activeBuild && !showForm && !editBuild && (
        <div style={{ marginBottom:14, padding:'10px 14px', background:'rgba(255,200,0,0.07)', border:'1px solid rgba(255,200,0,0.3)', borderRadius:8, display:'flex', alignItems:'center', gap:10 }}>
          <Star size={16} style={{ color:'var(--accent-gold)', flexShrink:0 }}/>
          <div>
            <div style={{ fontSize:10, fontWeight:700, color:'var(--accent-gold)', textTransform:'uppercase', letterSpacing:'0.08em' }}>Build Ativa Agora</div>
            <div style={{ fontSize:13, fontWeight:700, color:'var(--text-primary)' }}>{activeBuild.name} — {activeBuild.ship}</div>
          </div>
        </div>
      )}

      {/* Controles */}
      <div style={{ display:'flex', gap:8, marginBottom:12, alignItems:'center', flexWrap:'wrap' }}>
        {!showForm && !editBuild && (
          <button onClick={()=>setShowForm(true)} style={{ display:'flex', alignItems:'center', gap:6, padding:'8px 14px', background:'rgba(52,211,153,0.1)', border:'1px solid rgba(52,211,153,0.35)', borderRadius:7, color:'var(--accent-green)', fontFamily:'"Exo 2",sans-serif', fontSize:12, fontWeight:700, letterSpacing:'0.06em', textTransform:'uppercase', cursor:'pointer' }}>
            <Plus size={14}/> Nova Build
          </button>
        )}
        <select style={SS2} value={filterShip} onChange={e=>setFilterShip(e.target.value)}>
          <option value="all">Todas as naves</option>
          {Object.keys(SHIP_CONFIGS).map(s=><option key={s}>{s}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div style={{ textAlign:'center', padding:'50px 20px', color:'var(--text-muted)' }}>
          <Pickaxe size={44} style={{ display:'block', margin:'0 auto 12px', opacity:0.15 }}/>
          <div style={{ fontFamily:'Michroma,sans-serif', fontSize:13, fontWeight:700, marginBottom:8 }}>
            {builds.length===0 ? 'NENHUMA BUILD SALVA' : 'NENHUMA BUILD PARA ESTA NAVE'}
          </div>
          <div style={{ fontSize:12, lineHeight:1.6 }}>
            {builds.length===0 ? 'Clique em "Nova Build" para configurar sua primeira nave de mineração.' : 'Tente selecionar "Todas as naves".'}
          </div>
        </div>
      ) : (
        filtered.map(b => (
          <BuildCard key={b.id} build={b}
            onEdit={b=>{setEditBuild(b);setShowForm(false);}}
            onDelete={handleDelete}
            onToggleActive={handleToggleActive}
          />
        ))
      )}
    </div>
  );
}

function readRefinerySnapshot() {
  const snapshot = loadUexInsight(UEX_INSIGHTS_KEYS.refineries, {}) || {};
  const source = snapshot?.data && !Array.isArray(snapshot.data) ? snapshot.data : snapshot;
  const rows = value => {
    if (Array.isArray(value)) return value;
    if (Array.isArray(value?.data)) return value.data;
    if (Array.isArray(value?.rows)) return value.rows;
    if (Array.isArray(value?.results)) return value.results;
    return [];
  };
  return {
    methods: rows(source?.methods),
    yields: rows(source?.yields),
    capacities: rows(source?.capacities),
    syncedAt: snapshot?.syncedAt || null,
  };
}

function PlannerField({ label, children }) {
  return <label style={{ display:'flex', flexDirection:'column', gap:4, minWidth:0 }}><span style={{ fontSize:9, color:'var(--text-muted)', fontWeight:800, textTransform:'uppercase', letterSpacing:'0.07em' }}>{label}</span>{children}</label>;
}

function RefineryPlannerTab() {
  const [snapshot, setSnapshot] = useState(readRefinerySnapshot);
  const [ore, setOre] = useState('Iron');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('SCU');
  const [terminal, setTerminal] = useState('all');
  const [method, setMethod] = useState('all');
  const [sort, setSort] = useState('bonus');
  const [positiveOnly, setPositiveOnly] = useState(true);
  const [appliedFilters, setAppliedFilters] = useState({ ore:'Iron', terminal:'all', method:'all', positiveOnly:true, sort:'bonus' });
  const [price, setPrice] = useState('');
  const [refineryName, setRefineryName] = useState('');
  const [durationHours, setDurationHours] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [timers, setTimers] = useState(loadRefineryTimers);
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const update = () => { setNow(Date.now()); setTimers(loadRefineryTimers()); };
    const interval = window.setInterval(update, 1000);
    const onCompleted = event => { setNow(Date.now()); setTimers(loadRefineryTimers()); };
    window.addEventListener('sc_refinery_timer_completed', onCompleted);
    return () => { window.clearInterval(interval); window.removeEventListener('sc_refinery_timer_completed', onCompleted); };
  }, []);

  const availableOres = useMemo(() => {
    const names = new Map();
    const candidates = [
      ...DEFAULT_MINEABLE_ORES.map(row => ({ ...row, name:row.name })),
      ...(loadUexMiningDB().minerals || []),
      ...snapshot.yields,
    ];
    candidates
      .filter(row => row && !isOreOrRawCommodity(row))
      .map(refineryCommodityName)
      .filter(Boolean)
      .forEach(name => names.set(String(name).toLocaleLowerCase(), String(name)));
    return [...names.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [snapshot]);

  const terminalOptions = useMemo(() => [...new Set(snapshot.yields.map(refineryTerminalName).filter(name => name && name !== '—'))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [snapshot.yields]);
  const methodOptions = useMemo(() => [...new Set(snapshot.yields.map(row => {
    const id = row?.id_refinery_method ?? row?.refinery_method_id ?? row?.method_id;
    const found = snapshot.methods.find(item => String(item?.id ?? item?.id_refinery_method ?? item?.method_id ?? '') === String(id));
    return row?.method_name || row?.refinery_method_name || row?.method || found?.name || found?.method_name || found?.code;
  }).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [snapshot]);

  const selectedPrice = useMemo(() => {
    const all = [...DEFAULT_MINEABLE_ORES, ...(loadUexMiningDB().minerals || [])];
    const target = String(ore).toLocaleLowerCase();
    const found = all.find(row => String(row.name || row.item_name || '').toLocaleLowerCase() === target);
    return Number(found?.price_sell ?? found?.price ?? found?.value ?? 0) || 0;
  }, [ore]);
  const effectivePrice = Number(price.replace(',', '.')) || selectedPrice;

  const recommendations = useMemo(() => sortRefineryRecommendations(filterRefineryYields({ yields:snapshot.yields, methods:snapshot.methods, ore:appliedFilters.ore, terminal:appliedFilters.terminal, method:appliedFilters.method, positiveOnly:appliedFilters.positiveOnly }), appliedFilters.sort), [snapshot, appliedFilters]);
  const parsedQuantity = parseCargoInput(quantity, unit);

  async function sync() {
    setLoading(true); setError('');
    const [methodsResult, yieldsResult, capacitiesResult] = await Promise.allSettled([fetchRefineryMethods(), fetchRefineryYields(), fetchRefineryCapacities()]);
    const next = {
      methods: methodsResult.status === 'fulfilled' ? methodsResult.value : snapshot.methods,
      yields: yieldsResult.status === 'fulfilled' ? yieldsResult.value : snapshot.yields,
      capacities: capacitiesResult.status === 'fulfilled' ? capacitiesResult.value : snapshot.capacities,
    };
    if (methodsResult.status === 'rejected' && yieldsResult.status === 'rejected') setError('Não foi possível atualizar os dados de refinaria. Verifique a conexão ou sincronize pela tela UEX API (Live).');
    else saveUexInsight(UEX_INSIGHTS_KEYS.refineries, next, { endpoint:'refineries_methods/refineries_yields/refineries_capacities', ttl:'1d' });
    setSnapshot({ ...next, syncedAt:new Date().toISOString() });
    setLoading(false);
  }

  function searchRefineries() {
    setAppliedFilters({ ore, terminal, method, positiveOnly, sort });
    setError('');
  }

  function startRefining() {
    const selectedRefinery = refineryName.trim() || (terminal !== 'all' ? terminal : '');
    const totalMinutes = (Number(durationHours.replace(',', '.')) || 0) * 60 + (Number(durationMinutes.replace(',', '.')) || 0);
    if (!selectedRefinery) return setError('Informe ou selecione a refinaria onde o minério foi deixado.');
    if (totalMinutes <= 0) return setError('Informe uma duração maior que zero para o refino.');
    const timer = createRefineryTimer({ ore, refinery:selectedRefinery, method:method === 'all' ? '' : method, durationMinutes:totalMinutes });
    if (!timer) return setError('Não foi possível criar o temporizador.');
    setTimers(addRefineryTimer(timer));
    setError(''); setDurationHours(''); setDurationMinutes('');
  }

  return <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
    <div style={{ padding:'12px 14px', border:'1px solid rgba(52,211,153,0.25)', borderRadius:9, background:'linear-gradient(135deg,rgba(52,211,153,0.09),rgba(56,189,248,0.04))' }}>
      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:10, flexWrap:'wrap' }}>
        <div><div style={{ display:'flex', alignItems:'center', gap:7, color:'var(--accent-green)', fontSize:12, fontWeight:800, textTransform:'uppercase', letterSpacing:'0.06em' }}><FlaskConical size={15}/> Planejador de Refino</div><div style={{ marginTop:5, color:'var(--text-secondary)', fontSize:11, lineHeight:1.5 }}>Escolha o minério e compare onde o bônus de refino é maior. A estimativa usa os rendimentos sincronizados da UEX e calcula tudo na unidade-base cSCU.</div></div>
        <button type="button" onClick={sync} disabled={loading} style={{ display:'flex', alignItems:'center', gap:6, padding:'7px 10px', border:'1px solid rgba(52,211,153,0.35)', borderRadius:6, background:'rgba(52,211,153,0.08)', color:'var(--accent-green)', cursor:loading?'wait':'pointer', fontSize:10, fontWeight:800 }}><RefreshCw size={12} className={loading ? 'spin' : ''}/> {loading ? 'Atualizando…' : 'Atualizar dados UEX'}</button>
      </div>
    </div>

    <div className="refinery-planner-filters" style={{ display:'grid', gridTemplateColumns:'minmax(150px,1.25fr) minmax(120px,0.8fr) 90px minmax(130px,1fr) minmax(130px,1fr)', gap:8, padding:11, border:'1px solid var(--border-subtle)', borderRadius:8, background:'rgba(0,0,0,0.12)' }}>
      <PlannerField label="Minério"><select value={ore} onChange={event=>setOre(event.target.value)} style={plannerInputStyle}>{availableOres.map(name=><option key={name} value={name}>{name}</option>)}</select></PlannerField>
      <PlannerField label="Quantidade"><input value={quantity} onChange={event=>setQuantity(event.target.value)} inputMode="decimal" placeholder="Ex.: 4,5" style={plannerInputStyle}/></PlannerField>
      <PlannerField label="Unidade"><select value={unit} onChange={event=>setUnit(event.target.value)} style={plannerInputStyle}>{CARGO_UNITS.map(value=><option key={value} value={value}>{value}</option>)}</select></PlannerField>
      <PlannerField label="Refinaria / terminal"><select value={terminal} onChange={event=>setTerminal(event.target.value)} style={plannerInputStyle}><option value="all">Todas</option>{terminalOptions.map(value=><option key={value} value={value}>{value}</option>)}</select></PlannerField>
      <PlannerField label="Método"><select value={method} onChange={event=>setMethod(event.target.value)} style={plannerInputStyle}><option value="all">Todos</option>{methodOptions.map(value=><option key={value} value={value}>{value}</option>)}</select></PlannerField>
      <PlannerField label="Preço de venda refinado (aUEC/SCU)"><input value={price} onChange={event=>setPrice(event.target.value)} inputMode="decimal" placeholder={selectedPrice ? String(selectedPrice) : 'Informe para calcular'} style={plannerInputStyle}/></PlannerField>
      <PlannerField label="Ordenar por"><select value={sort} onChange={event=>setSort(event.target.value)} style={plannerInputStyle}><option value="bonus">Maior bônus</option><option value="yieldRating">Rating de rendimento</option><option value="speed">Velocidade</option><option value="cost">Custo</option></select></PlannerField>
      <label style={{ display:'flex', alignItems:'center', gap:6, alignSelf:'end', minHeight:31, color:'var(--text-secondary)', fontSize:10, fontWeight:700 }}><input type="checkbox" checked={positiveOnly} onChange={event=>setPositiveOnly(event.target.checked)}/> Somente com bônus</label>
      <button type="button" onClick={searchRefineries} style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', gap:6, alignSelf:'end', minHeight:31, padding:'7px 12px', border:0, borderRadius:5, background:'var(--accent-primary)', color:'#06111a', cursor:'pointer', fontSize:10, fontWeight:800 }}><RefreshCw size={12}/> Pesquisar</button>
    </div>

    {error && <div style={{ padding:'8px 10px', border:'1px solid rgba(251,113,133,0.3)', borderRadius:6, background:'rgba(251,113,133,0.08)', color:'var(--accent-red)', fontSize:11 }}>{error}</div>}
    <div style={{ padding:'12px 14px', border:'1px solid rgba(167,139,250,0.25)', borderRadius:8, background:'rgba(167,139,250,0.05)' }}>
      <div style={{ display:'flex', alignItems:'center', gap:7, color:'var(--accent-purple)', fontSize:11, fontWeight:800, textTransform:'uppercase', letterSpacing:'0.06em' }}><Clock3 size={14}/> Temporizador de refino</div>
      <div style={{ margin:'5px 0 10px', color:'var(--text-muted)', fontSize:10 }}>O contador continua mesmo ao trocar de tela. Ao terminar, o projeto emitirá um aviso.</div>
      <div style={{ display:'grid', gridTemplateColumns:'minmax(130px,1fr) 80px 80px minmax(150px,1fr) auto', gap:8, alignItems:'end' }}>
        <PlannerField label="Refinaria utilizada"><input value={refineryName} onChange={event=>setRefineryName(event.target.value)} placeholder={terminal !== 'all' ? terminal : 'Ex.: ARC-L1'} style={plannerInputStyle}/></PlannerField>
        <PlannerField label="Horas"><input value={durationHours} onChange={event=>setDurationHours(event.target.value)} inputMode="numeric" placeholder="0" style={plannerInputStyle}/></PlannerField>
        <PlannerField label="Minutos"><input value={durationMinutes} onChange={event=>setDurationMinutes(event.target.value)} inputMode="numeric" placeholder="0" style={plannerInputStyle}/></PlannerField>
        <div style={{ color:'var(--text-muted)', fontSize:10, paddingBottom:8 }}>Minério: <strong style={{ color:'var(--text-primary)' }}>{ore}</strong>{method !== 'all' && <> · Método: <strong style={{ color:'var(--accent-primary)' }}>{method}</strong></>}</div>
        <button type="button" onClick={startRefining} style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', gap:6, minHeight:31, padding:'7px 10px', border:0, borderRadius:5, background:'var(--accent-purple)', color:'#fff', cursor:'pointer', fontSize:10, fontWeight:800 }}><Clock3 size={12}/> Iniciar refino</button>
      </div>
      {timers.length > 0 && <div style={{ display:'flex', flexDirection:'column', gap:6, marginTop:12 }}>
        {timers.map(timer => { const remaining = getRefineryTimerRemaining(timer, now); const done = remaining <= 0; return <div key={timer.id} style={{ display:'grid', gridTemplateColumns:'minmax(0,1fr) auto auto', gap:10, alignItems:'center', padding:'8px 10px', border:`1px solid ${done?'rgba(52,211,153,0.42)':'var(--border-subtle)'}`, borderRadius:6, background:done?'rgba(52,211,153,0.08)':'rgba(0,0,0,0.15)' }}>
          <div style={{ minWidth:0 }}><strong style={{ color:'var(--text-primary)', fontSize:11 }}>{timer.ore}</strong><div style={{ color:'var(--text-muted)', fontSize:9, marginTop:2 }}>{timer.refinery}{timer.method ? ` · ${timer.method}` : ''}</div></div>
          <div style={{ color:done?'var(--accent-green)':'var(--accent-gold)', fontFamily:'Share Tech Mono,monospace', fontSize:13, fontWeight:800 }}>{done ? <span style={{ display:'inline-flex', alignItems:'center', gap:4 }}><BellRing size={13}/> CONCLUÍDO</span> : formatRefineryTimer(remaining)}</div>
          <button type="button" onClick={()=>setTimers(removeRefineryTimer(timer.id))} style={{ padding:'5px 7px', border:'1px solid var(--border-subtle)', borderRadius:4, background:'transparent', color:'var(--text-muted)', cursor:'pointer', fontSize:9 }}>{done ? 'Arquivar' : 'Cancelar'}</button>
        </div>; })}
      </div>}
    </div>
    {!snapshot.yields.length && <div style={{ padding:'28px 18px', textAlign:'center', border:'1px dashed var(--border-subtle)', borderRadius:8, color:'var(--text-muted)', fontSize:11 }}>Nenhum rendimento de refinaria foi sincronizado ainda. Use “Atualizar dados UEX” ou sincronize a seção Refinarias na Inteligência UEX.</div>}
    {snapshot.yields.length > 0 && !recommendations.length && <div style={{ padding:'28px 18px', textAlign:'center', border:'1px dashed var(--border-subtle)', borderRadius:8, color:'var(--text-muted)', fontSize:11 }}>Nenhuma refinaria encontrada para os filtros atuais.</div>}
    {recommendations.length > 0 && <div style={{ display:'flex', flexDirection:'column', gap:7 }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, color:'var(--text-muted)', fontSize:10 }}><span><strong style={{ color:'var(--text-primary)' }}>{recommendations.length}</strong> opção(ões) para {ore}</span><span>{snapshot.syncedAt ? `Dados: ${new Date(snapshot.syncedAt).toLocaleString('pt-BR')}` : 'Dados locais'}</span></div>
      {recommendations.slice(0, 50).map((row, index) => {
        const estimate = calculateRefineEstimate(parsedQuantity, unit, row.bonus, effectivePrice);
        return <div className="refinery-planner-result" key={`${row.terminal}-${row.method}-${index}`} style={{ display:'grid', gridTemplateColumns:'26px minmax(0,1.3fr) minmax(110px,0.7fr) minmax(170px,1fr)', gap:10, alignItems:'center', padding:'10px 11px', border:`1px solid ${index===0?'rgba(251,191,36,0.38)':'var(--border-subtle)'}`, borderRadius:8, background:index===0?'rgba(251,191,36,0.055)':'rgba(255,255,255,0.025)' }}>
          <div style={{ color:index===0?'var(--accent-gold)':'var(--text-muted)', fontFamily:'Michroma,sans-serif', fontSize:11, fontWeight:800 }}>{index===0?<Trophy size={15}/>:`#${index+1}`}</div>
          <div style={{ minWidth:0 }}><div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}><strong style={{ color:'var(--text-primary)', fontSize:12 }}>{row.terminal}</strong>{index===0&&<span style={{ padding:'1px 5px', borderRadius:3, background:'rgba(251,191,36,0.12)', color:'var(--accent-gold)', border:'1px solid rgba(251,191,36,0.3)', fontSize:8, fontWeight:800 }}>MELHOR BÔNUS</span>}</div><div style={{ marginTop:3, color:'var(--text-muted)', fontSize:10 }}>Método: <strong style={{ color:'var(--accent-primary)' }}>{row.method}</strong></div></div>
          <div><div style={{ color:'var(--accent-green)', fontFamily:'Share Tech Mono,monospace', fontSize:15, fontWeight:800 }}>+{formatCargoNumber(row.bonus, 2)}%</div><div style={{ color:'var(--text-muted)', fontSize:9 }}>rendimento/bônus</div></div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(3,minmax(0,1fr))', gap:7, fontSize:9 }}><span style={{ color:'var(--text-muted)' }}>Saída<strong style={{ display:'block', color:'var(--text-primary)', fontFamily:'Share Tech Mono,monospace', fontSize:11 }}>{parsedQuantity > 0 ? `${formatCargoNumber(estimate.output, 6)} ${normalizeCargoUnit(unit)}` : 'Informe a carga'}</strong></span><span style={{ color:'var(--text-muted)' }}>Total SCU<strong style={{ display:'block', color:'var(--text-primary)', fontFamily:'Share Tech Mono,monospace', fontSize:11 }}>{parsedQuantity > 0 ? `${formatCargoNumber(estimate.outputScu, 6)} SCU` : '—'}</strong></span><span style={{ color:'var(--text-muted)' }}>Valor estimado<strong style={{ display:'block', color:'var(--accent-gold)', fontFamily:'Share Tech Mono,monospace', fontSize:11 }}>{parsedQuantity > 0 && effectivePrice > 0 ? `${formatCargoNumber(estimate.value, 0)} aUEC` : 'Informe preço'}</strong></span></div>
        </div>;
      })}
    </div>}
    <div style={{ display:'flex', alignItems:'flex-start', gap:7, padding:'8px 10px', border:'1px solid rgba(56,189,248,0.18)', borderRadius:6, background:'rgba(56,189,248,0.04)', color:'var(--text-muted)', fontSize:10, lineHeight:1.45 }}><Calculator size={12} style={{ flexShrink:0, marginTop:1, color:'var(--accent-primary)' }}/><span>O valor é uma estimativa: saída = carga informada + bônus percentual da UEX. O preço usado é o valor refinado informado por você ou o preço local disponível. Custos, impostos e perdas não estão incluídos.</span></div>
  </div>;
}

const plannerInputStyle = { width:'100%', boxSizing:'border-box', padding:'7px 8px', border:'1px solid var(--border-subtle)', borderRadius:5, background:'var(--bg-base)', color:'var(--text-primary)', fontFamily:'"Exo 2",sans-serif', fontSize:11, outline:'none' };

export default function MiningPage() {
  const [tab, setTab] = useState('builds');
  return (
    <div style={{ display:'flex',flexDirection:'column',height:'100%',overflow:'hidden' }}>
      <div className="page-header">
        <div>
          <div className="page-title">GUIA DE MINERAÇÃO</div>
          <div className="page-subtitle">Configurações de mineração, bônus de refino e estimativa de saída</div>
        </div>
      </div>
      <div className="page-body">
        <div style={{ display:'flex', gap:6, marginBottom:12, borderBottom:'1px solid var(--border-subtle)', flexWrap:'wrap' }}>
          <button type="button" onClick={()=>setTab('builds')} style={miningTabStyle(tab==='builds')}><Pickaxe size={13}/> Builds de Mineração</button>
          <button type="button" onClick={()=>setTab('refinery')} style={miningTabStyle(tab==='refinery')}><FlaskConical size={13}/> Planejador de Refino</button>
        </div>
        {tab === 'refinery' ? <RefineryPlannerTab /> : <BuildsTab />}
      </div>
    </div>
  );
}

function miningTabStyle(active) {
  return { display:'inline-flex', alignItems:'center', gap:6, padding:'8px 11px', marginBottom:-1, border:'1px solid transparent', borderBottom:`2px solid ${active?'var(--accent-green)':'transparent'}`, borderRadius:'6px 6px 0 0', background:active?'rgba(52,211,153,0.08)':'transparent', color:active?'var(--accent-green)':'var(--text-muted)', cursor:'pointer', fontFamily:'"Exo 2",sans-serif', fontSize:11, fontWeight:800 };
}
