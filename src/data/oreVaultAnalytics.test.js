import { summarizeOreVaultEntries, summarizeOreVaultByOre, summarizeOreEligibility, findMixedOreUnits } from './oreVaultAnalytics';

describe('oreVaultAnalytics', () => {
  const entries = [
    { id: 1, ore_name: 'Tungsten', quality: '800', unit: 'cSCU', quantity: 543, location: 'Levski', refined: false },
    { id: 2, ore_name: 'Tungsten', quality: '800', unit: 'SCU', quantity: 2, location: 'Levski', refined: false },
    { id: 3, ore_name: 'Tungsten', quality: '500', unit: 'cSCU', quantity: 100, location: 'Orison', refined: true },
  ];

  test('separa lotes pela unidade, qualidade, local e estado refinado', () => {
    const lots = summarizeOreVaultEntries(entries);
    expect(lots).toHaveLength(3);
    expect(lots.find(lot => lot.unit === 'cSCU' && lot.quality === '800').quantity).toBe(543);
    expect(lots.find(lot => lot.unit === 'SCU').quantity).toBe(2);
  });

  test('identifica mistura de unidades sem somar silenciosamente', () => {
    const summary = summarizeOreVaultByOre(entries)[0];
    expect(summary.mixed_unit).toBe(true);
    expect(summary.units.sort()).toEqual(['SCU', 'cSCU'].sort());
    expect(findMixedOreUnits(entries)).toHaveLength(1);
  });

  test('separa lotes elegíveis e não elegíveis pela exigência da blueprint', () => {
    const result = summarizeOreEligibility(entries, { material_name: 'Tungsten', quality_min: 800, quality_operator: '>=' });
    expect(result.eligible_entries).toBe(2);
    expect(result.ineligible_entries).toBe(1);
    expect(result.eligible.map(lot => lot.quality)).toEqual(expect.arrayContaining(['800']));
  });
});
