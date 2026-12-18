import type { PaperclipPluginManifestV1 } from "@paperclipai/plugin-sdk";
import { profiles } from "./contracts.js";

const issueId = { type: "string", description: "The current checked-out Paperclip issue UUID." };

export const readTool = {
  name: "delivery_read",
  displayName: "Read handoff",
  description: "Read the current task's revision, evidence, remaining checks, blocker and next action. A report never authorizes work.",
  parametersSchema: { type: "object", properties: { issueId }, required: ["issueId"], additionalProperties: false },
};

export const recordTool = {
  name: "delivery_record",
  displayName: "Record delivery evidence",
  description: "Save the next action and optionally one check on your checked-out issue. Read first. A new revision resets evidence. Do not include secrets. Board-only checks cannot be reported by an agent.",
  parametersSchema: {
    type: "object",
    properties: {
      issueId,
      version: { type: "integer", minimum: 0 },
      revision: { type: "string", description: "Commit SHA or immutable artifact version." },
      target: { type: "string", description: "Release target or environment. Changing it resets evidence." },
      experiment: {
        type: "object",
        description: "Optional report for comparing similar tasks. Omit for Effenco. Set used only from actual skill invocation.",
        properties: {
          host: { type: "string" }, taskKind: { type: "string" }, skill: { type: "string" }, used: { type: "boolean" },
        },
        required: ["host", "taskKind", "skill", "used"], additionalProperties: false,
      },
      next: { type: "string", description: "What the next agent should do." },
      evidence: {
        type: "object",
        properties: {
          check: { type: "string", description: "Exact name from the handoff checklist." },
          result: { type: "string", enum: ["passed", "failed", "unknown"] },
          reference: { type: "string", description: "Evidence link, run number or concise observation." },
        },
        required: ["check", "result", "reference"],
        additionalProperties: false,
      },
    },
    required: ["issueId", "version", "revision", "next"],
    additionalProperties: false,
  },
};

const manifest: PaperclipPluginManifestV1 = {
  id: "codehornets.delivery-loop",
  apiVersion: 1,
  author: "Codehornets",
  version: "0.1.0",
  displayName: "Delivery loop",
  description: "Project checklists, revision-bound handoffs and external blockers for the current company.",
  categories: ["ui", "automation"],
  capabilities: [
    "issues.read", "issues.update", "issues.wakeup", "issues.checkout",
    "agent.tools.register", "activity.log.write", "database.namespace.migrate",
    "database.namespace.read", "database.namespace.write", "instance.settings.register",
    "ui.dashboardWidget.register", "ui.detailTab.register",
  ],
  entrypoints: { worker: "./dist/worker.js", ui: "./dist/ui" },
  database: { namespaceSlug: "delivery_loop", migrationsDir: "migrations", coreReadTables: ["issues"] },
  instanceConfigSchema: {
    type: "object",
    properties: Object.fromEntries(Object.entries(profiles).map(([key, profile]) => [
      key, { type: "string", title: profile.name + " project UUID", description: "Leave blank to disable in this company." },
    ])),
    additionalProperties: false,
  },
  tools: [readTool, recordTool],
  ui: {
    slots: [
      { type: "dashboardWidget", id: "delivery-brief", displayName: "Delivery brief", exportName: "DashboardWidget" },
      { type: "taskDetailView", id: "delivery-handoff", displayName: "Delivery", exportName: "IssuePanel", entityTypes: ["issue"] },
    ],
  },
};
export default manifest;
