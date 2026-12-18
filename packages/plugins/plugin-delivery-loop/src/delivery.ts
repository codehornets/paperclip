import { z } from "@paperclipai/plugin-sdk";
import { profiles, type Delivery, type Profile } from "./contracts.js";

const text = z.string().trim().min(1);
export const version = z.number().int().nonnegative();
const recordFields = {
  version,
  revision: text.max(160),
  target: text.max(160).optional(),
  next: text.max(1000),
  evidence: z.strictObject({
    check: text.max(80),
    reference: text.max(500),
    result: z.enum(["passed", "failed", "unknown"]),
  }).optional(),
};
export const agentRecord = z.strictObject({
  ...recordFields,
  experiment: z.strictObject({
    host: text.max(60), taskKind: text.max(80), skill: text.max(100), used: z.boolean(),
  }).optional(),
});
export const boardRecord = z.strictObject({
  ...recordFields,
  inScope: z.boolean().optional(),
  reopened: z.boolean().optional(),
  correction: z.boolean().optional(),
  blocker: z.strictObject({ owner: text.max(120), condition: text.max(500) }).optional(),
});
export const signalInput = z.strictObject({ version, signal: text.max(500) });
export const boardChecks = new Set(["YouTrack scope", "Merchant acceptance"]);

export function bindings(config: Record<string, unknown>) {
  const result = new Map<string, Profile>();
  for (const key of Object.keys(profiles) as Profile[]) {
    const raw = config[key];
    if (raw == null || raw === "") continue;
    const projectId = z.uuid().parse(raw).toLowerCase();
    if (result.has(projectId)) throw new Error("Use one delivery profile per project.");
    result.set(projectId, key);
  }
  return result;
}

export type Snapshot = Pick<Delivery, "revision" | "next" | "evidence" | "blocker" | "corrected" | "target" | "inScope" | "reopened" | "experiment" | "updatedAt" | "lastSignal" | "wake">;
export type Row = { issue_id: string; version: number; snapshot: Snapshot };
export type Task = {
  id: string; companyId: string; identifier: string | null; title: string; status: string;
  projectId: string | null; assigneeAgentId: string | null;
};

export function describe(issue: Task, profile: Profile, row?: Row): Delivery {
  const snapshot = row?.snapshot ?? {
    revision: "", next: "", evidence: [], blocker: null, corrected: false, inScope: false, reopened: false,
    updatedAt: null, lastSignal: null, wake: null,
  };
  const missing = profiles[profile].checks.filter(check =>
    !snapshot.evidence.some(e => e.check === check && e.result === "passed" &&
      (!boardChecks.has(check) || e.source === "board")),
  );
  return {
    ...snapshot, companyId: issue.companyId, projectId: issue.projectId!, issueId: issue.id,
    identifier: issue.identifier ?? issue.id, title: issue.title, status: issue.status,
    profile, version: row?.version ?? 0, missing,
    ready: !missing.length && !snapshot.blocker && !["blocked", "cancelled"].includes(issue.status),
  };
}

export function edit(current: Delivery, change: z.infer<typeof boardRecord> & Pick<Delivery, "experiment">, source: "board" | "agent"): Snapshot {
  if (current.version !== change.version) throw new Error("Handoff changed. Refresh before saving.");
  if (current.wake === "pending") {
    // A stopped worker may leave a claim behind. Only a deliberate board re-park
    // can retire it, and it cannot replay the same evidence.
    const claimed = Date.parse(current.updatedAt ?? "");
    if (source !== "board" || !change.blocker || !Number.isFinite(claimed) || Date.now() - claimed < 300_000) {
      throw new Error("Wake pending. Check the agent run before recording a new blocker after five minutes.");
    }
  }
  if (change.blocker && (current.profile === "effenco" || !["todo", "in_progress", "blocked"].includes(current.status))) {
    throw new Error("This issue cannot be parked here.");
  }
  const check = change.evidence?.check;
  if (check && !(profiles[current.profile].checks as readonly string[]).includes(check)) {
    throw new Error("Check does not belong to this project.");
  }
  if (source === "agent" && (change.blocker || change.correction || (check && boardChecks.has(check)))) {
    throw new Error("Only the board can record this decision.");
  }
  if (current.profile === "effenco" && change.experiment) {
    throw new Error("Effenco is excluded from skill comparisons.");
  }
  const target = change.target ?? current.target;
  const sameArtifact = current.revision === change.revision && current.target === target;
  const evidence = sameArtifact ? current.evidence.filter(e => e.check !== check) : [];
  if (change.evidence) evidence.push({ ...change.evidence, source });
  return {
    revision: change.revision, target, next: change.next, evidence,
    inScope: change.inScope ?? current.inScope,
    reopened: current.reopened || !!change.reopened,
    experiment: change.experiment ?? (sameArtifact ? current.experiment : undefined),
    blocker: change.blocker ?? current.blocker, corrected: current.corrected || !!change.correction,
    updatedAt: new Date().toISOString(), lastSignal: current.lastSignal,
    wake: change.blocker ? null : current.wake,
  };
}

// Keep advice local to the project and based on different issues, not repeated runs.
export function advice(items: Delivery[]): string | null {
  const counts = new Map<string, number>();
  for (const task of items) {
    if (task.status === "cancelled") continue;
    for (const e of task.evidence) {
      if (e.result === "failed") counts.set(e.check, (counts.get(e.check) ?? 0) + 1);
    }
  }
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= 2 ? `Review “${top[0]}” before the next handoff. It failed on ${top[1]} tasks.` : null;
}
