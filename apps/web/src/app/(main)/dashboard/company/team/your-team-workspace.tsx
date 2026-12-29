"use client";

import { useMemo, useState } from "react";

import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { TeamCompanyType, YourTeamCopy } from "@/lib/i18n/your-team-copy";
import { csrfToken } from "@/lib/onboarding-client";
import { TEAM_SAVED_EVENT } from "@/navigation/sidebar/team-stages";

import { MultiPicker } from "../../access/multi-picker";

type Size = "s" | "m" | "l";
const SIZES: Size[] = ["s", "m", "l"];

export type CompanyTeam = {
  company_type: TeamCompanyType;
  team_size: Size | null;
  assignments: Record<string, string[]>;
  record_version: number;
  jobs: { job_id: string; role_ids: string[] }[];
  sizes: Record<Size, { shown: string[]; folded: Record<string, string> }>;
  /** Pairs of jobs the app does not let one person do on the same record. Absent on an older API. */
  different_people?: [string, string][];
};
export type CompanyTeams = {
  can_edit: boolean;
  people: { account_id: string; label: string; email: string | null }[];
  teams: CompanyTeam[];
};

type Draft = { size: Size | null; assignments: Record<string, string[]> };
const draftOf = (team: CompanyTeam): Draft => ({ size: team.team_size, assignments: team.assignments });

/** The jobs a shown job covers at a size: itself plus the jobs folded into it. */
function jobsUnder(team: CompanyTeam, size: Size, job: string) {
  const folded = team.sizes[size].folded;
  return [job, ...Object.keys(folded).filter((hidden) => folded[hidden] === job)];
}

