function numberOrZero(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function missionTimerStartMs(value) {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return numeric < 100000000000 ? numeric * 1000 : numeric;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

export function getMissionTimerElapsed(mission, now = Date.now()) {
  const savedElapsed = numberOrZero(mission?.timer_elapsed);
  if (!mission?.timer_running) return savedElapsed;
  const startedAt = missionTimerStartMs(mission?.timer_started_at);
  if (!startedAt) return savedElapsed;
  return Math.max(savedElapsed, numberOrZero(now - startedAt));
}

export function startMissionTimer(mission, now = Date.now()) {
  const elapsed = numberOrZero(mission?.timer_elapsed);
  const startedAt = now - elapsed;
  return {
    ...mission,
    timer_running: true,
    timer_started_at: new Date(startedAt).toISOString(),
    timer_elapsed: elapsed,
  };
}

export function stopMissionTimer(mission, now = Date.now()) {
  return {
    ...mission,
    timer_running: false,
    timer_started_at: null,
    timer_elapsed: getMissionTimerElapsed({ ...mission, timer_running: true }, now),
  };
}
