// ── Backup & Restauração ──────────────────────────────────────────────────────
// A maior parte dos dados vive em localStorage. Blueprints customizadas (cadastradas
// manualmente) vivem no banco SQLite do Electron — essa categoria usa IPC em vez de
// localStorage pra exportar/importar. Armaduras e Inventário de Itens também vivem
// lá e são exportados por IPC para que imagens, reservas e dados de craft sejam preservados.

const DATA_OVERRIDE_PREFIX = 'sc_data_override_';
const BACKUP_APP_NAME = 'Companheiro Emoto';
// Compatibilidade silenciosa com backups antigos, sem reutilizar a marca antiga
// em nomes de arquivo, mensagens ou novos backups.
const LEGACY_BACKUP_APP_NAME = ['SC', 'Toolbox'].join(' ');

export const BACKUP_CATEGORIES = [
  { id:'orevault',    label:'Baú de Minério',                 keys:['sc_ore_vault_v1','sc_ore_vault_history_v1'] },
  { id:'clanvault',   label:'Cofre do Clã',                    keys:['sc_clan_vault_v1'] },
  { id:'mininggroup', label:'Mineração em Grupo',              keys:['sc_mining_group_v1','sc_mining_builds_v1'] },
    { id:'missions',   label:'Rastreador de Missões',           keys:['sc_missions_v2','sc_obj_library_v1','sc_daily_losses_v1'] },

  { id:'notes',       label:'Bloco de Notas / Textos UEX',      keys:['sc_notes_v1','sc_uex_texts_v1'] },
  { id:'wikelo',      label:'Acompanhamento Wikelo',           keys:['sc_wikelo_missions_v1'] },
  { id:'materials',   label:'Fila de Materiais',               keys:['sc_material_queue_v1'] },
  { id:'locations',   label:'Locais Administrados',              keys:['sc_locations_admin_v1'] },
  { id:'missionadmin', label:'Gerenciador de Missões',              keys:['sc_mission_admin_v1'] },
  { id:'inventory-taxonomy', label:'Categorias e Subcategorias do Inventário', keys:['sc_inventory_taxonomy_v1'] },
  { id:'inventory-items', label:'Inventário de Itens (SQLite)', electron:'inventory' },
  { id:'mission-auto-monitor', label:'Monitor Automático de Missões', keys:['sc_mission_auto_monitor_v1'] },
  { id:'blueprints',  label:'Blueprints do Usuário / SCMDB', electron:'blueprints' },
  { id:'uexsales',    label:'Vendas UEX (Marketplace)',        keys:['sc_uex_sales_v1','sc_uex_catalog_v1'] },
  { id:'uexnegotiations', label:'Negociações UEX / Avaliações', keys:['sc_uex_negotiation_reviews_v1'] },
  { id:'uexconfig',   label:'Configuração e Sincronização UEX', keys:['sc_uex_token_v1','sc_uex_secretkey_v1','sc_uex_username_v1','sc_uex_notif_state_v1','sc_uex_items_db_v1','sc_uex_locations_db_v1','sc_uex_mining_db_v1'], sensitive:true },
  { id:'hangar',       label:'Hangar de Naves / Meu Hangar', keys:['sc_uex_vehicles_catalog_v1','sc_hangar_v1'] },
  { id:'uexinsights',  label:'Inteligência UEX (Mercado/Commodities/Refinarias/Frota)', keys:['sc_uex_marketplace_averages_v1','sc_uex_marketplace_history_v1','sc_uex_marketplace_trends_v1','sc_uex_data_monitor_v1','sc_uex_commodity_alerts_v1','sc_uex_commodity_averages_v1','sc_uex_commodity_status_v1','sc_uex_refineries_v1','sc_uex_refinery_jobs_v1','sc_uex_fleet_v1','sc_uex_loaners_v1','sc_uex_item_attributes_v1','sc_uex_fuel_prices_v1','sc_uex_terminal_distances_v1','sc_uex_market_alerts_v1','sc_uex_market_alert_events_v1','sc_uex_market_alert_settings_v1','sc_uex_market_alert_dismissed_v1'] },
  { id:'dataoverride',label:'Personalizações de Dados (Mineração/Trade/DPS/Cargo/Market)', keys:[], dynamicPrefix: DATA_OVERRIDE_PREFIX },
  { id:'provenance',  label:'Procedência dos Dados',           keys:['sc_provenance_v1'] },
];

// Categorias legadas que não fazem parte do backup modular.
export const UNSUPPORTED_CATEGORIES = [
  'Armaduras (Todas as Armaduras / Meus Sets)',
];

function keysForCategory(cat) {
  if (cat.dynamicPrefix) {
    return Object.keys(localStorage).filter(k => k.startsWith(cat.dynamicPrefix));
  }
  return cat.keys || [];
}

function countFromRaw(raw) {
  try {
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.length;
    if (parsed && Array.isArray(parsed.entries)) return parsed.entries.length;
    if (parsed && Array.isArray(parsed.itens)) return parsed.itens.length;
    return 1;
  } catch { return 0; }
}

async function fetchElectronCategoryData(cat) {
  if (cat.electron === 'blueprints') {
    if (!window.electronAPI?.bpExportCustom) return [];
    try { return await window.electronAPI.bpExportCustom(); } catch { return []; }
  }
  if (cat.electron === 'inventory') {
    if (!window.electronAPI?.inventoryExportBackup) return { records: [] };
    try { return await window.electronAPI.inventoryExportBackup(); } catch { return { records: [] }; }
  }
  return [];
}

