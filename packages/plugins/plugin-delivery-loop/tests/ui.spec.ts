import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { describe as handoff } from "../src/delivery.js";
import { DashboardWidget, IssuePanel } from "../src/ui/index.js";

const hooks = vi.hoisted(() => ({ usePluginData: vi.fn() }));
vi.mock("@paperclipai/plugin-sdk/ui", () => ({
  usePluginData: hooks.usePluginData,
  usePluginAction: () => vi.fn(),
  useHostNavigation: () => ({ linkProps: (href: string) => ({ href }) }),
}));

const context = { companyId: "company", entityType: "issue", entityId: "issue", projectId: "project" };
const task = { ...context, id: "issue", title: "Check delivery", identifier: "S-1", status: "blocked", assigneeAgentId: "agent" };
const item = { ...handoff(task, "sellhand"), blocker: { owner: "Merchant", condition: "Provide receipt" },
  updatedAt: new Date().toISOString(), inScope: true };

describe("delivery surfaces", () => {
  it("renders the handoff link, owner and weekly scope with a bounded-list warning", () => {
    hooks.usePluginData.mockReturnValue({ data: { projects: [
      { profile: "sellhand", projectId: "project", items: [item], truncated: true },
    ] } });
    const html = renderToStaticMarkup(createElement(DashboardWidget, { context }));
    expect(html).toContain('href="/issues/issue"');
    expect(html).toContain("Provide receipt");
    expect(html).toContain("0/1 in scope");
    expect(html).toContain("1 blocked");
    expect(html).toContain("remaining tasks");
  });

  it("offers changed evidence on Sellhand and keeps Effenco free of execution controls", () => {
    hooks.usePluginData.mockReturnValue({ data: item });
    const render = () => renderToStaticMarkup(createElement(IssuePanel, { context }));
    expect(render()).toContain("Request resume check");
    hooks.usePluginData.mockReturnValue({ data: handoff(task, "effenco") });
    const html = render();
    expect(html).toContain("YouTrack scope");
    expect(html).not.toContain("Request resume check");
    expect(html).not.toContain("Block this task");
  });
});
