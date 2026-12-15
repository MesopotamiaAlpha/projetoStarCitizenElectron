import { getArmorIdentity, getDuplicateArmorGroups, getArmorDisplayGroupIdentity, getArmorDisplayGroupLabel } from './armorDedup';

describe('identidade e duplicidades de armaduras', () => {
  test('canonicaliza variante embutida no nome da base', () => {
    expect(getArmorIdentity({ base_name: 'Novikov "Ascension"', variant_name: 'Base' }))
      .toBe(getArmorIdentity({ base_name: 'Novikov', variant_name: 'Ascension' }));
  });

  test('detecta duplicidade entre a variante embutida e a variante separada', () => {
    const groups = getDuplicateArmorGroups([
      { id: 1, is_custom: 1, base_name: 'Novikov "Ascension"', variant_name: 'Base' },
      { id: 2, is_custom: 1, base_name: 'Novikov', variant_name: 'Ascension' },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].entries.map(entry => entry.id)).toEqual([1, 2]);
  });

  test('não mistura variantes diferentes', () => {
    const groups = getDuplicateArmorGroups([
      { id: 1, base_name: 'Novikov', variant_name: 'Ascension' },
      { id: 2, base_name: 'Novikov', variant_name: 'Crush' },
    ]);
    expect(groups).toHaveLength(0);
  });

  test('agrupa peças ADP da mesma cor em um único conjunto visual', () => {
    const pieces = [
      { base_name: 'ADP Core Violet', variant_name: 'Base' },
      { base_name: 'ADP Arms Violet', variant_name: 'Base' },
      { base_name: 'ADP Legs Violet', variant_name: 'Base' },
    ];
    expect(new Set(pieces.map(getArmorDisplayGroupIdentity)).size).toBe(1);
    expect(getArmorDisplayGroupLabel(pieces[0])).toBe('ADP Violet');
  });

  test('não mistura cores diferentes no agrupamento visual', () => {
    expect(getArmorDisplayGroupIdentity({ base_name: 'ADP Core Violet' }))
      .not.toBe(getArmorDisplayGroupIdentity({ base_name: 'ADP Core Red' }));
  });
});
