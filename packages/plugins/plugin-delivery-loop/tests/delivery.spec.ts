import { randomUUID } from "node:crypto";
import { describe, it, expect, vi } from "vitest";
import { createTestHarness } from "@paperclipai/plugin-sdk/testing";
import { pluginManifestV1Schema } from "../../../shared/src/validators/plugin.js";
import type { Brief, Delivery } from "../src/contracts.js";
import { profiles } from "../src/contracts.js";
import { edit, type Row } from "../src/delivery.js";
import { weekly } from "../src/weekly.js";
import manifest from "../src/manifest.js";
import plugin from "../src/worker.js";

const companyId = randomUUID();
const projectId = randomUUID();
const issueId = randomUUID();
const run = { companyId, projectId, runId: randomUUID(), agentId: randomUUID() };
const board = { companyId, actor: { type: "user" as const, userId: "board-user" } };
const task = {
  id: issueId, projectId, companyId, title: "Checkout", status: "in_progress",
  assigneeAgentId: run.agentId, checkoutRunId: run.runId, identifier: "SHOP-4",
};
const initial = { issueId, revision: "rev1", version: 0, next: "Verify the next step" };
const blocker = { owner: "Owner", condition: "Receipt photo required" };
const evidence = { check: "Focused checks", result: "passed", reference: "Run 4" };

async function fixture(config: Record<string,string> = { sellhand: projectId }) {
  const h = createTestHarness({ manifest });
  h.setConfig(config);
  h.seed({ issues: [task as never] });
  // Exercise the real SDK handlers with a conditional storage double.
  const table = new Map<string, Row>();
  h.ctx.db.query = async <T>(_sql: string, args: unknown[] = []) =>
    args.slice(3).flatMap(key => table.get([...args.slice(0, 3), key].join("/")) ?? []) as T[];
  h.ctx.db.execute = async (_sql, args = []) => {
    const key = args.slice(0, 4).join("/");
    const prior = table.get(key);
    if ((prior?.version ?? 0) !== (args[5] ?? 0)) return { rowCount: 0 };
    table.set(key, { issue_id: String(args[3]), version: (prior?.version ?? 0) + 1, snapshot: JSON.parse(String(args[4])) });
    return { rowCount: 1 };
  };
  await plugin.definition.setup(h.ctx);
  const read = () => h.getData<Delivery>("delivery", { companyId, issueId });
  const save = (data = {}) => h.performAction("record", { ...initial, ...data }, board);
  const signal = (version: number, signal = "Receipt 234") => h.performAction("signal", { issueId, signal, version }, board);
  return { h, read, save, signal };
}

