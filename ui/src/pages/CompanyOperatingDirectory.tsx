import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  CompanyOperatingDirectory,
  LocalizedCompanyText,
  OperatingDirectoryGuide,
  OperatingDirectoryProcess,
  OperatingDirectorySeat,
} from "@paperclipai/shared";
import { agentsApi } from "@/api/agents";
import { ApiError } from "@/api/client";
import { companyOperatingDirectoryApi } from "@/api/company-operating-directory";
import { projectsApi } from "@/api/projects";
import { routinesApi } from "@/api/routines";
import { EmptyState } from "@/components/EmptyState";
import { PageSkeleton } from "@/components/PageSkeleton";
import { QueryErrorState } from "@/components/QueryView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useBreadcrumbs } from "@/context/BreadcrumbContext";
import { useCompany } from "@/context/CompanyContext";
import { Link } from "@/lib/router";
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Network,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useEffect } from "react";

type Language = "en" | "fr";
type View = "departments" | "workflows" | "governance";
const words = (value: LocalizedCompanyText, language: Language) =>
  value[language];

export function isOperatingSummaryFresh(capturedAt: string, now = Date.now()) {
  const captured = Date.parse(capturedAt);
  return Number.isFinite(captured) && captured <= now + 60_000 &&
    now - captured < 45 * 60_000;
}

export function mappedProcessSteps(
  guide: OperatingDirectoryGuide,
  process: OperatingDirectoryProcess,
) {
  let operator = 0;
  return guide.steps.map((step) => ({
    ...step,
    owner: step.who === "operator"
      ? process.operators[operator++] ?? null
      : step.who,
  }));
}

function SeatCard({
  seat,
  plan,
  directory,
  language,
  staffed,
}: {
  seat: OperatingDirectorySeat;
  plan: OperatingDirectorySeat[];
  directory: CompanyOperatingDirectory;
  language: Language;
  staffed: Set<string>;
}) {
  const role = directory.catalog.roles[seat.title];
  const manager = plan.find((candidate) => candidate.id === seat.manager);
  return (
    <Card>
      <CardHeader className="gap-2 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="outline">{seat.id}</Badge>
          <Badge variant={staffed.has(seat.id) ? "default" : "secondary"}>
            {staffed.has(seat.id)
              ? (language === "fr" ? "Pourvu" : "Staffed")
              : (language === "fr" ? "Écart de couverture" : "Coverage gap")}
          </Badge>
        </div>
        <CardTitle className="text-base">
          {language === "fr" ? seat.fr.title : seat.title}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {language === "fr" ? seat.fr.team : seat.team} ·{" "}
          {language === "fr" ? "Relève de" : "Reports to"} {manager
            ? (language === "fr" ? manager.fr.title : manager.title)
            : seat.manager}
        </p>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p>
          {role
            ? words(role.duty, language)
            : (language === "fr"
              ? seat.fr.responsibility
              : seat.responsibility)}
        </p>
        {role
          ? (
            <div className="rounded-lg bg-muted p-3">
              <strong>
                {language === "fr" ? "Preuve attendue" : "Expected evidence"}
              </strong>
              <p className="mt-1 text-muted-foreground">
                {words(role.evidence, language)}
              </p>
            </div>
          )
          : null}
      </CardContent>
    </Card>
  );
}

