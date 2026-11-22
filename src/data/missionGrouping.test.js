import { groupRecurringMissions, missionGroupIdentity } from './missionGrouping';

describe('agrupamento de missões recorrentes', () => {
  test('preserva cada execução e calcula resumo do grupo', () => {
    const groups = groupRecurringMissions([
      { id: 'a', title: 'Entrega de Carga', type: 'Delivery', faction: 'Foxwell', reward: 1000, status: 'Completed', timer_elapsed: 3600000, created_at: '2026-11-20T10:00:00Z' },
      { id: 'b', title: '[AUTO] Entrega de Carga', type: 'Delivery', faction: 'Foxwell', reward: 1500, status: 'Active', created_at: '2026-11-21T10:00:00Z' },
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].count).toBe(2);
    expect(groups[0].executions.map(item => item.id)).toEqual(['b', 'a']);
    expect(groups[0].completedCount).toBe(1);
    expect(groups[0].activeCount).toBe(1);
    expect(groups[0].totalReward).toBe(1000);
    expect(groups[0].averageReward).toBe(1000);
    expect(groups[0].successRate).toBe(50);
    expect(groups[0].averageDurationMs).toBe(3600000);
    expect(groups[0].rewardPerHour).toBe(1000);
    expect(groups[0].bestReward).toBe(1000);
    expect(groups[0].lowestReward).toBe(1000);
  });

  test('não mistura contratos técnicos diferentes com o mesmo título', () => {
    const first = { title: 'Resgate', type: 'Mercenary', faction: 'UEE', contract_definition_id: 'contract-a', external_generator: 'generator-a' };
    const second = { ...first, contract_definition_id: 'contract-b' };
    expect(missionGroupIdentity(first)).not.toBe(missionGroupIdentity(second));
    expect(groupRecurringMissions([first, second])).toHaveLength(2);
  });

  test('mantém missões antigas sem identificadores técnicos compatíveis', () => {
    const groups = groupRecurringMissions([
      { id: 1, title: 'Patrulha', type: 'Bounty Hunt', faction: 'Crusader' },
      { id: 2, title: 'patrulha', type: 'Bounty Hunt', faction: 'Crusader' },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].executions).toHaveLength(2);
  });
});
