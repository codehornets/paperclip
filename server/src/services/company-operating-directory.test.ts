import { mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  companyOperatingDirectorySchema,
  loadCompanyOperatingDirectory,
} from "./company-operating-directory.js";

const companyId = "11111111-1111-4111-8111-111111111111";
const text = { en: "English", fr: "Français" };
const fixture = {
  plan: [{
    id: "EX-01",
    manager: "BOARD",
    department: "Executive",
    team: "Leadership",
    title: "CEO",
    responsibility: "Lead",
    fr: {
      department: "Direction",
      team: "Direction",
      title: "PDG",
      responsibility: "Diriger",
    },
  }],
  catalog: {
    departments: [{
      id: "EX",
      agent: "Chief of Staff",
      mandate: text,
      metrics: [text],
    }],
    roles: { CEO: { duty: text, evidence: text } },
    decisions: [{ id: "pricing", title: text, owner: "EX-01", handoff: text }],
    policies: [{
      id: "human-approval",
      title: text,
      owner: "EX-01",
      departments: ["EX"],
      rule: text,
      escalation: text,
    }],
    processes: [{
      id: "pricing",
      owner: "EX-01",
      departments: ["EX"],
      operators: ["EX-01"],
      policies: ["human-approval"],
      trigger: text,
      evidence: text,
    }],
    routines: [{
      title: "Morning review",
      owner: "EX-01",
      processes: ["pricing"],
      trigger: text,
      evidence: text,
    }],
  },
  guides: [{
    id: "pricing",
    category: "growth",
    title: text,
    summary: text,
    info: [text],
    steps: [{ who: "operator", text }],
    blockers: [text],
    failure: [text],
  }],
  adminUrl: "https://example.test/organization",
  summary: {
    capturedAt: "2026-12-22T16:00:00.000Z",
    staffed: ["EX-01"],
    approved: ["human-approval"],
    runs: {
      active: 1,
      blocked: 2,
      overdue: 3,
      pending: 4,
      verified: 5,
      founder: 6,
    },
    activation: { live: 7, first: 8, waiting: 9, truncated: false },
  },
};

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((dir) =>
      import("node:fs/promises").then((fs) =>
        fs.rm(dir, { recursive: true, force: true })
      )
    ),
  );
});

describe("company operating directory file", () => {
  it("accepts the private directory contract", () => {
    expect(companyOperatingDirectorySchema.parse(fixture)).toMatchObject({
      adminUrl: fixture.adminUrl,
      summary: fixture.summary,
    });
  });

  it("rejects broken reporting and ownership references", () => {
    const invalid = structuredClone(fixture);
    invalid.plan[0]!.manager = "FI-99";
    expect(companyOperatingDirectorySchema.safeParse(invalid).success).toBe(
      false,
    );
  });

  it("allows only HTTPS company-admin links", () => {
    const invalid = { ...fixture, adminUrl: "javascript:alert(1)" };
    expect(companyOperatingDirectorySchema.safeParse(invalid).success).toBe(
      false,
    );
  });

  it("loads only the exact company file and rejects symlinks and malformed data", async () => {
    const root = await mkdtemp(
      path.join(tmpdir(), "paperclip-company-directory-"),
    );
    dirs.push(root);
    await writeFile(
      path.join(root, `${companyId}.json`),
      JSON.stringify(fixture),
    );
    await expect(loadCompanyOperatingDirectory(companyId, root)).resolves
      .toEqual({ status: "ready", directory: fixture });
    await expect(
      loadCompanyOperatingDirectory(
        "22222222-2222-4222-8222-222222222222",
        root,
      ),
    ).resolves.toEqual({ status: "missing" });
    await writeFile(path.join(root, "invalid.json"), "{}");
    await expect(loadCompanyOperatingDirectory("invalid", root)).resolves
      .toEqual({ status: "missing" });
    const target = path.join(root, "source.json");
    const linkedCompany = "33333333-3333-4333-8333-333333333333";
    await writeFile(target, JSON.stringify(fixture));
    await symlink(target, path.join(root, `${linkedCompany}.json`));
    await expect(loadCompanyOperatingDirectory(linkedCompany, root)).resolves
      .toEqual({ status: "invalid" });
  });
});