describe("project delivery plugin", () => {
  it("passes the host manifest validator and keeps unmapped projects disabled", async () => {
    expect(pluginManifestV1Schema.parse(manifest).tools).toHaveLength(2);
    const { h, read, save } = await fixture({});
    expect(await read()).toBeNull();
    await expect(save()).rejects.toThrow("Configure");
    h.setConfig({ sellhand: projectId, outnow: projectId });
    await expect(read()).rejects.toThrow("one delivery profile");
  });

  it("invalidates evidence on a new revision, keeps corrections and never completes the task", async () => {
    const { h, read, save } = await fixture({ outnow: projectId });
    for (const [version, check] of profiles.outnow.checks.entries()) {
      await save({ version, evidence: { ...evidence, check }, correction: version === 0 });
    }
    const ready = await read();
    expect(ready).toMatchObject({ ready: true, corrected: true, missing: [], status: "in_progress" });
    await save({ version: ready.version, revision: "rev2" });
    expect(await read()).toMatchObject({ ready: false, corrected: true, evidence: [] });
    await expect(save()).rejects.toThrow("Refresh");
    expect(h.activity.length).toBe(ready.version + 1);
  });

  it("binds tools to project, assignee and checkout and rejects forged decisions", async () => {
    const { h, read } = await fixture();
    await h.executeTool("delivery_record", { ...initial, evidence }, run);
    expect((await read()).evidence[0]).toMatchObject({ source: "agent" });
    const agentRead = await h.executeTool("delivery_read", { issueId }, run);
    expect(JSON.parse(agentRead.content!)).toMatchObject({ next: initial.next, version: 1 });
    await expect(h.executeTool("delivery_read", { issueId }, { ...run, projectId: randomUUID() })).rejects.toThrow("assignment");
    await expect(h.executeTool("delivery_record", { ...initial, version: 1 }, { ...run, runId: randomUUID() })).rejects.toThrow("ownership");
    await expect(h.executeTool("delivery_record", { ...initial, version: 1, evidence: { ...evidence, check: "Merchant acceptance" } }, run)).rejects.toThrow("board");
    await expect(h.performAction("record", { companyId, ...initial, actor: board.actor })).rejects.toThrow("board user");
    await expect(h.performAction("record", { companyId, ...initial }, { ...board, companyId: randomUUID() })).rejects.toThrow("unavailable");
    await expect(h.executeTool("delivery_record", { ...initial, version: 1, blocker }, run)).rejects.toThrow();
  });

  it("requests one wake only after changed evidence and leaves checkout to the host", async () => {
    const { h, read, save, signal } = await fixture();
    const wake = vi.spyOn(h.ctx.issues, "requestWakeup");
    await save({ blocker });
    expect(await read()).toMatchObject({ status: "blocked", blocker });
    expect(wake).not.toHaveBeenCalled();
    await expect(signal(1, " RECEIPT   PHOTO REQUIRED ")).rejects.toThrow("new evidence");
    const attempts = await Promise.allSettled([signal(1), signal(1)]);
    expect(attempts.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(wake).toHaveBeenCalledTimes(1);
    expect(wake).toHaveBeenCalledWith(issueId, companyId, expect.objectContaining({ idempotencyKey: expect.stringMatching(/^delivery:/) }));
    expect(await read()).toMatchObject({ wake: "queued", lastSignal: "Receipt 234", blocker: null, status: "blocked" });
    await expect(signal(3)).rejects.toThrow("waiting");
  });

  it("retains blockers when the host declines or rejects a wake", async () => {
    const { h, read, save, signal } = await fixture();
    await save({ blocker });
    vi.spyOn(h.ctx.issues, "requestWakeup").mockResolvedValueOnce({ queued: false, runId: null }).mockRejectedValueOnce(new Error("budget"));
    await signal(1);
    expect(await read()).toMatchObject({ wake: "declined", blocker });
    await expect(signal(3)).rejects.toThrow("new evidence");
    await expect(signal(3, "Updated receipt")).rejects.toThrow("budget");
    expect(await read()).toMatchObject({ version: 5, wake: "declined", blocker });
  });

  it("requires a deliberate recovery after a worker stops with an unfinished wake", async () => {
    const { read } = await fixture();
    const pending = { ...await read(), wake: "pending" as const, updatedAt: new Date().toISOString() };
    expect(() => edit(pending, { ...initial, blocker }, "board")).toThrow("pending");
    pending.updatedAt = new Date(Date.now() - 301_000).toISOString();
    expect(() => edit(pending, initial, "agent")).toThrow("pending");
    expect(edit(pending, { ...initial, blocker }, "board")).toMatchObject({ wake: null, blocker });
  });

  it("compares reported skill use within matching groups on scoped tasks and resets evidence by target", async () => {
    const { h, read, save } = await fixture();
    const experiment = { host: "Codex", taskKind: "patch", skill: "focused", used: true };
    await h.executeTool("delivery_record", { ...initial, target: "staging", evidence, experiment }, run);
    expect(weekly([await read()]).total).toBe(0);
    await save({ version: 1, inScope: true, correction: true, reopened: true });
    const row = await read();
    const sample = weekly([
      row, { ...row, issueId: randomUUID(), experiment: { ...experiment, used: false } },
      { ...row, issueId: randomUUID(), experiment: { ...experiment, host: "Claude Code" } },
      { ...row, issueId: randomUUID(), updatedAt: "2020-01-01T00:00:00Z" },
    ]);
    expect(sample).toMatchObject({ total: 3, corrected: 3, reopened: 3, unknown: 3, clean: 0 });
    expect(sample.comparisons).toHaveLength(2);
    expect(sample.comparisons[0]).toMatchObject({ withSkill: "0/1", withoutSkill: "0/1" });
    await save({ version: 2, target: "production" });
    expect(await read()).toMatchObject({ evidence: [], target: "production", inScope: true });
    expect((await read()).experiment).toBeUndefined();
    await expect(h.executeTool("delivery_record", { ...initial, version: 3, inScope: false }, run)).rejects.toThrow();
  });

  it("prevents Effenco execution changes and cross-profile evidence", async () => {
    const { save, read, h, signal } = await fixture({ effenco: projectId });
    const experiment = { host: "Codex", taskKind: "patch", skill: "focused", used: true };
    await expect(h.executeTool("delivery_record", { ...initial, experiment }, run)).rejects.toThrow("excluded");
    await expect(save({ blocker })).rejects.toThrow("parked");
    await expect(signal(0)).rejects.toThrow("authority");
    await expect(save({ evidence: { ...evidence, check: "Pushed" } })).rejects.toThrow("project");
    await save({ evidence: { ...evidence, check: "YouTrack scope" } });
    h.setConfig({ sellhand: projectId });
    expect(await read()).toMatchObject({ version: 0, evidence: [] });
  });

  it("keeps the daily brief and repeated failure advice within the selected project", async () => {
    const second = randomUUID();
    const { h, save } = await fixture({ sellhand: projectId, saleshornets: second });
    const otherId = randomUUID();
    h.seed({ issues: [{ ...task, id: otherId } as never] });
    for (const id of [issueId, otherId]) await save({ issueId: id, evidence: { ...evidence, result: "failed" } });
    const { projects } = await h.getData<Brief>("brief", { companyId });
    expect(projects[0].advice).toContain("Focused checks");
    const agentRead = await h.executeTool("delivery_read", { issueId }, run);
    expect(JSON.parse(agentRead.content!).advice).toBe(projects[0].advice);
    expect(agentRead.content).not.toContain(otherId);
    expect(projects[0].items).toHaveLength(2);
    expect(projects[1]).toMatchObject({ advice: null, items: [] });
  });
});