function Departments(
  { directory, language, query, agentLinks }: {
    directory: CompanyOperatingDirectory;
    language: Language;
    query: string;
    agentLinks: Map<string, string>;
  },
) {
  const filter = query.trim().toLocaleLowerCase();
  const summaryFresh = directory.summary
    ? isOperatingSummaryFresh(directory.summary.capturedAt)
    : false;
  const staffed = new Set(summaryFresh ? directory.summary?.staffed : []);
  return (
    <div className="space-y-5">
      {directory.catalog.departments.map((department) => {
        const seats = directory.plan.filter((seat) =>
          seat.id.startsWith(`${department.id}-`)
        );
        const matching = seats.filter((seat) =>
          !filter ||
          [seat.id, seat.title, seat.fr.title, seat.team, seat.fr.team].join(
            " ",
          ).toLocaleLowerCase().includes(filter)
        );
        if (
          filter && matching.length === 0 &&
          !words(department.mandate, language).toLocaleLowerCase().includes(
            filter,
          )
        ) return null;
        const teams = [
          ...new Set(
            seats.map((seat) => language === "fr" ? seat.fr.team : seat.team),
          ),
        ];
        return (
          <section
            key={department.id}
            aria-labelledby={`department-${department.id}`}
            className="space-y-3"
          >
            <div className="rounded-xl border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-3xl">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {department.id} · {seats.length}{" "}
                    {language === "fr" ? "postes proposés" : "proposed seats"}
                  </p>
                  <h2
                    id={`department-${department.id}`}
                    className="mt-1 text-xl font-semibold"
                  >
                    {language === "fr"
                      ? seats[0]?.fr.department
                      : seats[0]?.department}
                  </h2>
                  <p className="mt-2 text-sm">
                    {words(department.mandate, language)}
                  </p>
                </div>
                <div className="rounded-lg bg-muted px-3 py-2 text-sm">
                  <span className="text-muted-foreground">
                    {language === "fr" ? "Soutien par agent" : "Agent support"}
                  </span>
                  {agentLinks.has(department.agent)
                    ? (
                      <Link
                        className="ml-2 font-semibold underline"
                        to={`/agents/${agentLinks.get(department.agent)}`}
                      >
                        {department.agent}
                      </Link>
                    )
                    : <strong className="ml-2">{department.agent}</strong>}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {language === "fr"
                      ? "Aucune autorité humaine déléguée"
                      : "No delegated human authority"}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {teams.map((team) => (
                  <Badge key={team} variant="secondary">{team}</Badge>
                ))}
              </div>
              <div className="mt-4 grid gap-2 md:grid-cols-2">
                {department.metrics.map((metric, index) => (
                  <div key={index} className="flex gap-2 text-sm">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span>{words(metric, language)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid gap-3 xl:grid-cols-3 md:grid-cols-2">
              {matching.map((seat) => (
                <SeatCard
                  key={seat.id}
                  seat={seat}
                  plan={directory.plan}
                  directory={directory}
                  language={language}
                  staffed={staffed}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Workflows(
  { directory, language, routineLinks }: {
    directory: CompanyOperatingDirectory;
    language: Language;
    routineLinks: Map<string, string>;
  },
) {
  const guides = new Map(directory.guides.map((guide) => [guide.id, guide]));
  return (
    <div className="space-y-6">
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold">
              {language === "fr" ? "Routines" : "Routines"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {language === "fr"
                ? "Le catalogue décrit l’intention. Les liens ouvrent les routines actives de Paperclip."
                : "The catalog describes intent. Links open the live Paperclip routines."}
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/routines">
              {language === "fr" ? "Toutes les routines" : "All routines"}
            </Link>
          </Button>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {directory.catalog.routines.map((routine) => (
            <Card key={routine.title}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base">{routine.title}</CardTitle>
                  <Badge variant="outline">{routine.owner}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>{words(routine.trigger, language)}</p>
                <p className="text-muted-foreground">
                  {words(routine.evidence, language)}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {routine.processes.map((process) => (
                    <Badge key={process} variant="secondary">{process}</Badge>
                  ))}
                  {routineLinks.has(routine.title)
                    ? (
                      <Link
                        className="text-sm font-medium underline"
                        to={`/routines/${routineLinks.get(routine.title)}`}
                      >
                        {language === "fr"
                          ? "Ouvrir la routine"
                          : "Open live routine"}
                      </Link>
                    )
                    : (
                      <span className="text-xs text-muted-foreground">
                        {language === "fr"
                          ? "Aucune routine active liée"
                          : "No linked live routine"}
                      </span>
                    )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">
          {language === "fr"
            ? "Processus opérationnels"
            : "Operating processes"}
        </h2>
        {directory.catalog.processes.map((process) => {
          const guide = guides.get(process.id);
          if (!guide) return null;
          return (
            <details key={process.id} className="rounded-xl border bg-card p-5">
              <summary className="cursor-pointer list-none">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {guide.category} · {process.departments.join(" / ")}
                    </p>
                    <h2 className="mt-1 text-lg font-semibold">
                      {words(guide.title, language)}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {words(guide.summary, language)}
                    </p>
                  </div>
                  <Badge>
                    {language === "fr" ? "Responsable" : "Owner"}{" "}
                    {process.owner}
                  </Badge>
                </div>
              </summary>
              <div className="mt-5 grid gap-4 lg:grid-cols-2">
                <section>
                  <h3 className="font-medium">
                    {language === "fr"
                      ? "Déclencheur et preuve"
                      : "Trigger and evidence"}
                  </h3>
                  <p className="mt-2 text-sm">
                    {words(process.trigger, language)}
                  </p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {words(process.evidence, language)}
                  </p>
                </section>
                <section>
                  <h3 className="font-medium">
                    {language === "fr"
                      ? "Règles applicables"
                      : "Applicable rules"}
                  </h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {process.policies.map((policy) => (
                      <Badge variant="outline" key={policy}>{policy}</Badge>
                    ))}
                  </div>
                </section>
              </div>
              <ol className="mt-5 space-y-3">
                {mappedProcessSteps(guide, process).map((step, index) => (
                  <li
                    key={index}
                    className="flex gap-3 rounded-lg bg-muted p-3"
                  >
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-background text-xs font-medium">
                      {index + 1}
                    </span>
                    <div>
                      <p className="text-sm">{words(step.text, language)}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {language === "fr" ? "Exécutant" : "Actor"} ·{" "}
                        {step.owner}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="mt-5 grid gap-4 lg:grid-cols-3">
                {guide.info.length
                  ? (
                    <section>
                      <h3 className="font-medium">
                        {language === "fr"
                          ? "Information requise"
                          : "Required information"}
                      </h3>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                        {guide.info.map((item, index) => (
                          <li key={index}>{words(item, language)}</li>
                        ))}
                      </ul>
                    </section>
                  )
                  : null}
                {guide.blockers.length
                  ? (
                    <section>
                      <h3 className="font-medium">
                        {language === "fr"
                          ? "Blocages et escalade"
                          : "Blockers and escalation"}
                      </h3>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                        {guide.blockers.map((blocker, index) => (
                          <li key={index}>{words(blocker, language)}</li>
                        ))}
                      </ul>
                    </section>
                  )
                  : null}
                {guide.failure.length
                  ? (
                    <section>
                      <h3 className="font-medium">
                        {language === "fr"
                          ? "Si le processus échoue"
                          : "If the process fails"}
                      </h3>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                        {guide.failure.map((item, index) => (
                          <li key={index}>{words(item, language)}</li>
                        ))}
                      </ul>
                    </section>
                  )
                  : null}
              </div>
            </details>
          );
        })}
      </section>
    </div>
  );
}

function Governance(
  { directory, language }: {
    directory: CompanyOperatingDirectory;
    language: Language;
  },
) {
  const fresh = directory.summary
    ? isOperatingSummaryFresh(directory.summary.capturedAt)
    : false;
  const approved = new Set(fresh ? directory.summary?.approved : []);
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">
          {language === "fr"
            ? "Décisions et transferts"
            : "Decisions and handoffs"}
        </h2>
        {directory.catalog.decisions.map((decision) => (
          <Card key={decision.id}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="text-base">
                  {words(decision.title, language)}
                </CardTitle>
                <Badge>{decision.owner}</Badge>
              </div>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              {words(decision.handoff, language)}
            </CardContent>
          </Card>
        ))}
      </section>
      <section className="space-y-3">
        <div>
          <h2 className="text-xl font-semibold">
            {language === "fr" ? "Règles et politiques" : "Rules and policies"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {fresh
              ? (language === "fr"
                ? "Statut synchronisé il y a moins de 45 minutes."
                : "Status synchronized within 45 minutes.")
              : (language === "fr"
                ? "Le statut est ancien ou indisponible. Toutes les règles sont présentées comme brouillons."
                : "Status is old or unavailable. Every rule is shown as draft.")}
          </p>
        </div>
        {directory.catalog.policies.map((policy) => (
          <Card key={policy.id}>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">
                  {words(policy.title, language)}
                </CardTitle>
                <div className="flex gap-2">
                  <Badge
                    variant={approved.has(policy.id) ? "default" : "secondary"}
                  >
                    {approved.has(policy.id)
                      ? (language === "fr" ? "Approuvée" : "Approved")
                      : (language === "fr" ? "Brouillon" : "Draft")}
                  </Badge>
                  <Badge variant="outline">{policy.owner}</Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p>{words(policy.rule, language)}</p>
              <p className="text-muted-foreground">
                <strong>{language === "fr" ? "Escalade" : "Escalation"}</strong>
                {" "}
                · {words(policy.escalation, language)}
              </p>
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}

export function CompanyOperatingDirectoryPage() {
  const { selectedCompanyId } = useCompany();
  const { setBreadcrumbs } = useBreadcrumbs();
  const [language, setLanguage] = useState<Language>("en");
  const [view, setView] = useState<View>("departments");
  const [query, setQuery] = useState("");
  useEffect(() => setBreadcrumbs([{ label: "Company operating model" }]), [
    setBreadcrumbs,
  ]);
  const directory = useQuery({
    queryKey: ["company-operating-directory", selectedCompanyId],
    queryFn: () => companyOperatingDirectoryApi.get(selectedCompanyId!),
    enabled: !!selectedCompanyId,
    staleTime: 60_000,
  });
  const agents = useQuery({
    queryKey: ["company-operating-directory", selectedCompanyId, "agents"],
    queryFn: () => agentsApi.list(selectedCompanyId!),
    enabled: !!selectedCompanyId,
  });
  const projects = useQuery({
    queryKey: ["company-operating-directory", selectedCompanyId, "projects"],
    queryFn: () => projectsApi.list(selectedCompanyId!),
    enabled: !!selectedCompanyId,
  });
  const routines = useQuery({
    queryKey: ["company-operating-directory", selectedCompanyId, "routines"],
    queryFn: () => routinesApi.list(selectedCompanyId!),
    enabled: !!selectedCompanyId,
  });
  const linkedRoutines = useMemo(
    () =>
      new Set(
        directory.data?.catalog.routines.map((routine) => routine.title) ?? [],
      ),
    [directory.data],
  );
  const agentLinks = useMemo(
    () => new Map((agents.data ?? []).map((agent) => [agent.name, agent.id])),
    [agents.data],
  );
  const routineLinks = useMemo(
    () =>
      new Map(
        (routines.data ?? []).map((routine) => [routine.title, routine.id]),
      ),
    [routines.data],
  );
  if (!selectedCompanyId) {
    return (
      <EmptyState
        icon={Building2}
        message="Select an organization to view its operating model."
      />
    );
  }
  if (directory.isLoading) return <PageSkeleton />;
  if (directory.error instanceof ApiError && directory.error.status === 404) {
    return (
      <EmptyState
        icon={Building2}
        message="No operating model is configured for this organization."
      />
    );
  }
  if (directory.isError) {
    return (
      <QueryErrorState
        size="page"
        error={directory.error}
        action="load the company operating model"
        onRetry={() => directory.refetch()}
        retrying={directory.isFetching}
      />
    );
  }
  if (!directory.data) {
    return (
      <EmptyState
        icon={Building2}
        message="No operating model is configured for this organization."
      />
    );
  }
  const data = directory.data;
  const summary = data.summary;
  const fresh = summary ? isOperatingSummaryFresh(summary.capturedAt) : false;
  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              {language === "fr"
                ? "Répertoire privé de l’entreprise"
                : "Private company directory"}
            </p>
            <h1 className="mt-1 text-2xl font-semibold">
              {language === "fr" ? "Modèle opérationnel" : "Operating model"}
            </h1>
            <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
              {language === "fr"
                ? "Postes proposés, responsabilités, processus et gouvernance. Le soutien des agents ne confère aucune autorité humaine ou d’approbation."
                : "Proposed seats, responsibilities, processes and governance. Agent support grants no human or approval authority."}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant={language === "en" ? "default" : "outline"}
              size="sm"
              onClick={() => setLanguage("en")}
            >
              EN
            </Button>
            <Button
              variant={language === "fr" ? "default" : "outline"}
              size="sm"
              onClick={() => setLanguage("fr")}
            >
              FR
            </Button>
            {data.adminUrl
              ? (
                <Button asChild variant="outline" size="sm">
                  <a href={data.adminUrl} target="_blank" rel="noreferrer">
                    {language === "fr"
                      ? "Administration de l’entreprise"
                      : "Company admin"} <ExternalLink />
                  </a>
                </Button>
              )
              : null}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <Card>
            <CardContent className="pt-5">
              <strong className="text-2xl">
                {data.catalog.departments.length}
              </strong>
              <p className="text-xs text-muted-foreground">
                {language === "fr" ? "Unités" : "Units"}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-5">
              <strong className="text-2xl">{data.plan.length}</strong>
              <p className="text-xs text-muted-foreground">
                {language === "fr" ? "Postes proposés" : "Proposed seats"}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-5">
              <strong className="text-2xl">{agents.data?.length ?? "—"}</strong>
              <p className="text-xs text-muted-foreground">
                <Link className="underline" to="/agents/all">
                  {language === "fr" ? "Agents actuels" : "Current agents"}
                </Link>
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-5">
              <strong className="text-2xl">
                {projects.data?.length ?? "—"}
              </strong>
              <p className="text-xs text-muted-foreground">
                <Link className="underline" to="/projects">
                  {language === "fr" ? "Projets actuels" : "Current projects"}
                </Link>
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-5">
              <strong className="text-2xl">
                {routines.data?.filter((routine) =>
                  linkedRoutines.has(routine.title)
                ).length ?? "—"}
              </strong>
              <p className="text-xs text-muted-foreground">
                <Link className="underline" to="/routines">
                  {language === "fr" ? "Routines liées" : "Linked routines"}
                </Link>
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-5">
              <strong className="text-2xl">
                {fresh ? summary?.runs.founder : "—"}
              </strong>
              <p className="text-xs text-muted-foreground">
                <Link className="underline" to="/approvals">
                  {language === "fr"
                    ? "Interventions fondateur"
                    : "Founder actions"}
                </Link>
              </p>
            </CardContent>
          </Card>
        </div>
        {summary
          ? (
            <section
              aria-labelledby="operating-snapshot"
              className="rounded-xl border bg-card p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="operating-snapshot" className="font-semibold">
                  {language === "fr"
                    ? "Instantané opérationnel"
                    : "Operational snapshot"}
                </h2>
                <Badge variant={fresh ? "default" : "secondary"}>
                  {new Date(summary.capturedAt).toLocaleString()} · {fresh
                    ? (language === "fr" ? "Actuel" : "Current")
                    : (language === "fr" ? "Périmé" : "Outdated")}
                </Badge>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
                {([
                  "active",
                  "blocked",
                  "overdue",
                  "pending",
                  "verified",
                  "founder",
                ] as const).map((key) => (
                  <div key={key}>
                    <strong className="text-lg">{summary.runs[key]}</strong>
                    <p className="text-xs capitalize text-muted-foreground">
                      {key}
                    </p>
                  </div>
                ))}
              </div>
              {summary.activation
                ? (
                  <p className="mt-3 text-sm text-muted-foreground">
                    {language === "fr" ? "Activation" : "Activation"} ·{" "}
                    {summary.activation.live} live · {summary.activation.first}
                    {" "}
                    {language === "fr" ? "premières commandes" : "first orders"}
                    {" "}
                    · {summary.activation.waiting}{" "}
                    {language === "fr" ? "en attente" : "waiting"}
                    {summary.activation.truncated
                      ? ` · ${language === "fr" ? "partiel" : "partial"}`
                      : ""}
                  </p>
                )
                : null}
            </section>
          )
          : null}
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div className="flex flex-wrap gap-2">
          {(["departments", "workflows", "governance"] as const).map((item) => (
            <Button
              key={item}
              size="sm"
              variant={view === item ? "default" : "ghost"}
              onClick={() => setView(item)}
            >
              {item === "departments"
                ? (language === "fr"
                  ? "Services et rôles"
                  : "Departments & roles")
                : item === "workflows"
                ? (language === "fr" ? "Processus" : "Workflows")
                : (language === "fr" ? "Gouvernance" : "Governance")}
            </Button>
          ))}
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/issues">
              <Network />
              {language === "fr" ? "Tâches" : "Tasks"}
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/approvals">
              <ShieldCheck />
              {language === "fr" ? "Approbations" : "Approvals"}
            </Link>
          </Button>
        </div>
      </div>
      {view === "departments"
        ? (
          <>
            <label className="relative block max-w-xl">
              <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="pl-9"
                aria-label={language === "fr"
                  ? "Rechercher les rôles"
                  : "Search roles"}
                placeholder={language === "fr"
                  ? "Poste, équipe ou code"
                  : "Seat, team or code"}
              />
            </label>
            <Departments
              directory={data}
              language={language}
              query={query}
              agentLinks={agentLinks}
            />
          </>
        )
        : view === "workflows"
        ? (
          <Workflows
            directory={data}
            language={language}
            routineLinks={routineLinks}
          />
        )
        : <Governance directory={data} language={language} />}
    </main>
  );
}
