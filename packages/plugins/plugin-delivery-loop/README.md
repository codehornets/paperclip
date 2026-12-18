# Delivery loop for Paperclip

This private plugin adds a Delivery panel to tasks and a Delivery brief to the dashboard. Each handoff follows one existing Paperclip issue, company, project and profile. The plugin stores the latest report in its own PostgreSQL namespace and logs activity against the issue. Keep the original workpad, PR, approvals and outcome evidence at their authoritative locations.

## Installation

With this repository's dependencies installed, build from the repository root. Install on a compatible Paperclip host that can read the local directory. Check the target instance before installation.

```sh
pnpm --filter @codehornets/plugin-delivery-loop build
paperclipai plugin install ./packages/plugins/plugin-delivery-loop
```

For an already built local copy, pass its directory to the install command. Enable the plugin in the intended company. In the plugin settings, enter each applicable Paperclip project UUID once. Leave other fields blank. Mapping is explicit. Switching companies changes both the settings and the brief. Keep Effenco in its own authorized company.

| Setting | What to record |
| --- | --- |
| effenco | YouTrack scope, focused checks and a review handoff with the module, patch or PR and review decision. Keep the existing authority and execution limit. |
| sellhand | Focused checks, tenant isolation, push, deployment, live checkout and merchant acceptance. Include the workpad and order reference where permitted. |
| saleshornets | Focused checks, push, deployment, signed-in CRM journey and sales outcome. Identify each affected surface and the actual reply, meeting, proposal or revenue observation. |
| outnow | Focused checks, push, deployment, distinct verified outings and the save-to-invitation journey. Include duplicates in the first ten views and check place, price, timing and audience. |

Start with one test issue. Leave an existing scheduler in charge until you explicitly migrate that issue. Avoid assigning a second scheduler to the same work. This plugin has no polling job and cannot suppress external Symphony runs or other Paperclip wake sources.

## Handoff

1. Open the task. Save the immutable revision, release target and next action. Enter a short non-sensitive reference for each reported check. Changing revision or target starts a fresh set of checks. A stale save requires a refresh.
2. A board user records YouTrack scope and merchant acceptance from the actual decision. The plugin grants no approvals, closes no issues and does no deployment. Ready means every configured check has a passing report and the task has no open block. A report alone cannot establish the truth of a live result.
3. Outside Effenco, a board user can record who owns an external blocker and exactly what must change. The plugin saves this first and then requests blocked status. If a host write fails, refresh and check the native status before retrying.
4. On a blocked, agent-assigned task, enter changed evidence. The plugin compares the text with the last signal and the condition, then claims one version before asking Paperclip to wake the assignee. The human must judge whether the evidence is materially new. Paperclip checks dependencies and budget. A queued request clears the plugin blocker and leaves the native task blocked for the agent to verify and check out. A refusal retains the blocker. After a worker interruption, inspect the run before recording the blocker again after five minutes. A repeated signal is rejected.

## Instructions for agents

On a Paperclip runtime with access to the plugin tools, use the following workflow for Codex, Claude Code or Gemini. Use the names exposed by that host.

> Read delivery_read with the assigned issueId. Resume from the linked workpad and next action. If a blocker remains unchanged, stop before repeating work. Verify changes under the project's rules. After checkout, use delivery_record once per check with the latest version, revision, target, next and evidence. Use exact check names from the read response. Refresh on a version conflict. Preserve unknown results and leave board decisions to the board.

For example, run a focused command from a clean project checkout with the helper on the same machine.

```sh
node /path/to/plugin-delivery-loop/bin/capture-check.mjs -- node --test tests/checkout.test.mjs
```

The helper waits for exit and emits a JSON fragment containing revision and evidence. It recognizes Node test summaries, basic TAP plans and Vitest totals. Exit codes 0, 1 and 2 mean passed, failed and unknown. An interrupted run, changed revision or dirty checkout produces unknown. The helper does not upload logs or contact Paperclip. Attach the fragment to the tool input with the remaining fields. For example, replace the illustrative identifiers and results below with observed values.

```json
{
  "issueId": "b0cc8ca2-2cec-4cc0-b442-40c7dfc5c744",
  "version": 0,
  "revision": "8ba2fc3",
  "target": "staging",
  "next": "Verify checkout in the authorized tenant and link the order.",
  "evidence": { "check": "Focused checks", "result": "passed", "reference": "Node test run 24, 3 passed" },
  "experiment": { "host": "Codex", "taskKind": "checkout fix", "skill": "focused verification", "used": true }
}
```

The optional experiment describes actual reported skill usage on the current artifact. Omit it when unknown. Effenco excludes experiments and failure advice. A standalone CLI without Paperclip tool access needs a board entry or a separate adapter. There is no historical chat import.

## Reading the brief

The widget uses up to the first 100 host-visible issues per mapped project and flags overflow. It shows tracked, non-cancelled tasks, last-day updates, blockers and next actions. A check failing on two different current handoffs produces a project-local reminder. No agent instructions change automatically.

A board user can include work already authorized to finish in weekly reporting. Mark repeated corrections and reopenings explicitly. Those flags stay with the issue. The rolling seven-day denominator counts included handoffs updated in that period. The numerator counts ready tasks without a recorded correction or reopening. Blocked and missing or unknown counts can overlap. Skill comparisons group by project, reported host, task kind and skill. Counts describe the latest snapshot per issue and do not establish causation.

## Focused verification

From the plugin directory with the workspace SDK built, run the following checks.

```sh
pnpm typecheck
pnpm exec vitest run tests/delivery.spec.ts tests/capture-check.spec.ts tests/ui.spec.ts
```
