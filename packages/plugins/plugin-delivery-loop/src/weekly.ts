import type { Delivery } from "./contracts.js";

// Call with one project at a time. Count each issue once using its current handoff.
export function weekly(items: Delivery[], now = Date.now()) {
  const scope = items.filter(item => item.inScope && item.updatedAt &&
    Date.parse(item.updatedAt) >= now - 7 * 86_400_000 && item.status !== "cancelled");
  const clean = (item: Delivery) => item.ready && !item.corrected && !item.reopened;
  const groups = new Map<string, { label: string; withSkill: number[]; withoutSkill: number[] }>();
  for (const item of scope) {
    if (!item.experiment || item.profile === "effenco") continue;
    const { host, taskKind, skill, used } = item.experiment;
    const key = JSON.stringify([item.projectId, host, taskKind, skill]);
    const group = groups.get(key) ?? { label: [host, taskKind, skill].join(" · "), withSkill: [], withoutSkill: [] };
    (used ? group.withSkill : group.withoutSkill).push(Number(clean(item)));
    groups.set(key, group);
  }
  const count = (values: number[]) => values.filter(Boolean).length + "/" + values.length;
  return {
    total: scope.length,
    clean: scope.filter(clean).length,
    blocked: scope.filter(item => item.blocker || item.status === "blocked").length,
    corrected: scope.filter(item => item.corrected).length,
    reopened: scope.filter(item => item.reopened).length,
    unknown: scope.filter(item => item.missing.some(check =>
      !item.evidence.some(e => e.check === check && e.result !== "unknown"))).length,
    comparisons: [...groups.values()].map(group => ({
      label: group.label, withSkill: count(group.withSkill), withoutSkill: count(group.withoutSkill),
    })),
  };
}
