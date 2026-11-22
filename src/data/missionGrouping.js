function normalizeMissionGroupPart(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\[(?:bp\??|auto|manual)\]/gi, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function missionDateValue(mission) {
  const value = mission?.created_at || mission?.updated_at || mission?.completed_at || '';
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

function missionGroupIdentity(mission) {
  const title = normalizeMissionGroupPart(mission?.canonical_title || mission?.title || mission?.name || 'missao-sem-titulo');
  const type = normalizeMissionGroupPart(mission?.type);
  const faction = normalizeMissionGroupPart(mission?.faction);
  const definition = normalizeMissionGroupPart(mission?.contract_definition_id || mission?.contractDefinitionId);
  const generator = normalizeMissionGroupPart(mission?.external_generator || mission?.generator);
  return [title, type, faction, definition, generator].join('||');
}

function sameVariant(a, b) {
  return Number(a?.reward) === Number(b?.reward)
    && String(a?.location || '') === String(b?.location || '')
    && String(a?.system || '') === String(b?.system || '')
    && String(a?.difficulty || '') === String(b?.difficulty || '');
}

export function groupRecurringMissions(missions = []) {
  const map = new Map();
  missions.forEach((mission, index) => {
    const key = missionGroupIdentity(mission);
    if (!map.has(key)) {
      map.set(key, {
        key,
        title: mission.canonical_title || mission.title || mission.name || 'Missão sem título',
        type: mission.type || 'Outro',
        faction: mission.faction || '',
        system: mission.system || '',
        difficulty: mission.difficulty || '',
        executions: [],
        variants: [],
        best: mission,
        latest: mission,
        firstIndex: index,
      });
    }
    const group = map.get(key);
    group.executions.push(mission);
    if (!group.variants.some(item => sameVariant(item, mission))) group.variants.push(mission);
    if (missionDateValue(mission) >= missionDateValue(group.latest)) group.latest = mission;
    if ((Number(mission.reward) || 0) > (Number(group.best.reward) || 0)) group.best = mission;
  });

  return [...map.values()].map(group => {
    const executions = [...group.executions].sort((a, b) => missionDateValue(b) - missionDateValue(a));
    const completed = executions.filter(item => item.status === 'Completed');
    const active = executions.filter(item => item.status === 'Active');
    const failed = executions.filter(item => item.status === 'Failed');
    const abandoned = executions.filter(item => item.status === 'Abandoned');
    const totalReward = completed.reduce((sum, item) => sum + Math.max(0, Number(item.reward) || 0), 0);
    const rewarded = completed.filter(item => Number(item.reward) > 0);
    const totalDurationMs = completed.reduce((sum, item) => sum + Math.max(0, Number(item.timer_elapsed) || 0), 0);
    const timedCompleted = completed.filter(item => Number(item.timer_elapsed) > 0);
    const rewards = rewarded.map(item => Number(item.reward) || 0);
    return {
      ...group,
      executions,
      latest: executions[0] || group.latest,
      count: executions.length,
      completedCount: completed.length,
      activeCount: active.length,
      failedCount: failed.length,
      abandonedCount: abandoned.length,
      totalReward,
      averageReward: completed.length ? totalReward / completed.length : 0,
      successRate: executions.length ? completed.length / executions.length * 100 : 0,
      bestReward: rewards.length ? Math.max(...rewards) : 0,
      lowestReward: rewards.length ? Math.min(...rewards) : 0,
      averageDurationMs: timedCompleted.length ? totalDurationMs / timedCompleted.length : 0,
      rewardPerHour: totalDurationMs > 0 ? totalReward / (totalDurationMs / 3600000) : 0,
    };
  });
}

export function missionBelongsToGroup(mission, group) {
  return Boolean(group && missionGroupIdentity(mission) === group.key);
}

export { normalizeMissionGroupPart, missionGroupIdentity };
