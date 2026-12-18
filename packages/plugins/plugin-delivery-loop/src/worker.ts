import { createHash } from "node:crypto";
import { definePlugin, runWorker, z, type PluginContext, type PluginPerformActionContext, type ToolRunContext } from "@paperclipai/plugin-sdk";
import { profiles, type Brief, type Delivery, type Profile } from "./contracts.js";
import { advice, agentRecord, bindings, boardChecks, boardRecord, describe, edit, signalInput } from "./delivery.js";
import { readTool, recordTool } from "./manifest.js";
import { handoffs } from "./store.js";

const id = z.uuid();
const pageSize = 100;

function boardScope(params: Record<string, unknown>, { actor }: PluginPerformActionContext) {
  if (actor.type !== "user" || !actor.userId || !actor.companyId || actor.companyId !== params.companyId) {
    throw new Error("This action requires a board user in the selected company.");
  }
  // The SDK may supply renderEnvironment. Never accept an actor in the payload.
  const { companyId, issueId, renderEnvironment: _, ...input } = params;
  return { companyId: id.parse(companyId), issueId: id.parse(issueId), userId: actor.userId, input };
}

export async function setup(ctx: PluginContext) {
  const store = handoffs(ctx.db);

  async function load(companyId: string, issueId: string) {
    const issue = await ctx.issues.get(issueId, companyId);
    if (!issue || issue.id !== issueId || issue.companyId !== companyId || issue.hiddenAt) {
      throw new Error("Task unavailable in this company.");
    }
    if (!issue.projectId) return null;
    const profile = bindings(await ctx.config.get(companyId)).get(issue.projectId);
    if (!profile) return null;
    const rows = await store.list(companyId, issue.projectId, profile, [issue.id]);
    return { issue, current: describe(issue, profile, rows.get(issue.id)) };
  }

  async function audit(current: Delivery, actorId: string, action: string) {
    await ctx.activity.log({
      companyId: current.companyId, entityType: "issue", entityId: current.issueId,
      message: "Delivery loop " + action,
      metadata: { projectId: current.projectId, version: current.version, actorId },
    });
  }

  ctx.data.register("delivery", async ({ companyId, issueId }) =>
    (await load(id.parse(companyId), id.parse(issueId)))?.current ?? null);

  async function projectBrief(companyId: string, projectId: string, profile: Profile) {
    // Filter through the host's issue visibility policy before reading any plugin data.
    const visible = await ctx.issues.list({ companyId, projectId, limit: pageSize + 1 });
    const issues = visible.slice(0, pageSize).filter(issue =>
      issue.companyId === companyId && issue.projectId === projectId && !issue.hiddenAt && issue.status !== "cancelled");
    const rows = await store.list(companyId, projectId, profile, issues.map(issue => issue.id));
    const items = issues.filter(issue => rows.has(issue.id)).map(issue => describe(issue, profile, rows.get(issue.id)));
    items.sort((a, b) => Number(!!b.blocker) - Number(!!a.blocker) ||
      Number(a.ready) - Number(b.ready) || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
    return { projectId, profile, items, advice: profile === "effenco" ? null : advice(items), truncated: visible.length > pageSize };
  }

  ctx.data.register("brief", async params => {
    const companyId = id.parse(params.companyId);
    const projects = bindings(await ctx.config.get(companyId));
    const brief: Brief = { projects: [] };
    for (const [projectId, profile] of projects) {
      brief.projects.push(await projectBrief(companyId, projectId, profile));
    }
    return brief;
  });

  ctx.actions.register("record", async (params, context) => {
    const { companyId, issueId, userId, input } = boardScope(params, context);
    const task = await load(companyId, issueId);
    if (!task) throw new Error("Configure this project first.");
    const change = boardRecord.parse(input);
    const { issue, current } = task;
    const snapshot = edit(current, change, "board");
    const saved = await store.save(current, snapshot);
    await audit(saved, userId, change.blocker ? "blocker recorded" : "handoff recorded");
    if (change.blocker && issue.status !== "blocked") {
      // Persist the unblock instructions first so a failed host write remains recoverable.
      await ctx.issues.update(issueId, { status: "blocked" }, companyId, { actorUserId: userId });
    }
    return { version: saved.version };
  });

  ctx.actions.register("signal", async (params, context) => {
    const { companyId, issueId, userId, input } = boardScope(params, context);
    const { version, signal } = signalInput.parse(input);
    const task = await load(companyId, issueId);
    if (!task || task.current.profile === "effenco") throw new Error("No wake authority for this project.");
    const { current, issue } = task;
    if (current.version !== version) throw new Error("Handoff changed. Refresh before resuming.");
    if (!current.blocker || issue.status !== "blocked" || !issue.assigneeAgentId || issue.assigneeUserId) {
      throw new Error("Only an assigned task waiting on a recorded blocker can be signalled.");
    }
    const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();
    if (current.wake === "pending" || normalize(signal) === normalize(current.lastSignal ?? "") ||
      normalize(signal) === normalize(current.blocker.condition)) {
      throw new Error("Supply new evidence that the recorded condition changed.");
    }
    const snapshot = {
      revision: current.revision, target: current.target, next: current.next, evidence: current.evidence,
      inScope: current.inScope, reopened: current.reopened, experiment: current.experiment,
      corrected: current.corrected, blocker: current.blocker,
      lastSignal: signal, updatedAt: new Date().toISOString(),
    };
    const key = createHash("sha256").update(JSON.stringify([companyId, issueId, current.revision, normalize(signal)])).digest("hex");
    const pending = await store.save(current, { ...snapshot, wake: "pending" });
    let queued = false;
    try {
      await audit(pending, userId, "changed evidence recorded");
      const result = await ctx.issues.requestWakeup(issueId, companyId, {
        actorUserId: userId, reason: "delivery_evidence_changed", contextSource: "delivery-loop",
        idempotencyKey: "delivery:" + key,
      });
      queued = result.queued;
    } finally {
      await store.save(pending, { ...snapshot, wake: queued ? "queued" : "declined", blocker: queued ? null : snapshot.blocker });
    }
    return { queued };
  });

  async function agentTask(issueId: string, run: ToolRunContext) {
    const task = await load(id.parse(run.companyId), issueId);
    if (!task || task.current.projectId !== run.projectId || !run.agentId || !run.runId ||
      task.issue.assigneeAgentId !== run.agentId) {
      throw new Error("The task is outside this run's assignment.");
    }
    return task;
  }

  ctx.tools.register(readTool.name, readTool, async (input, run) => {
    const { issueId } = z.strictObject({ issueId: id }).parse(input);
    const { current } = await agentTask(issueId, run);
    const checks = profiles[current.profile].checks.map(check => ({ check, boardOnly: boardChecks.has(check) }));
    // Give the assignee only an aggregate hint, never another task's evidence.
    const { advice } = await projectBrief(run.companyId, current.projectId, current.profile);
    return { content: JSON.stringify({ ...current, checks, advice }) };
  });

  ctx.tools.register(recordTool.name, recordTool, async (input, run) => {
    const { issueId, ...change } = agentRecord.extend({ issueId: id }).parse(input);
    const { current, issue } = await agentTask(issueId, run);
    // The host assertion can adopt a stale checkout. A report must never initiate that adoption.
    if (issue.status !== "in_progress" || issue.checkoutRunId !== run.runId) {
      throw new Error("Checkout ownership does not match the current run.");
    }
    const snapshot = edit(current, change, "agent");
    const owner = await ctx.issues.assertCheckoutOwner({
      companyId: current.companyId, issueId, actorAgentId: run.agentId, actorRunId: run.runId,
    });
    if (owner.issueId !== issueId || owner.status !== "in_progress" ||
      owner.checkoutRunId !== run.runId || owner.assigneeAgentId !== run.agentId) {
      throw new Error("The current run must own the active checkout.");
    }
    const saved = await store.save(current, snapshot);
    await audit(saved, run.runId, "agent handoff recorded");
    return { content: JSON.stringify({ version: saved.version }) };
  });
}

const plugin = definePlugin({ setup });
export default plugin;
runWorker(plugin, import.meta.url);
