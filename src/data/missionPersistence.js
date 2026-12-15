export function preserveMissionCreatedAt(existingMission, incomingMission, fallbackCreatedAt = new Date().toISOString()) {
  const existing = existingMission && typeof existingMission === 'object' ? existingMission : null;
  const incoming = incomingMission && typeof incomingMission === 'object' ? incomingMission : {};
  const originalCreatedAt = existing?.created_at || existing?.createdAt;

  return {
    ...incoming,
    ...(originalCreatedAt ? { created_at: originalCreatedAt } : {}),
    ...(!originalCreatedAt && !incoming.created_at ? { created_at: fallbackCreatedAt } : {}),
  };
}
