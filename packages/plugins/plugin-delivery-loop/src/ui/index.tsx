import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  useHostNavigation,
  usePluginAction,
  usePluginData,
  type PluginDetailTabProps,
  type PluginWidgetProps,
} from "@paperclipai/plugin-sdk/ui";
import { weekly } from "../weekly.js";
import { profiles, type Brief, type Delivery, type Evidence, type RecordInput } from "../contracts.js";

const panelClass = "grid gap-4 text-sm text-foreground";
const sectionClass = "grid gap-3 rounded-lg border border-border bg-background p-4";
const labelClass = "grid gap-1 text-xs font-medium text-muted-foreground";
const inputClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring";
const buttonClass = "inline-flex h-9 items-center justify-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButtonClass = "inline-flex h-9 items-center justify-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground disabled:cursor-not-allowed disabled:opacity-50";

function errorMessage(value: unknown) {
  return value instanceof Error ? value.message : "The action failed. Refresh the task and try again.";
}

function statusTone(result: Evidence["result"]) {
  if (result === "passed") return "text-success";
  if (result === "failed") return "text-destructive";
  return "text-warning";
}

function countAttention(items: Delivery[]) {
  return items.filter((item) => !item.ready).length;
}

function correctionFreeRatio(items: Delivery[]) {
  if (items.length === 0) return "No tracked tasks";
  const ready = items.filter((item) => item.ready && !item.corrected).length;
  return `${ready}/${items.length} ready without a correction`;
}

function taskPath(issueId: string) {
  return `/issues/${encodeURIComponent(issueId)}`;
}

function Feedback({ tone, children }: { tone: "success" | "error" | "info"; children: ReactNode }) {
  const toneClass = tone === "success" ? "text-success" : tone === "error" ? "text-destructive" : "text-info";
  return <div role={tone === "error" ? "alert" : "status"} className={`text-xs ${toneClass}`}>{children}</div>;
}

