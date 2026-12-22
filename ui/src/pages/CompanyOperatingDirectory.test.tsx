import { describe, expect, it } from "vitest";
import type {
  OperatingDirectoryGuide,
  OperatingDirectoryProcess,
} from "@paperclipai/shared";
import {
  isOperatingSummaryFresh,
  mappedProcessSteps,
} from "./CompanyOperatingDirectory";

const text = { en: "English", fr: "Français" };

describe("company operating directory projections", () => {
  it("shows approval and staffing summaries only inside the 45-minute freshness window", () => {
    const now = Date.parse("2026-12-22T16:45:00.000Z");
    expect(isOperatingSummaryFresh("2026-12-22T16:00:01.000Z", now)).toBe(true);
    expect(isOperatingSummaryFresh("2026-12-22T16:00:00.000Z", now)).toBe(
      false,
    );
    expect(isOperatingSummaryFresh("invalid", now)).toBe(false);
  });

  it("maps only generic operator steps to the proposed seat sequence", () => {
    const guide: OperatingDirectoryGuide = {
      id: "launch",
      category: "restaurants",
      title: text,
      summary: text,
      info: [],
      blockers: [],
      failure: [],
      steps: [{ who: "restaurant", text }, { who: "operator", text }, {
        who: "system",
        text,
      }, { who: "operator", text }],
    };
    const process: OperatingDirectoryProcess = {
      id: "launch",
      owner: "RS-01",
      departments: ["RS"],
      operators: ["RS-02", "FI-03"],
      policies: [],
      trigger: text,
      evidence: text,
    };
    expect(mappedProcessSteps(guide, process).map((step) => step.owner))
      .toEqual(["restaurant", "RS-02", "system", "FI-03"]);
  });
});
