const KEY = 'sc_refinery_timers_v1';

function storage() {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
}

export function loadRefineryTimers() {
  try {
    const value = JSON.parse(storage()?.getItem(KEY) || '[]');
    return Array.isArray(value) ? value.filter(timer => timer && timer.id && Number(timer.endsAt) > 0) : [];
  } catch {
    return [];
  }
}

export function saveRefineryTimers(timers) {
  const next = Array.isArray(timers) ? timers : [];
  try { storage()?.setItem(KEY, JSON.stringify(next)); } catch { /* armazenamento indisponível */ }
  return next;
}

export function createRefineryTimer({ ore, refinery, method = '', durationMinutes }) {
  const durationMs = Math.max(60_000, Number(durationMinutes) * 60_000 || 0);
  if (!String(ore || '').trim() || !String(refinery || '').trim() || !durationMs) return null;
  const startedAt = Date.now();
  return {
    id: `refine-${startedAt}-${Math.random().toString(36).slice(2, 8)}`,
    ore: String(ore).trim(),
    refinery: String(refinery).trim(),
    method: String(method || '').trim(),
    durationMs,
    startedAt,
    endsAt: startedAt + durationMs,
    completedAt: null,
    notified: false,
    createdAt: new Date(startedAt).toISOString(),
  };
}

export function addRefineryTimer(timer) {
  if (!timer) return loadRefineryTimers();
  return saveRefineryTimers([timer, ...loadRefineryTimers()]);
}

export function removeRefineryTimer(id) {
  return saveRefineryTimers(loadRefineryTimers().filter(timer => timer.id !== id));
}

export function markRefineryTimerNotified(id, completedAt = Date.now()) {
  return saveRefineryTimers(loadRefineryTimers().map(timer => timer.id === id
    ? { ...timer, notified: true, completedAt: timer.completedAt || completedAt }
    : timer));
}

export function getRefineryTimerRemaining(timer, now = Date.now()) {
  return Math.max(0, Number(timer?.endsAt) - now);
}

export function formatRefineryTimer(ms) {
  const totalSeconds = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${String(hours).padStart(2, '0')}h`;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
