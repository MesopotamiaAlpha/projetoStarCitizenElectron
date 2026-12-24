import { qualityRequirementLabel } from './materialQueue';

// Retorna uma entrada por blueprint + exigência, preservando qualidades diferentes.
export function getBlueprintLabels(item) {
  const seen = new Set();
  return (Array.isArray(item?.usedBy) ? item.usedBy : []).reduce((labels, usage) => {
    const name = String(usage?.bpName || '').trim();
    if (!name) return labels;
    const requirement = qualityRequirementLabel(usage.quality_min, usage.quality_operator);
    const key = `${name.toLocaleLowerCase()}::${requirement}`;
    if (!seen.has(key)) {
      seen.add(key);
      labels.push({ name, requirement, label: `${name} · ${requirement}` });
    }
    return labels;
  }, []);
}