export function DashboardWidget({ context }: PluginWidgetProps) {
  const navigation = useHostNavigation();
  const { data, loading, error, refresh } = usePluginData<Brief>("brief", { companyId: context.companyId });

  if (!context.companyId) return <Feedback tone="info">Select a company to view delivery state.</Feedback>;
  if (loading) return <div className="text-sm text-muted-foreground">Loading delivery state…</div>;
  if (error) return <Feedback tone="error">Delivery state could not be loaded: {error.message}</Feedback>;
  if (!data || data.projects.length === 0) {
    return <div className="text-sm text-muted-foreground">No project delivery profiles have been configured.</div>;
  }

  return (
    <div className={panelClass}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-section font-semibold tracking-title">Delivery loop</h2>
          <p className="text-xs text-muted-foreground">Tracked tasks in this company · last 24 hours and open handoffs</p>
        </div>
        <button type="button" className={secondaryButtonClass} onClick={() => refresh()}>Refresh</button>
        <span className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">
          {data.projects.reduce((total, project) => total + countAttention(project.items), 0)} need attention
        </span>
      </div>

      <div className="grid gap-3">
        {data.projects.map((project) => {
          const profile = profiles[project.profile];
          const week = weekly(project.items);
          const attention = countAttention(project.items);
          const blockers = project.items.filter((item) => item.blocker);
          const handoffs = project.items.filter(item => item.next.trim() && !item.blocker && !item.ready).slice(0, 3);
          const recent = project.items.filter(item => item.updatedAt && Date.parse(item.updatedAt) >= Date.now() - 86_400_000);
          const completed = recent.filter(item => item.ready);
          return (
            <section key={project.projectId} className={sectionClass}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{profile.name}</h3>
                  <div className="text-xs text-muted-foreground">{correctionFreeRatio(project.items)}</div>
                </div>
                <div className={attention > 0 ? "text-xs font-medium text-destructive" : "text-xs font-medium text-success"}>
                  {attention > 0 ? `${attention} need attention` : "Clear"}
                </div>
              </div>

              <div className="text-xs text-muted-foreground">
                {recent.length} updated in 24 hours · {completed.length} with all checks reported
              </div>
              {completed.slice(0, 3).map(item => (
                <a key={item.issueId} {...navigation.linkProps(taskPath(item.issueId))} className="text-xs text-foreground hover:underline">
                  {item.identifier} · {item.title}
                </a>
              ))}
              {blockers.length > 0 && (
                <div className="grid gap-1">
                  <div className="text-xs font-medium text-muted-foreground">Blocked</div>
                  {blockers.slice(0, 3).map((item) => (
                    <a key={item.issueId} {...navigation.linkProps(taskPath(item.issueId))} className="text-xs text-info hover:underline">
                      {item.identifier} · {item.blocker?.owner}: {item.blocker?.condition}
                    </a>
                  ))}
                </div>
              )}

              {handoffs.length > 0 && (
                <div className="grid gap-1">
                  <div className="text-xs font-medium text-muted-foreground">Next handoff</div>
                  {handoffs.map((item) => (
                    <a key={item.issueId} {...navigation.linkProps(taskPath(item.issueId))} className="min-w-0 text-xs text-foreground hover:underline">
                      <span className="font-medium">{item.identifier}</span> · {item.next}
                    </a>
                  ))}
                </div>
              )}

              <details className="grid gap-1 text-xs text-muted-foreground">
                <summary className="cursor-pointer">Last 7 days · {week.clean}/{week.total} in scope ready without correction or reopening</summary>
                <p className="mt-2">Updated handoffs · {week.blocked} blocked · {week.unknown} missing or unknown · {week.corrected} corrected · {week.reopened} reopened</p>
                {week.comparisons.map(row => <p key={row.label} className="mt-2">
                  {row.label} · {row.withSkill} with skill · {row.withoutSkill} without · reported observations
                </p>)}
              </details>
              {project.advice && <div className="rounded-md bg-info-surface px-3 py-2 text-xs text-info">{project.advice}</div>}
              {project.truncated && <div className="text-xs text-warning">Showing a bounded set. Open the project to review the remaining tasks.</div>}
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function IssuePanel({ context }: PluginDetailTabProps) {
  return <TaskForm key={context.companyId + "/" + context.entityId} context={context} />;
}

function TaskForm({ context }: Pick<PluginDetailTabProps, "context">) {
  const { data, loading, error, refresh } = usePluginData<Delivery | null>("delivery", {
    companyId: context.companyId,
    issueId: context.entityId,
  });
  const record = usePluginAction("record");
  const signal = usePluginAction("signal");
  const [revision, setRevision] = useState("");
  const [target, setTarget] = useState("");
  const [inScope, setInScope] = useState(false);
  const [reopened, setReopened] = useState(false);
  const [next, setNext] = useState("");
  const [check, setCheck] = useState("");
  const [result, setResult] = useState<Evidence["result"]>("unknown");
  const [reference, setReference] = useState("");
  const [correction, setCorrection] = useState(false);
  const [blockTask, setBlockTask] = useState(false);
  const [blockerOwner, setBlockerOwner] = useState("");
  const [blockerCondition, setBlockerCondition] = useState("");
  const [changedSignal, setChangedSignal] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);

  useEffect(() => {
    if (!data) return;
    setRevision(data.revision);
    setTarget(data.target ?? "");
    setInScope(data.inScope);
    setReopened(data.reopened);
    setResult("unknown");
    setCorrection(false);
    setNext(data.next);
    setBlockTask(false);
    setCheck("");
    setReference("");
    setChangedSignal("");
    setBlockerOwner(data.blocker?.owner ?? "");
    setBlockerCondition(data.blocker?.condition ?? "");
  }, [data?.issueId, data?.version]);

  const revisionChanged = Boolean(data && (revision.trim() !== data.revision || target.trim() !== (data.target ?? "")));
  const checks = useMemo(() => data ? profiles[data.profile].checks : [], [data?.profile]);
  const isEffenco = data?.profile === "effenco";
  const canRecord = Boolean(data && revision.trim() && (!data.target || target.trim()) && next.trim() && (!blockTask || (blockerOwner.trim() && blockerCondition.trim())));

  if (!context.companyId) return <Feedback tone="info">Select a company to view delivery evidence.</Feedback>;
  if (loading) return <div className="text-sm text-muted-foreground">Loading delivery evidence…</div>;
  if (error) return <Feedback tone="error">Delivery evidence could not be loaded: {error.message}</Feedback>;
  if (!data) return <div className="text-sm text-muted-foreground">This task is outside the four configured delivery profiles.</div>;

  async function saveRecord() {
    if (!data || !canRecord) return;
    setSaving(true);
    setFeedback(null);
    const input: RecordInput = {
      version: data.version,
      revision: revision.trim(),
      next: next.trim(),
      correction, inScope, reopened, target: target.trim() || undefined,
    };
    if (check && reference.trim()) input.evidence = { check, result, reference: reference.trim() };
    if (!isEffenco && blockTask) input.blocker = { owner: blockerOwner.trim(), condition: blockerCondition.trim() };
    try {
      await record({ companyId: context.companyId, issueId: context.entityId, ...input });
      setFeedback({ tone: "success", text: "Delivery evidence recorded. It remains a report until the relevant acceptance step is completed." });
      setReference("");
      setCorrection(false);
      setBlockTask(false);
      refresh();
    } catch (value) {
      refresh();
      setFeedback({ tone: "error", text: errorMessage(value) });
    } finally {
      setSaving(false);
    }
  }

  async function sendSignal() {
    if (!data || isEffenco || !changedSignal.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const response = await signal({ companyId: context.companyId, issueId: context.entityId, version: data.version, signal: changedSignal.trim() });
      setFeedback((response as { queued: boolean }).queued
        ? { tone: "success", text: "Paperclip queued a resume check. The agent still needs to confirm the blocker is resolved." }
        : { tone: "info", text: "Paperclip did not queue a run. The blocker remains open." });
      setChangedSignal("");
      refresh();
    } catch (value) {
      refresh();
      setFeedback({ tone: "error", text: errorMessage(value) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={panelClass}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-section font-semibold tracking-title">Delivery evidence</h2>
          <div className="text-xs text-muted-foreground">{profiles[data.profile].name} · {data.identifier}</div>
        </div>
        <span className={data.ready ? "text-xs font-medium text-success" : data.blocker ? "text-xs font-medium text-destructive" : "text-xs font-medium text-warning"}>
          {data.ready ? "Ready" : data.blocker || data.status === "blocked" ? "Blocked" : "Evidence incomplete"}
        </span>
      </div>

      <section className={sectionClass}>
        <div className="grid gap-2">
          <div className="text-xs font-medium text-muted-foreground">Evidence</div>
          {data.evidence.length === 0 ? (
            <div className="text-xs text-muted-foreground">No evidence has been recorded.</div>
          ) : data.evidence.map((entry, index) => (
            <div key={`${entry.check}-${index}`} className="grid gap-1 border-b border-border pb-2 last:border-b-0 last:pb-0">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-medium">{entry.check}</span>
                <span className={`text-xs font-medium ${statusTone(entry.result)}`}>{entry.result}</span>
              </div>
              <div className="text-xs text-muted-foreground">{entry.reference}</div>
              <div className="text-xs text-muted-foreground">{entry.source === "board" ? "Board report" : "Agent report"}</div>
            </div>
          ))}
        </div>
        {data.missing.length > 0 && <div className="text-xs text-warning">Still needed · {data.missing.join(", ")}</div>}
        {data.blocker && <div className="rounded-md bg-danger-surface px-3 py-2 text-xs text-destructive"><strong>{data.blocker.owner}</strong> · {data.blocker.condition}</div>}
        <div className="grid gap-1 text-xs">
          <span className="font-medium text-muted-foreground">Next handoff</span>
          <span>{data.next || "No handoff recorded."}</span>
        </div>
        {data.lastSignal && <div className="text-xs">Last change · {data.lastSignal}</div>}
        {data.wake && <div className={`text-xs ${data.wake === "queued" ? "text-success" : data.wake === "declined" ? "text-warning" : "text-info"}`}>Resume request · {data.wake}</div>}
      </section>

      {feedback && <Feedback tone={feedback.tone}>{feedback.text}</Feedback>}

      <section className={sectionClass}>
        <h3 className="font-semibold">Record current state</h3>
        <p className="text-xs text-muted-foreground">Reports from people and agents are evidence. They never approve a governed action.</p>
        <label className={labelClass}>Revision
          <input className={inputClass} value={revision} onChange={(event) => setRevision(event.target.value)} placeholder="Commit SHA or release revision" />
        </label>
        <label className={labelClass}>Release target or environment
          <input className={inputClass} value={target} onChange={(event) => setTarget(event.target.value)} placeholder="Staging, production or review workspace" />
        </label>
        {revisionChanged && <div className="text-xs text-warning">Changing the revision or target clears previous checks.</div>}
        <label className={labelClass}>Next handoff
          <textarea className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring" value={next} onChange={(event) => setNext(event.target.value)} placeholder="Next action, owner or stop condition" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>Evidence check
            <select className={inputClass} value={check} onChange={(event) => setCheck(event.target.value)}>
              <option value="">No new evidence</option>
              {checks.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className={labelClass}>Result
            <select className={inputClass} value={result} onChange={(event) => setResult(event.target.value as Evidence["result"])} disabled={!check}>
              <option value="passed">Passed</option>
              <option value="failed">Failed</option>
              <option value="unknown">Unknown</option>
            </select>
          </label>
        </div>
        {check && <label className={labelClass}>Evidence reference
          <input className={inputClass} value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Observed result, URL or artifact reference" />
        </label>}
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={inScope} onChange={(event) => setInScope(event.target.checked)} />
          Include this task in weekly reporting for work already authorized to finish.
        </label>
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={reopened} disabled={data.reopened} onChange={(event) => setReopened(event.target.checked)} />
          This task was reopened.
        </label>
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={data.corrected || correction} disabled={data.corrected} onChange={(event) => setCorrection(event.target.checked)} />
          This records a correction that had to be repeated after the agent handoff.
        </label>

        {!isEffenco && ["todo", "in_progress", "blocked"].includes(data.status) && (
          <div className="grid gap-2 rounded-md border border-border p-3">
            <label className="flex items-start gap-2 text-xs font-medium">
              <input type="checkbox" checked={blockTask} onChange={(event) => setBlockTask(event.target.checked)} />
              Block this task on an external condition
            </label>
            {blockTask && <>
              <label className={labelClass}>Blocker owner
                <input className={inputClass} value={blockerOwner} onChange={(event) => setBlockerOwner(event.target.value)} placeholder="Person or system" />
              </label>
              <label className={labelClass}>Wake condition
                <input className={inputClass} value={blockerCondition} onChange={(event) => setBlockerCondition(event.target.value)} placeholder="What must change before work resumes" />
              </label>
            </>}
            {!blockTask && data.blocker && <div className="text-xs text-muted-foreground">The existing blocker is preserved unless you explicitly replace it.</div>}
          </div>
        )}

        {isEffenco && <div className="text-xs text-info">Effenco stays evidence-only here. YouTrack-bound authority and its project rules control execution.</div>}
        <div className="flex justify-end">
          <button type="button" className={buttonClass} disabled={saving || !canRecord || Boolean(check && !reference.trim())} onClick={saveRecord}>
            {saving ? "Saving…" : "Record evidence"}
          </button>
        </div>
      </section>

      {!isEffenco && data.status === "blocked" && data.blocker && (
        <section className={sectionClass}>
          <h3 className="font-semibold">Changed blocker evidence</h3>
          <p className="text-xs text-muted-foreground">A signal requests a safe resume check. It grants no authority and cannot complete the task.</p>
          <label className={labelClass}>What changed
            <textarea className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring" value={changedSignal} onChange={(event) => setChangedSignal(event.target.value)} placeholder="New approval, access, artifact or other changed evidence" />
          </label>
          <div className="flex justify-end">
            <button type="button" className={secondaryButtonClass} disabled={saving || !changedSignal.trim() || data.wake === "pending"} onClick={sendSignal}>
              {data.wake === "pending" ? "Resume check pending" : "Request resume check"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
