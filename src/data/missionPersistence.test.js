import { preserveMissionCreatedAt } from './missionPersistence';

describe('persistência de data da missão', () => {
  test('mantém created_at original ao editar uma missão antiga', () => {
    const original = { id: 10, title: 'Entrega', created_at: '2026-10-03T12:00:00.000Z' };
    const edited = preserveMissionCreatedAt(original, { ...original, title: 'Entrega corrigida', created_at: '2026-12-12T15:00:00.000Z' });

    expect(edited.created_at).toBe(original.created_at);
    expect(edited.title).toBe('Entrega corrigida');
  });

  test('usa a data recebida para uma nova missão', () => {
    const created = preserveMissionCreatedAt(null, { id: 11, title: 'Nova', created_at: '2026-12-12T15:00:00.000Z' });
    expect(created.created_at).toBe('2026-12-12T15:00:00.000Z');
  });

  test('cria uma data somente quando o novo registro não informa uma', () => {
    const created = preserveMissionCreatedAt(null, { id: 12 }, '2026-12-12T15:00:00.000Z');
    expect(created.created_at).toBe('2026-12-12T15:00:00.000Z');
  });
});