/** Quantos itens/registros uma categoria tem guardado agora (pra mostrar antes de exportar). */
export async function countCategoryItems(cat) {
  if (cat.electron) {
    const list = await fetchElectronCategoryData(cat);
    return cat.electron === 'inventory' ? (list.records || []).length : list.length;
  }
  return keysForCategory(cat).reduce((total, k) => total + countFromRaw(localStorage.getItem(k)), 0);
}

/** Mesma contagem, mas lendo de um backup já carregado (pra tela de restauração). */
export function countCategoryItemsFromBackup(cat, backup) {
  if (cat.electron) {
    const value = backup.electron?.[cat.electron];
    return cat.electron === 'inventory' ? (value?.records || []).length : (value?.length || 0);
  }
  const keys = cat.dynamicPrefix
    ? Object.keys(backup.data).filter(k => k.startsWith(cat.dynamicPrefix))
    : cat.keys;
  return keys.reduce((total, k) => total + countFromRaw(backup.data[k]), 0);
}

/** Monta o objeto de backup para as categorias selecionadas. */
export async function buildBackup(selectedIds) {
  const categories = BACKUP_CATEGORIES.filter(c => selectedIds.includes(c.id));
  const data = {};
  const electronData = {};
  for (const cat of categories) {
    if (cat.electron) {
      electronData[cat.electron] = await fetchElectronCategoryData(cat);
      continue;
    }
    keysForCategory(cat).forEach(k => {
      const raw = localStorage.getItem(k);
      if (raw !== null) data[k] = raw; // guarda a string crua, sem re-parsear
    });
  }
  return {
    app: BACKUP_APP_NAME,
    version: 2,
    exported_at: new Date().toISOString(),
    categories: categories.map(c => c.id),
    data,
    electron: electronData,
  };
}

/** Dispara o download do backup como arquivo .json. */
export async function downloadBackup(selectedIds) {
  const backup = await buildBackup(selectedIds);
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const stamp = new Date().toISOString().slice(0,10);
  const scope = selectedIds.length === BACKUP_CATEGORIES.length ? 'completo' : selectedIds.join('-');
  a.download = `companheiro-emoto-backup-${scope}-${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
  return backup;
}

/** Lê e valida um arquivo de backup selecionado pelo usuário. Retorna o objeto parseado. */
export async function readBackupFile(file) {
  const text = await file.text();
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { throw new Error('Arquivo inválido — não é um JSON válido.'); }
  if (!parsed || ![BACKUP_APP_NAME, LEGACY_BACKUP_APP_NAME].includes(parsed.app) || !parsed.data) {
    throw new Error('Este arquivo não parece ser um backup válido do Companheiro Emoto.');
  }
  return parsed;
}

/** Quais categorias conhecidas este backup realmente contém dados. */
export function categoriesInBackup(backup) {
  return BACKUP_CATEGORIES.filter(cat => {
    if (cat.electron) {
      const value = backup.electron && backup.electron[cat.electron];
      return cat.electron === 'inventory'
        ? Boolean(value?.records?.length)
        : Boolean(value?.length);
    }
    if (cat.dynamicPrefix) {
      return Object.keys(backup.data).some(k => k.startsWith(cat.dynamicPrefix));
    }
    return cat.keys.some(k => backup.data[k] !== undefined);
  });
}

/** Restaura as categorias selecionadas de um backup já validado. Sobrescreve os dados atuais. */
export async function restoreBackup(backup, selectedIds) {
  let restoredKeys = 0;
  const categories = BACKUP_CATEGORIES.filter(c => selectedIds.includes(c.id));
  const labels = [];
  for (const cat of categories) {
    if (cat.electron === 'blueprints') {
      if (window.electronAPI?.bpImportCustom && backup.electron?.blueprints) {
        const res = await window.electronAPI.bpImportCustom(backup.electron.blueprints);
        restoredKeys += (res.imported || 0) + (res.updated || 0);
        const details = [];
        if (res.imported) details.push(`${res.imported} nova${res.imported !== 1 ? 's' : ''}`);
        if (res.updated) details.push(`${res.updated} atualizada${res.updated !== 1 ? 's' : ''}`);
        if (res.skipped) details.push(`${res.skipped} sem alteração`);
        labels.push(`${cat.label}${details.length ? ` (${details.join(', ')})` : ''}`);
      }
      continue;
    }
    if (cat.electron === 'inventory') {
      if (window.electronAPI?.inventoryImportBackup && backup.electron?.inventory) {
        const res = await window.electronAPI.inventoryImportBackup(backup.electron.inventory);
        restoredKeys += res.imported || 0;
        const details = [];
        if (res.imported) details.push(`${res.imported} novo${res.imported !== 1 ? 's' : ''}`);
        if (res.skipped) details.push(`${res.skipped} já existente(s)/inválido(s)`);
        labels.push(`${cat.label}${details.length ? ` (${details.join(', ')})` : ''}`);
      }
      continue;
    }
    const keysToRestore = cat.dynamicPrefix
      ? Object.keys(backup.data).filter(k => k.startsWith(cat.dynamicPrefix))
      : cat.keys;
    keysToRestore.forEach(k => {
      if (backup.data[k] !== undefined) {
        localStorage.setItem(k, backup.data[k]);
        restoredKeys++;
      }
    });
    labels.push(cat.label);
  }
  return { restoredKeys, categories: labels };
}