function TeamCard({
  copy,
  team,
  people,
  canEdit,
  showType,
  onSaved,
}: {
  copy: YourTeamCopy;
  team: CompanyTeam;
  people: CompanyTeams["people"];
  canEdit: boolean;
  showType: boolean;
  onSaved: (next: CompanyTeams) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(team));
  const [viewer, setViewer] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const words = copy.jobs[team.company_type];
  const nameOf = useMemo(() => new Map(people.map((person) => [person.account_id, person.label])), [people]);
  const options = useMemo(
    () => people.map((person) => ({ value: person.account_id, label: person.label, detail: person.email })),
    [people],
  );
  const shown = draft.size ? team.sizes[draft.size].shown : [];
  const inTeam = [...new Set(shown.flatMap((job) => draft.assignments[job] ?? []))];
  const viewing = viewer !== null && inTeam.includes(viewer) ? viewer : (inTeam[0] ?? null);
  const emptyJobs = shown.filter((job) => (draft.assignments[job] ?? []).length === 0).length;

  // Stage → the lines the viewed person does there.
  const size = draft.size;
  const perStage = copy.stages.map((_, stage) =>
    viewing === null || size === null
      ? []
      : shown
          .filter((job) => (draft.assignments[job] ?? []).includes(viewing))
          .flatMap((job) => jobsUnder(team, size, job))
          .flatMap((job) => (words[job]?.lines ?? []).filter(([at]) => at === stage).map(([, text]) => text)),
  );

  // Pairs where one person is the only one on both jobs: the app would refuse their second step.
  const clashes = (size ? (team.different_people ?? []) : []).filter(([first, second]) => {
    const folded = size ? team.sizes[size].folded : {};
    const people = [first, second].map((job) => draft.assignments[folded[job] ?? job] ?? []);
    return people.every((ids) => ids.length === 1) && people[0]?.[0] === people[1]?.[0];
  });

  let footNote = "";
  if (!canEdit) footNote = copy.readOnly;
  else if (size && emptyJobs > 0) footNote = copy.emptyJobs.replace("{count}", String(emptyJobs));

  async function save() {
    if (!draft.size) return;
    const csrf = csrfToken();
    if (!csrf) return setMessage({ kind: "error", text: copy.sessionExpired });
    setPending(true);
    setMessage(null);
    const assignments = Object.fromEntries(shown.map((job) => [job, draft.assignments[job] ?? []]));
    const response = await fetch("/api/company/team", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({
        company_type: team.company_type,
        record_version: team.record_version,
        team_size: draft.size,
        assignments,
      }),
    }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as {
      data?: CompanyTeams & { access_changes?: { given: number; removed: number } };
    } | null;
    setPending(false);
    if (response?.ok && body?.data) {
      onSaved(body.data);
      const saved = body.data.teams.find((item) => item.company_type === team.company_type);
      if (saved) setDraft(draftOf(saved));
      const changes = body.data.access_changes;
      const text =
        changes && changes.given + changes.removed > 0
          ? copy.savedAccess.replace("{given}", String(changes.given)).replace("{removed}", String(changes.removed))
          : copy.saved;
      window.dispatchEvent(new Event(TEAM_SAVED_EVENT));
      return setMessage({ kind: "ok", text });
    }
    if (response?.status === 409) {
      const fresh = await fetch("/api/company/team", { credentials: "same-origin", cache: "no-store" }).catch(
        () => null,
      );
      const latest = (await fresh?.json().catch(() => null)) as { data?: CompanyTeams } | null;
      if (latest?.data) {
        onSaved(latest.data);
        const mine = latest.data.teams.find((item) => item.company_type === team.company_type);
        if (mine) setDraft(draftOf(mine));
      }
      return setMessage({ kind: "error", text: copy.conflict });
    }
    let text = copy.failed;
    if (response?.status === 401) text = copy.sessionExpired;
    else if (response?.status === 403) text = copy.denied;
    setMessage({ kind: "error", text });
  }

  return (
    <div className="grid gap-6">
      {showType ? <h2 className="font-semibold text-lg">{copy.types[team.company_type]}</h2> : null}

      <Card>
        <CardHeader>
          <CardTitle>{copy.sizeTitle}</CardTitle>
          <CardDescription>{copy.sizeHint}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label={copy.sizeTitle}>
            {SIZES.map((key) => (
              // biome-ignore lint/a11y/useSemanticElements: a card-sized choice, not a small radio dot
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={draft.size === key}
                disabled={!canEdit || pending}
                onClick={() => {
                  setDraft((current) => ({ ...current, size: key }));
                  setMessage(null);
                }}
                className={cn(
                  "rounded-lg border bg-card p-4 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-70",
                  draft.size === key ? "border-primary ring-1 ring-primary" : "hover:bg-muted/50",
                )}
              >
                <span className="block font-semibold">{copy.sizes[key].name}</span>
                <span aria-hidden className="my-1 block text-lg tracking-widest">
                  {"●".repeat(team.sizes[key].shown.length)}
                </span>
                <span className="block text-muted-foreground text-sm">{copy.sizes[key].hint}</span>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.jobsTitle}</CardTitle>
          <CardDescription>{draft.size ? copy.jobsHint : copy.chooseSizeFirst}</CardDescription>
        </CardHeader>
        {size ? (
          <CardContent>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {shown.map((job) => (
                <div key={job} className="grid content-start gap-3 rounded-lg border p-4">
                  <h3 className="font-semibold">{words[job]?.name ?? job}</h3>
                  <ul className="grid gap-1 text-sm">
                    {jobsUnder(team, size, job)
                      .flatMap((under) => words[under]?.lines ?? [])
                      .map(([stage, text]) => (
                        <li key={`${stage}-${text}`} className="flex gap-2">
                          <span aria-hidden className="text-muted-foreground">
                            ✓
                          </span>
                          {text}
                        </li>
                      ))}
                  </ul>
                  {team.company_type === "Consultant" && jobsUnder(team, size, job).includes("se") ? (
                    <p className="text-muted-foreground text-sm">{copy.engineerNote}</p>
                  ) : null}
                  {canEdit ? (
                    <MultiPicker
                      label={copy.doneBy}
                      placeholder={copy.choosePeople}
                      options={options}
                      value={draft.assignments[job] ?? []}
                      onChange={(next) => {
                        setDraft((current) => ({ ...current, assignments: { ...current.assignments, [job]: next } }));
                        setMessage(null);
                      }}
                      copy={copy.picker}
                      disabled={pending}
                    />
                  ) : (
                    <p className="text-sm">
                      <span className="text-muted-foreground">{copy.doneBy}: </span>
                      {(draft.assignments[job] ?? []).map((id) => nameOf.get(id)).join(" · ") || copy.nobody}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        ) : null}
      </Card>

      {size ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.viewTitle}</CardTitle>
            <CardDescription>{inTeam.length > 0 ? copy.viewHint : copy.noOneYet}</CardDescription>
          </CardHeader>
          {viewing !== null ? (
            <CardContent className="grid gap-4">
              <div className="flex flex-wrap gap-2">
                {inTeam.map((id) => (
                  <Button
                    key={id}
                    type="button"
                    size="sm"
                    variant={id === viewing ? "default" : "outline"}
                    aria-pressed={id === viewing}
                    onClick={() => setViewer(id)}
                  >
                    {nameOf.get(id)}
                  </Button>
                ))}
              </div>
              <ol className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {copy.stages.map((stage, index) => (
                  <li
                    key={stage}
                    className={cn(
                      "rounded-md border px-2 py-2 text-center text-xs",
                      perStage[index]?.length
                        ? "border-primary bg-primary font-semibold text-primary-foreground"
                        : "border-dashed text-muted-foreground",
                    )}
                  >
                    {stage}
                  </li>
                ))}
              </ol>
              <dl className="grid gap-0 text-sm">
                {copy.stages.map((stage, index) =>
                  perStage[index]?.length ? (
                    <div key={stage} className="grid gap-1 border-t py-3 sm:grid-cols-[8rem_1fr]">
                      <dt className="font-semibold">{stage}</dt>
                      <dd>
                        <ul className="grid gap-1">
                          {perStage[index]?.map((text) => (
                            <li key={text}>{text}</li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                  ) : null,
                )}
              </dl>
              {perStage.some((lines) => lines.length === 0) ? (
                <p className="border-t pt-3 text-muted-foreground text-sm">
                  {copy.notTheirs} {copy.stages.filter((_, index) => !perStage[index]?.length).join(" · ")}
                </p>
              ) : null}
            </CardContent>
          ) : null}
        </Card>
      ) : null}

      {clashes.map(([first, second]) => (
        <p key={`${first}-${second}`} role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm">
          {copy.twoPeople.replace("{a}", words[first]?.name ?? first).replace("{b}", words[second]?.name ?? second)}
        </p>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          role="status"
          className={cn("text-sm", message?.kind === "error" ? "text-destructive" : "text-muted-foreground")}
        >
          {message?.text ?? footNote}
        </p>
        {canEdit ? (
          <Button type="button" onClick={save} disabled={pending || !draft.size}>
            {pending ? copy.saving : copy.save}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Spec 369 part 1: team size and who does each job, one team per company type the company has. */
export function YourTeamWorkspace({ copy, initial }: { copy: YourTeamCopy; initial: CompanyTeams }) {
  const [data, setData] = useState(initial);
  return (
    <div className="grid gap-8">
      <p className="rounded-lg border border-dashed p-3 text-muted-foreground text-sm">{copy.notYetNote}</p>
      {data.teams.map((team) => (
        <TeamCard
          key={team.company_type}
          copy={copy}
          team={team}
          people={data.people}
          canEdit={data.can_edit}
          showType={data.teams.length > 1}
          onSaved={setData}
        />
      ))}
    </div>
  );
}
