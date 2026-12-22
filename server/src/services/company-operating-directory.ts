import { constants, promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type {
  CompanyOperatingDirectory,
  OperatingDirectorySeat,
} from "@paperclipai/shared";

const text = z.object({
  en: z.string().trim().min(1).max(2_000),
  fr: z.string().trim().min(1).max(2_000),
}).strict();
const seat = z.object({
  id: z.string().regex(/^[A-Z]{2}-\d{2}$/),
  manager: z.string().regex(/^(BOARD|[A-Z]{2}-\d{2})$/),
  department: z.string().trim().min(1).max(120),
  team: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(160),
  responsibility: z.string().trim().min(1).max(2_000),
  fr: z.object({
    department: z.string().trim().min(1).max(120),
    team: z.string().trim().min(1).max(120),
    title: z.string().trim().min(1).max(160),
    responsibility: z.string().trim().min(1).max(2_000),
  }).strict(),
}).strict();
const seatId = z.string().regex(/^[A-Z]{2}-\d{2}$/);
const catalog = z.object({
  departments: z.array(
    z.object({
      id: z.string().regex(/^[A-Z]{2}$/),
      agent: z.string().trim().min(1).max(120),
      mandate: text,
      metrics: z.array(text).min(1).max(20),
    }).strict(),
  ).min(1).max(40),
  roles: z.record(
    z.string().trim().min(1).max(160),
    z.object({ duty: text, evidence: text }).strict(),
  ),
  decisions: z.array(
    z.object({
      id: z.string().trim().min(1).max(100),
      title: text,
      owner: seatId,
      handoff: text,
    }).strict(),
  ).max(200),
  policies: z.array(
    z.object({
      id: z.string().trim().min(1).max(100),
      title: text,
      owner: seatId,
      departments: z.array(z.string().regex(/^[A-Z]{2}$/)).min(1).max(40),
      rule: text,
      escalation: text,
    }).strict(),
  ).max(300),
  processes: z.array(
    z.object({
      id: z.string().trim().min(1).max(100),
      owner: seatId,
      departments: z.array(z.string().regex(/^[A-Z]{2}$/)).min(1).max(40),
      operators: z.array(seatId).max(100),
      policies: z.array(z.string().trim().min(1).max(100)).max(100),
      trigger: text,
      evidence: text,
    }).strict(),
  ).max(500),
  routines: z.array(
    z.object({
      title: z.string().trim().min(1).max(200),
      owner: seatId,
      processes: z.array(z.string().trim().min(1).max(100)).max(100),
      trigger: text,
      evidence: text,
    }).strict(),
  ).max(500),
}).strict();
const guide = z.object({
  id: z.string().trim().min(1).max(100),
  category: z.string().trim().min(1).max(100),
  title: text,
  summary: text,
  info: z.array(text).max(100),
  steps: z.array(
    z.object({
      who: z.string().trim().min(1).max(50),
      text,
      link: z.string().max(500).optional(),
    }).strict(),
  ).max(200),
  blockers: z.array(text).max(100),
  failure: z.array(text).max(100),
}).strict();
export const companyOperatingDirectorySchema = z.object({
  plan: z.array(seat).min(1).max(500),
  catalog,
  guides: z.array(guide).max(500),
  adminUrl: z.string().url().max(500).refine(
    (value) => new URL(value).protocol === "https:",
    "Company admin URL must use HTTPS",
  ).optional(),
  summary: z.object({
    capturedAt: z.string().datetime(),
    staffed: z.array(seatId).max(500),
    approved: z.array(z.string().trim().min(1).max(100)).max(300),
    runs: z.object({
      active: z.number().int().nonnegative(),
      blocked: z.number().int().nonnegative(),
      overdue: z.number().int().nonnegative(),
      pending: z.number().int().nonnegative(),
      verified: z.number().int().nonnegative(),
      founder: z.number().int().nonnegative(),
    }).strict(),
    activation: z.object({
      live: z.number().int().nonnegative(),
      first: z.number().int().nonnegative(),
      waiting: z.number().int().nonnegative(),
      truncated: z.boolean(),
    }).strict().nullable(),
  }).strict().optional(),
}).strict().superRefine((directory, context) => {
  const seats = new Map(directory.plan.map((item) => [item.id, item]));
  const departmentIds = new Set(
    directory.catalog.departments.map((item) => item.id),
  );
  const policyIds = new Set(directory.catalog.policies.map((item) => item.id));
  const processIds = new Set(
    directory.catalog.processes.map((item) => item.id),
  );
  const guideIds = new Set(directory.guides.map((item) => item.id));
  const duplicate = <T>(items: T[]) => new Set(items).size !== items.length;
  const issue = (message: string, path: PropertyKey[]) =>
    context.addIssue({ code: "custom", message, path });

  if (seats.size !== directory.plan.length) {
    issue("Seat IDs must be unique", ["plan"]);
  }
  if (departmentIds.size !== directory.catalog.departments.length) {
    issue("Department IDs must be unique", ["catalog", "departments"]);
  }
  if (policyIds.size !== directory.catalog.policies.length) {
    issue("Policy IDs must be unique", ["catalog", "policies"]);
  }
  if (processIds.size !== directory.catalog.processes.length) {
    issue("Process IDs must be unique", ["catalog", "processes"]);
  }
  if (guideIds.size !== directory.guides.length) {
    issue("Guide IDs must be unique", ["guides"]);
  }
  directory.plan.forEach((item, index) => {
    if (item.manager !== "BOARD" && !seats.has(item.manager)) {
      issue("Seat manager must exist", ["plan", index, "manager"]);
    }
    if (!departmentIds.has(item.id.slice(0, 2))) {
      issue("Seat department must exist", ["plan", index, "id"]);
    }
    if (!directory.catalog.roles[item.title]) {
      issue("Seat role must have a role definition", ["plan", index, "title"]);
    }
    const seen = new Set<string>();
    for (
      let current: OperatingDirectorySeat | undefined = item;
      current && current.manager !== "BOARD";
      current = seats.get(current.manager)
    ) {
      if (seen.has(current.id)) {
        issue("Reporting lines must not contain cycles", [
          "plan",
          index,
          "manager",
        ]);
        break;
      }
      seen.add(current.id);
    }
  });
  directory.catalog.decisions.forEach((item, index) => {
    if (!seats.has(item.owner)) {
      issue("Decision owner must exist", [
        "catalog",
        "decisions",
        index,
        "owner",
      ]);
    }
  });
  directory.catalog.policies.forEach((item, index) => {
    if (!seats.has(item.owner)) {
      issue("Policy owner must exist", ["catalog", "policies", index, "owner"]);
    }
    if (item.departments.some((id) => !departmentIds.has(id))) {
      issue("Policy departments must exist", [
        "catalog",
        "policies",
        index,
        "departments",
      ]);
    }
  });
  directory.catalog.processes.forEach((item, index) => {
    if (!seats.has(item.owner) || item.operators.some((id) => !seats.has(id))) {
      issue("Process seats must exist", ["catalog", "processes", index]);
    }
    if (!guideIds.has(item.id)) {
      issue("Process guide must exist", ["catalog", "processes", index, "id"]);
    }
    if (item.policies.some((id) => !policyIds.has(id))) {
      issue("Process policies must exist", [
        "catalog",
        "processes",
        index,
        "policies",
      ]);
    }
  });
  directory.catalog.routines.forEach((item, index) => {
    if (!seats.has(item.owner)) {
      issue("Routine owner must exist", [
        "catalog",
        "routines",
        index,
        "owner",
      ]);
    }
    if (item.processes.some((id) => !processIds.has(id))) {
      issue("Routine processes must exist", [
        "catalog",
        "routines",
        index,
        "processes",
      ]);
    }
  });
  if (directory.summary?.staffed.some((id) => !seats.has(id))) {
    issue("Staffed seats must exist", ["summary", "staffed"]);
  }
  if (directory.summary?.approved.some((id) => !policyIds.has(id))) {
    issue("Approved policies must exist", ["summary", "approved"]);
  }
  if (
    duplicate(directory.summary?.staffed ?? []) ||
    duplicate(directory.summary?.approved ?? [])
  ) issue("Summary references must be unique", ["summary"]);
});

export type CompanyOperatingDirectoryLoadResult =
  | { status: "disabled" | "missing" | "invalid" }
  | { status: "ready"; directory: CompanyOperatingDirectory };

export async function loadCompanyOperatingDirectory(
  companyId: string,
  configuredRoot = process.env.PAPERCLIP_COMPANY_DIRECTORY_DIR,
): Promise<CompanyOperatingDirectoryLoadResult> {
  if (!configuredRoot?.trim()) return { status: "disabled" };
  if (!z.string().uuid().safeParse(companyId).success) {
    return { status: "missing" };
  }
  const root = path.resolve(configuredRoot);
  const target = path.resolve(root, `${companyId}.json`);
  if (path.dirname(target) !== root) return { status: "missing" };
  try {
    const handle = await fs.open(
      target,
      constants.O_RDONLY | constants.O_NOFOLLOW,
    );
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > 4 * 1024 * 1024) {
        return { status: "invalid" };
      }
      const parsed = companyOperatingDirectorySchema.safeParse(
        JSON.parse(await handle.readFile("utf8")),
      );
      return parsed.success
        ? { status: "ready", directory: parsed.data }
        : { status: "invalid" };
    } finally {
      await handle.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { status: "missing" };
    }
    return { status: "invalid" };
  }
}
