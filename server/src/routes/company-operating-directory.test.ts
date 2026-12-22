import express, { type Request } from "express";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { errorHandler } from "../middleware/index.js";
import { companyOperatingDirectoryRoutes } from "./company-operating-directory.js";

const companyId = "11111111-1111-4111-8111-111111111111";
const text = { en: "English", fr: "Français" };
const directory = {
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
    decisions: [],
    policies: [],
    processes: [],
    routines: [],
  },
  guides: [],
};
const roots: string[] = [];

function app(actor: Request["actor"]) {
  const server = express();
  server.use((req, _res, next) => {
    req.actor = actor;
    next();
  });
  server.use("/api", companyOperatingDirectoryRoutes());
  server.use(errorHandler);
  return server;
}

afterEach(async () => {
  delete process.env.PAPERCLIP_COMPANY_DIRECTORY_DIR;
  await Promise.all(
    roots.splice(0).map((dir) =>
      import("node:fs/promises").then((fs) =>
        fs.rm(dir, { recursive: true, force: true })
      )
    ),
  );
});

describe("company operating directory route", () => {
  it("serves a configured directory only to a board member of that company", async () => {
    const root = await mkdtemp(
      path.join(tmpdir(), "paperclip-company-directory-route-"),
    );
    roots.push(root);
    process.env.PAPERCLIP_COMPANY_DIRECTORY_DIR = root;
    await writeFile(
      path.join(root, `${companyId}.json`),
      JSON.stringify(directory),
    );
    const actor: Request["actor"] = {
      type: "board",
      source: "session",
      userId: "member",
      companyIds: [companyId],
    };
    const response = await request(app(actor)).get(
      `/api/companies/${companyId}/operating-directory`,
    ).expect(200);
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(response.body).toEqual(directory);
  });

  it("denies agents and board members from another company without reading data", async () => {
    process.env.PAPERCLIP_COMPANY_DIRECTORY_DIR =
      "/private/path/that-must-not-leak";
    const agent: Request["actor"] = {
      type: "agent",
      source: "agent_key",
      companyId,
    };
    const foreign: Request["actor"] = {
      type: "board",
      source: "session",
      userId: "member",
      companyIds: [],
    };
    const agentResponse = await request(app(agent)).get(
      `/api/companies/${companyId}/operating-directory`,
    ).expect(403);
    const foreignResponse = await request(app(foreign)).get(
      `/api/companies/${companyId}/operating-directory`,
    ).expect(403);
    expect(JSON.stringify([agentResponse.body, foreignResponse.body])).not
      .toContain("private/path");
  });

  it("fails closed when the feature or company file is unavailable", async () => {
    const actor: Request["actor"] = {
      type: "board",
      source: "session",
      userId: "member",
      companyIds: [companyId],
    };
    await request(app(actor)).get(
      `/api/companies/${companyId}/operating-directory`,
    ).expect(404, { error: "Company operating directory is not available" });
  });
});
