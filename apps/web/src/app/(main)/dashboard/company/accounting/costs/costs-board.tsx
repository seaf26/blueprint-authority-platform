"use client";

import { useState } from "react";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import {
  type Costs,
  minorFrom,
  PROJECT_LINES,
  type ProjectCost,
  type ProjectLine,
  type ProjectShare,
  percent,
  whole,
} from "@/lib/company/accounting";
import { type AccountingCopy, accountingCopy, put } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { minorToInput } from "@/lib/i18n/money.mjs";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";

import {
  Fact,
  Facts,
  Field,
  FormButtons,
  Money,
  MoneyInput,
  NoteLine,
  ReasonStep,
  TextInput,
  tall,
  useAccountingSend,
} from "../accounting-parts";

/** How much of a budget is used. The number is always written beside the bar, so colour is never the only sign. */
function Bar({ value, limit }: { value: number | null; limit: number | null }) {
  const ahead = value !== null && (value > 100 || (limit !== null && value > limit));
  return (
    <span className="bg-muted relative block h-2 w-full overflow-hidden rounded-full" aria-hidden="true">
      <span
        className={`absolute inset-y-0 start-0 rounded-full ${ahead ? "bg-warning" : "bg-foreground"}`}
        style={{ width: `${Math.min(value ?? 0, 100)}%` }}
      />
    </span>
  );
}

function Pace({
  copy,
  locale,
  spent,
  work,
}: {
  copy: AccountingCopy;
  locale: DashboardLocale;
  spent: number | null;
  work: number | null;
}) {
  if (spent === null) return null;
  const words = spent > 100 ? copy.costs.over : work !== null && spent > work ? copy.costs.ahead : null;
  return words ? (
    <StatusBadge status="at-risk" locale={locale}>
      {words}
    </StatusBadge>
  ) : null;
}

type Typed = Record<ProjectLine, { budget: string; before: string }>;

function BudgetForm({
  locale,
  project,
  onDone,
}: {
  locale: DashboardLocale;
  project: ProjectCost;
  onDone: () => void;
}) {
  const { copy, busy, note, setNote, send } = useAccountingSend(locale);
  const words = copy.costs;
  const last = project.lastBudget;
  const text = (minor: number | undefined) => (minor ? minorToInput(minor, "EGP") : "");
  const [typed, setTyped] = useState<Typed>(
    () =>
      Object.fromEntries(
        PROJECT_LINES.map((line) => [
          line,
          { budget: text(last?.lines[line]?.budget), before: text(last?.lines[line]?.before) },
        ]),
      ) as Typed,
  );
  const [why, setWhy] = useState("");
  const read = (value: string) => (value.trim() === "" ? 0 : minorFrom(value));
  const budgets = PROJECT_LINES.map((line) => read(typed[line].budget));
  const total = budgets.every((one) => one !== null) ? (budgets as number[]).reduce((sum, one) => sum + one, 0) : null;

  async function submit() {
    const lines = PROJECT_LINES.map((line, index) => [
      line,
      { budgetMinor: budgets[index], beforeMinor: read(typed[line].before) },
    ]);
    if (!total || lines.some(([, one]) => (one as { beforeMinor: number | null }).beforeMinor === null)) {
      return setNote({ tone: "bad", text: copy.checkAmount });
    }
    const sent = await send(`/costs/${project.placeId}/budgets`, "POST", {
      lines: Object.fromEntries(lines),
      note: why.trim() || null,
      lastVersion: last?.version ?? 0,
    });
    if (sent.status === "saved") onDone();
  }

  return (
    <form
      className="flex flex-col gap-4 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="text-muted-foreground text-sm">
        {words.before}: {words.beforeHelp}
      </p>
      {PROJECT_LINES.map((line) => (
        <fieldset key={line} className="grid gap-3 border-t pt-3 md:grid-cols-[1fr_1.5fr_1.5fr] md:items-end">
          <legend className="sr-only">{copy.lines[line]}</legend>
          <p className="text-sm font-medium md:pb-3" aria-hidden="true">
            {copy.lines[line]}
          </p>
          {(["budget", "before"] as const).map((key) => (
            <Field key={key} label={words[key]}>
              <MoneyInput
                copy={copy}
                value={typed[line][key]}
                onChange={(value) => setTyped((all) => ({ ...all, [line]: { ...all[line], [key]: value } }))}
              />
            </Field>
          ))}
        </fieldset>
      ))}
      <p className="font-semibold">
        {copy.total}: <Money minor={total} locale={locale} /> {copy.amountUnit}
      </p>
      {last ? (
        <Field label={words.note}>
          <TextInput value={why} max={300} required onChange={setWhy} />
        </Field>
      ) : null}
      <NoteLine note={note} />
      <FormButtons copy={copy} busy={busy} label={copy.bills.send} onCancel={onDone} />
    </form>
  );
}

