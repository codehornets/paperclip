import { useMemo, useState } from "react";
import type { Agent, CompanyOperatingDirectory, OperatingDirectorySeat } from "@paperclipai/shared";
import { ChevronDown, ChevronRight, Network, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Link } from "@/lib/router";
import { agentUrl } from "@/lib/utils";
import { isOperatingSummaryFresh } from "@/lib/operating-directory-query";

type Seat = OperatingDirectorySeat;
type Directory = CompanyOperatingDirectory;
const departmentOf = (s: Seat) => s.id.split("-")[0];
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export function indexHierarchy(plan: Seat[]) {
  const seats = new Map(plan.map((s) => [s.id, s]));
  const reports = new Map<string, Seat[]>();
  const groups = new Map<string, Seat[]>();
  for (const s of plan) {
    for (const [map, key] of [
      [reports, s.manager],
      [groups, departmentOf(s)],
    ] as const) {
      const list = map.get(key) ?? [];
      list.push(s);
      map.set(key, list);
    }
  }
  return { seats, reports, groups };
}

export function CompanyHierarchy({
  directory,
  agents,
  active,
}: {
  directory: Directory;
  agents: Agent[];
  active: boolean;
}) {
  const { catalog, plan, summary, guides } = directory;
  const [fr, setFr] = useState(false);
  const [term, setTerm] = useState("");
  const [expanded, setExpanded] = useState<string[]>([]);
  const [selectedId, select] = useState<string | null>(null);
  const { seats, reports, groups } = useMemo(() => indexHierarchy(plan), [plan]);
  const t = (en: string, french: string) => (fr ? french : en);
  const lang = fr ? "fr" : "en";
  const label = (s: Seat) => (fr ? s.fr : s);
  const fresh = !!summary && isOperatingSummaryFresh(summary.capturedAt);
  const staffed = new Set(fresh ? summary.staffed : []);
  const approved = new Set(fresh ? summary.approved : []);
  const roots = reports.get("BOARD") ?? [];
  const visible = (s: Seat) => !active || staffed.has(s.id);
  const query = fold(term.trim());
  const matches = (s: Seat) =>
    visible(s) &&
    fold([s.id, s.title, s.department, s.team, s.fr.title, s.fr.team, s.fr.department].join(" ")).includes(
      query,
    );
  const results = query ? plan.filter(matches) : [];
  const live = new Map(agents.filter((a) => a.status !== "terminated").map((a) => [a.name, a]));
  const units = catalog.departments.filter((d) => groups.has(d.id));
  const groupHeads = (id: string) =>
    (groups.get(id) ?? []).filter((s) => !seats.has(s.manager) || departmentOf(seats.get(s.manager)!) !== id);
  const selected = selectedId ? seats.get(selectedId) : undefined;
  const selectedUnit = units.find((d) => selected && departmentOf(selected) === d.id);
  const role = selected && catalog.roles[selected.title];
  const manager = selected && seats.get(selected.manager);
  const status = (s: Seat) =>
    !fresh
      ? t("Coverage unknown", "Affectation inconnue")
      : staffed.has(s.id)
        ? t("Staffed", "Pourvu")
        : t("Planned · unassigned", "Prévu · non affecté");
  const workflows = catalog.processes.filter(
    (p) => p.owner === selectedId || (selectedId && p.operators.includes(selectedId)),
  );
  const routines = catalog.routines.filter((r) => r.owner === selectedId);
  const decisions = catalog.decisions.filter((d) => d.owner === selectedId);
  const roleButton = (s: Seat) => (
    <button
      type="button"
      data-seat-id={s.id}
      className="w-full rounded-md p-2 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      onClick={() => select(s.id)}
    >
      <span className="block font-medium">{label(s).title}</span>
      <span className="block text-xs text-muted-foreground">
        {s.id} · {label(s).team} · {status(s)}
      </span>
    </button>
  );
  function branch(s: Seat) {
    const children = (reports.get(s.id) ?? []).filter((child) => departmentOf(child) === departmentOf(s));
    return (
      <li key={s.id}>
        {roleButton(s)}
        {children.length > 0 && <ul className="ml-3 border-l pl-2">{children.map(branch)}</ul>}
      </li>
    );
  }
  function unit(id: string) {
    const members = groups.get(id)!;
    const heads = groupHeads(id);
    const department = units.find((d) => d.id === id)!;
    const agent = live.get(department.agent);
    const open = expanded.includes(id);
    const count = members.filter((s) => staffed.has(s.id)).length;
    const name = label(members[0]).department;
    if (active && !count && !agent) return null;
    return (
      <section key={id} className="min-w-0 overflow-hidden rounded-xl border bg-card text-card-foreground">
        <button
          type="button"
          className="flex w-full items-center justify-between gap-2 p-4 text-left hover:bg-muted"
          aria-expanded={open}
          onClick={() => setExpanded((prev) => (open ? prev.filter((k) => k !== id) : [...prev, id]))}
        >
          <span>
            <span className="block font-semibold">{name}</span>
            <span className="mt-1 block text-xs text-muted-foreground">
              {t("Positions", "Postes")} · {members.length}{" "}
              {fresh && (
                <>
                  {" "}
                  / {t("Staffed", "Pourvus")} · {count}
                </>
              )}
            </span>
          </span>
          {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
        </button>
        <div className="border-t px-3 py-2">
          {active ? (
            members.filter(visible).map((s) => <div key={s.id}>{roleButton(s)}</div>)
          ) : (
            <ul>{heads.map((s) => (open ? branch(s) : <li key={s.id}>{roleButton(s)}</li>))}</ul>
          )}
          {open && (
            <div className="space-y-2 border-t p-2 text-xs text-muted-foreground">
              <p>{department.mandate[lang]}</p>
              {department.metrics.map((m) => (
                <p key={m.en}>{m[lang]}</p>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-4 py-3 text-xs">
          <Users className="size-3.5" aria-hidden />
          {t("AI support", "Soutien IA")}
          {agent ? (
            <Link className="font-medium underline underline-offset-2" to={agentUrl(agent)}>
              {agent.name} · {agent.status}
            </Link>
          ) : (
            "—"
          )}
        </div>
      </section>
    );
  }
  const rootIds = [...new Set(roots.map(departmentOf))];
  const children = units.filter((d) => !rootIds.includes(d.id));
  return (
    <div className="space-y-5 pb-10 pt-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t("Company structure", "Structure de l’entreprise")}</h2>
          <p className="text-muted-foreground">
            {t("Planned positions", "Postes prévus")} · {plan.length}{" "}
            {fresh && (
              <>
                {" "}
                / {t("Staffed", "Pourvus")} · {staffed.size}
              </>
            )}{" "}
            / {t("AI agents", "Agents IA")} · {live.size}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              type="search"
              aria-label={t("Search roles", "Chercher un poste")}
              className="pl-9"
              placeholder={t("Role, team or code", "Poste, équipe ou code")}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setExpanded(expanded.length === units.length ? [] : units.map((d) => d.id))}
          >
            {expanded.length === units.length
              ? t("Collapse all", "Tout réduire")
              : t("Expand all", "Tout développer")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setFr(!fr)}>
            {t("FR", "EN")}
          </Button>
        </div>
      </div>
      {!fresh && (
        <p role="status">
          {t(
            "Staffing and approval data unavailable or out of date.",
            "Affectations et approbations indisponibles ou périmées.",
          )}
        </p>
      )}
      {active && fresh && !staffed.size && (
        <p>
          {t(
            "No confirmed human assignments. Agent support is shown by department.",
            "Aucune affectation humaine confirmée. Le soutien des agents figure par service.",
          )}
        </p>
      )}
      {query ? (
        <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {results.map((s) => (
            <li className="rounded-lg border" key={s.id}>
              {roleButton(s)}
            </li>
          ))}
          {!results.length && <li>{t("No matching positions", "Aucun poste correspondant")}</li>}
        </ul>
      ) : (
        <div>
          <div className="mx-auto max-w-sm text-center">
            <div className="inline-flex items-center gap-2 rounded-lg border bg-muted px-4 py-2 font-medium">
              <Network className="size-4" />
              {t("Board of Directors", "Conseil d’administration")}
            </div>
            {rootIds.map((id) => (
              <div className="text-left" key={id}>
                <div className="mx-auto h-5 w-px bg-border" />
                {unit(id)}
              </div>
            ))}
          </div>
          <div className="mx-auto h-6 w-px bg-border" />
          <div className="grid items-start gap-x-4 border-t sm:grid-cols-2 xl:grid-cols-4">
            {children.map((d) => (
              <div key={d.id} className="min-w-0">
                <div className="mx-auto h-5 w-px bg-border" />
                {unit(d.id)}
              </div>
            ))}
          </div>
        </div>
      )}
      <Link className="inline-block underline underline-offset-4" to="/company/directory">
        {t("Open workflows, routines and policies", "Consulter les flux, routines et politiques")}
      </Link>
      <Sheet
        open={!!selected}
        onOpenChange={(v) => {
          if (!v) select(null);
        }}
      >
        <SheetContent className="w-full overflow-y-auto p-5 sm:max-w-lg">
          {selected && (
            <>
              <SheetHeader className="px-0">
                <SheetTitle>{label(selected).title}</SheetTitle>
                <SheetDescription>
                  {selected.id} · {label(selected).department} · {label(selected).team} · {status(selected)}
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-4 text-sm">
                <p>{role?.duty[lang] || label(selected).responsibility}</p>
                <p>
                  <strong>{t("Reports to", "Relève de")} </strong>
                  {manager ? (
                    <button type="button" className="underline" onClick={() => select(manager.id)}>
                      {label(manager).title}
                    </button>
                  ) : (
                    selected.manager
                  )}
                </p>
                {role && <p>{role.evidence[lang]}</p>}
                {selectedUnit && <p>{selectedUnit.metrics.map((m) => m[lang]).join(" · ")}</p>}
                <h3 className="font-semibold">{t("Direct reports", "Subordonnés directs")}</h3>
                {(reports.get(selected.id) ?? []).map((s) => (
                  <div key={s.id}>{roleButton(s)}</div>
                ))}
                {!reports.has(selected.id) && <p>—</p>}
                <h3 className="font-semibold">{t("Workflows and routines", "Flux et routines")}</h3>
                {!workflows.length && !routines.length && !decisions.length && (
                  <p>
                    {t(
                      "No workflow, routine or decision assigned directly to this position.",
                      "Aucun flux, routine ou pouvoir de décision attribué directement à ce poste.",
                    )}
                  </p>
                )}
                {workflows.map((p) => (
                  <details key={p.id}>
                    <summary className="cursor-pointer">
                      {guides.find((g) => g.id === p.id)?.title[lang]}
                    </summary>
                    <p>{p.trigger[lang]}</p>
                    <p>{p.evidence[lang]}</p>
                  </details>
                ))}
                {routines.map((r) => (
                  <p key={r.title}>
                    {r.title} · {r.trigger[lang]}
                  </p>
                ))}
                {decisions.map((d) => (
                  <p key={d.id}>
                    {d.title[lang]} · {d.handoff[lang]}
                  </p>
                ))}
                <h3 className="font-semibold">{t("Department policies", "Politiques du service")}</h3>
                {catalog.policies
                  .filter((p) => p.departments.includes(departmentOf(selected)))
                  .map((p) => (
                    <details key={p.id}>
                      <summary className="cursor-pointer">
                        {p.title[lang]} ·{" "}
                        {fresh
                          ? approved.has(p.id)
                            ? t("Approved", "Approuvée")
                            : t("Unapproved", "Non approuvée")
                          : "—"}
                      </summary>
                      <p>{p.rule[lang]}</p>
                      <p>{p.escalation[lang]}</p>
                    </details>
                  ))}
                <Link className="inline-block underline" to="/company/directory">
                  {t("View operating model", "Voir le modèle opérationnel")}
                </Link>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