function WaitingBudget({ locale, project }: { locale: DashboardLocale; project: ProjectCost }) {
  const { copy, busy, note, send } = useAccountingSend(locale);
  const budget = project.lastBudget;
  if (!budget || budget.state !== "waiting") return null;
  const total = PROJECT_LINES.reduce((sum, line) => sum + (budget.lines[line]?.budget ?? 0), 0);
  return (
    <div className="border-info bg-info-bg flex flex-col gap-3 rounded-md border-s-4 p-4 text-sm">
      <p className="font-medium">
        {copy.costs.waiting} · {put(copy.costs.version, { number: whole(budget.version, locale) })}
      </p>
      {budget.note ? (
        <p>
          <bdi>{budget.note}</bdi>
        </p>
      ) : null}
      <dl>
        {PROJECT_LINES.map((line) => (
          <div key={line} className="flex justify-between gap-4 py-1">
            <dt>{copy.lines[line]}</dt>
            <dd>
              <Money minor={budget.lines[line]?.budget ?? 0} locale={locale} />
            </dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 py-1 font-semibold">
          <dt>{copy.total}</dt>
          <dd>
            <Money minor={total} locale={locale} />
          </dd>
        </div>
      </dl>
      <NoteLine note={note} />
      {project.can.decideBudget ? (
        <div className="flex flex-wrap gap-2">
          <Button
            className={tall}
            disabled={busy}
            onClick={() => void send(`/budgets/${budget.id}/approve`, "POST", { reason: null })}
          >
            {busy ? copy.saving : copy.approve}
          </Button>
          <ReasonStep
            copy={copy}
            busy={busy}
            label={copy.sendBack}
            onSend={(reason) => void send(`/budgets/${budget.id}/send-back`, "POST", { reason })}
          />
        </div>
      ) : null}
    </div>
  );
}

function ProjectCard({ locale, project }: { locale: DashboardLocale; project: ProjectCost }) {
  const copy = accountingCopy[locale];
  const words = copy.costs;
  const [writing, setWriting] = useState(false);
  const loss = project.soFarMinor !== null && project.soFarMinor < 0;
  const expectedLoss = project.expectedMinor !== null && project.expectedMinor < 0;
  return (
    <PageSection
      title={oneLanguage(project.label, locale)}
      action={<Pace copy={copy} locale={locale} spent={project.spentPercent} work={project.workPercent} />}
    >
      <div className="flex flex-col gap-5">
        <Facts>
          <Fact label={words.contract}>
            <Money minor={project.contractValueMinor} locale={locale} />
          </Fact>
          <Fact label={words.work}>
            <Money minor={project.workMinor} locale={locale} />
            {project.workPercent === null ? "" : ` · ${percent(project.workPercent, locale)}`}
          </Fact>
          <Fact label={words.budget}>
            {project.budgetMinor === null ? words.noBudget : <Money minor={project.budgetMinor} locale={locale} />}
          </Fact>
          <Fact label={words.spent}>
            <Money minor={project.spentMinor} locale={locale} />
            {project.spentPercent === null ? "" : ` · ${percent(project.spentPercent, locale)}`}
          </Fact>
          <Fact label={loss ? words.loss : words.soFar} help={words.soFarHelp}>
            <Money
              minor={project.soFarMinor === null ? null : Math.abs(project.soFarMinor)}
              locale={locale}
              className={loss ? "text-destructive" : ""}
            />
          </Fact>
          <Fact label={expectedLoss ? words.expectedLoss : words.expected} help={words.expectedHelp}>
            <Money
              minor={project.expectedMinor === null ? null : Math.abs(project.expectedMinor)}
              locale={locale}
              className={expectedLoss ? "text-destructive" : ""}
            />
          </Fact>
        </Facts>
        {project.workMinor === null ? <p className="text-warning text-sm">{words.unknownWork}</p> : null}
        <ul className="divide-y border-y text-sm">
          {project.lines.map((line) => (
            <li key={line.line} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="font-medium">{copy.lines[line.line]}</span>
                <span>
                  <Money minor={line.spentMinor} locale={locale} />
                  {line.budgetMinor === null ? null : (
                    <span className="text-muted-foreground">
                      {" / "}
                      <Money minor={line.budgetMinor} locale={locale} /> · {percent(line.percent, locale)}
                    </span>
                  )}
                </span>
              </div>
              {line.percent === null ? null : <Bar value={line.percent} limit={project.workPercent} />}
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground text-xs">{words.ordered}</p>
        {project.lastBudget?.state === "sent-back" ? (
          <p className="border-warning bg-warning-bg rounded-md border-s-4 p-3 text-sm">
            {words.sentBack}: <bdi>{project.lastBudget.reason}</bdi>
          </p>
        ) : null}
        <WaitingBudget locale={locale} project={project} />
        {writing && project.can.writeBudget ? (
          <BudgetForm locale={locale} project={project} onDone={() => setWriting(false)} />
        ) : project.can.writeBudget ? (
          <div>
            <Button
              variant={project.lastBudget ? "outline" : "default"}
              className={tall}
              onClick={() => setWriting(true)}
            >
              {project.lastBudget ? words.revise : words.write}
            </Button>
          </div>
        ) : null}
      </div>
    </PageSection>
  );
}

/** For the Site Manager: whole percentages. No amount reaches this page, so none can be worked out from it. */
function ShareCard({ locale, share }: { locale: DashboardLocale; share: ProjectShare }) {
  const copy = accountingCopy[locale];
  const words = copy.costs;
  const rows: [string, number | null][] = [
    [words.workDone, share.workPercent],
    [`${words.budget} · ${words.used}`, share.spentPercent],
    ...share.lines.map((line): [string, number | null] => [copy.lines[line.line], line.percent]),
  ];
  return (
    <PageSection
      title={oneLanguage(share.label, locale)}
      action={<Pace copy={copy} locale={locale} spent={share.spentPercent} work={share.workPercent} />}
    >
      {share.spentPercent === null ? <p className="text-muted-foreground mb-3 text-sm">{words.noBudget}</p> : null}
      <ul className="flex flex-col gap-4 text-sm">
        {rows.map(([label, value], index) => (
          <li key={label} className="flex flex-col gap-2">
            <span className="flex justify-between gap-4">
              <span className={index < 2 ? "font-medium" : ""}>{label}</span>
              <span className="font-medium tabular-nums">{percent(value, locale)}</span>
            </span>
            <Bar value={value} limit={index === 0 ? null : share.workPercent} />
          </li>
        ))}
      </ul>
    </PageSection>
  );
}

export function CostsBoard({ locale, data }: { locale: DashboardLocale; data: Costs }) {
  const copy = accountingCopy[locale];
  if (data.projects.length === 0 && data.shares.length === 0) {
    return <EmptyState title={copy.costs.none} description={copy.costs.noneHelp} />;
  }
  return (
    <>
      {data.projects.map((project) => (
        <ProjectCard key={project.placeId} locale={locale} project={project} />
      ))}
      {data.shares.map((share) => (
        <ShareCard key={share.placeId} locale={locale} share={share} />
      ))}
    </>
  );
}
