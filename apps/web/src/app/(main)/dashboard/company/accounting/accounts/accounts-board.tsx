"use client";

import { useState } from "react";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { type Account, nameOf, type Overview, PROJECT_LINES } from "@/lib/company/accounting";
import { accountingCopy, put } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { box, Check, Field, FormButtons, NoteLine, TextInput, tall, useAccountingSend } from "../accounting-parts";

const GROUPS = ["own", "owe", "income", "cost"] as const;

function AccountForm({
  locale,
  account,
  onDone,
}: {
  locale: DashboardLocale;
  account: Account | null;
  onDone: () => void;
}) {
  const { copy, busy, note, send } = useAccountingSend(locale);
  const [nameAr, setNameAr] = useState(account?.nameAr ?? "");
  const [nameEn, setNameEn] = useState(account?.nameEn ?? "");
  const [code, setCode] = useState(account?.code ?? "");
  const [costLine, setCostLine] = useState<string | null>(account ? account.costLine : "materials");
  const [active, setActive] = useState(account?.active ?? true);

  async function submit() {
    const sent = await send(account ? `/accounts/${account.id}` : "/accounts", account ? "PUT" : "POST", {
      nameAr: nameAr.trim() || null,
      nameEn: nameEn.trim() || null,
      code: code.trim() || null,
      costLine,
      active,
      recordVersion: account?.recordVersion ?? 0,
    });
    if (sent.status === "saved") onDone();
  }

  const names = [
    <Field key="ar" label={copy.accounts.nameAr}>
      <TextInput value={nameAr} max={160} dir="rtl" required={!nameEn.trim()} onChange={setNameAr} />
    </Field>,
    <Field key="en" label={copy.accounts.nameEn}>
      <TextInput value={nameEn} max={160} dir="ltr" required={!nameAr.trim()} onChange={setNameEn} />
    </Field>,
  ];
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={copy.accounts.code}>
          <TextInput value={code} max={40} dir="ltr" onChange={setCode} />
        </Field>
        {locale === "ar" ? names : names.toReversed()}
        {account ? null : (
          <Field label={copy.accounts.costLine}>
            <select className={box} value={costLine ?? ""} onChange={(event) => setCostLine(event.target.value)}>
              {[...PROJECT_LINES, "office"].map((line) => (
                <option key={line} value={line}>
                  {copy.lines[line]}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {/* The accounts the app itself writes to stay in use. */}
      {account && account.key === null ? (
        <Check label={copy.accounts.active} checked={active} onChange={setActive} />
      ) : null}
      <NoteLine note={note} />
      <FormButtons copy={copy} busy={busy} onCancel={onDone} />
    </form>
  );
}

/** All codes in one form. Each changed account is saved in turn; what was saved stays saved if one is refused. */
function CodesForm({ locale, accounts, onDone }: { locale: DashboardLocale; accounts: Account[]; onDone: () => void }) {
  const { copy, busy, note, send, refresh } = useAccountingSend(locale);
  const [codes, setCodes] = useState<Record<string, string>>({});

  async function submit() {
    const changed = accounts.filter((one) => codes[one.id] !== undefined && codes[one.id].trim() !== (one.code ?? ""));
    for (const one of changed) {
      const { nameAr, nameEn, costLine, active, recordVersion } = one;
      const code = codes[one.id].trim() || null;
      const body = { nameAr, nameEn, code, costLine, active, recordVersion };
      const sent = await send(`/accounts/${one.id}`, "PUT", body, { more: true });
      if (sent.status !== "saved") return refresh();
    }
    refresh();
    onDone();
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="text-muted-foreground text-sm">{copy.accounts.codesHelp}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {accounts.map((one) => (
          <Field key={one.id} label={nameOf(one, locale)}>
            <TextInput
              value={codes[one.id] ?? one.code ?? ""}
              max={40}
              dir="ltr"
              onChange={(code) => setCodes((before) => ({ ...before, [one.id]: code }))}
            />
          </Field>
        ))}
      </div>
      <NoteLine note={note} />
      <FormButtons copy={copy} busy={busy} onCancel={onDone} />
    </form>
  );
}

export function AccountsBoard({ locale, data }: { locale: DashboardLocale; data: Overview }) {
  const copy = accountingCopy[locale];
  const { busy, note, send } = useAccountingSend(locale);
  // "new", "codes", an account's id, or nothing open.
  const [editing, setEditing] = useState<string | null>(null);
  const settings = data.settings;
  if (!data.started) return <EmptyState title={copy.notStarted} description={copy.notStartedHelp} />;
  if (!settings) return <EmptyState title={copy.noAccess} description={copy.noAccessHelp} />;
  return (
    <>
      <PageSection title={copy.accounts.listTitle}>
        <div className="flex flex-col gap-3 text-sm">
          <div>
            <StatusBadge status={settings.listApproved ? "approved" : "in-review"} locale={locale}>
              {settings.listApproved
                ? put(copy.accounts.approved, { name: settings.listApprovedBy ?? "" })
                : copy.accounts.notApproved}
            </StatusBadge>
          </div>
          <p className="border-warning bg-warning-bg rounded-md border-s-4 p-3">{copy.accounts.starting}</p>
          <p className="text-muted-foreground">{copy.accounts.changesNeed}</p>
          {settings.canApproveList ? (
            <div>
              <Button
                className={tall}
                disabled={busy}
                onClick={() => void send("/accounts/approve", "POST", { listVersion: settings.listVersion })}
              >
                {busy ? copy.saving : copy.accounts.approveList}
              </Button>
            </div>
          ) : null}
          {data.can.keep && editing !== "codes" ? (
            <div>
              <Button className={tall} onClick={() => setEditing("codes")}>
                {copy.accounts.writeCodes}
              </Button>
            </div>
          ) : null}
          {editing === "codes" ? (
            <CodesForm
              locale={locale}
              accounts={data.accounts.filter((account) => account.active)}
              onDone={() => setEditing(null)}
            />
          ) : null}
          <NoteLine note={note} />
        </div>
      </PageSection>
      {GROUPS.map((group) => (
        <PageSection key={group} title={copy.accounts.groups[group]}>
          <ul className="divide-y">
            {data.accounts
              .filter((account) => account.group === group)
              .map((account) => (
                <li key={account.id} className="py-2">
                  {editing === account.id ? (
                    <AccountForm locale={locale} account={account} onDone={() => setEditing(null)} />
                  ) : (
                    <div className="flex min-h-11 items-center gap-3 text-sm">
                      <span
                        className={`w-20 shrink-0 tabular-nums ${account.code ? "font-medium" : "text-muted-foreground"}`}
                      >
                        <bdi>{account.code ?? copy.accounts.noCode}</bdi>
                      </span>
                      <span className="min-w-0 flex-1">
                        {nameOf(account, locale)}
                        {account.costLine && account.key === null ? (
                          <span className="text-muted-foreground"> · {copy.lines[account.costLine]}</span>
                        ) : null}
                        {account.active ? null : <span className="text-muted-foreground"> · {copy.accounts.off}</span>}
                      </span>
                      {data.can.keep ? (
                        <Button
                          variant="ghost"
                          className={tall}
                          aria-label={`${copy.change}: ${nameOf(account, locale)}`}
                          onClick={() => setEditing(account.id)}
                        >
                          {copy.change}
                        </Button>
                      ) : null}
                    </div>
                  )}
                </li>
              ))}
          </ul>
          {group === "cost" && data.can.keep ? (
            <div className="mt-4">
              {editing === "new" ? (
                <AccountForm locale={locale} account={null} onDone={() => setEditing(null)} />
              ) : (
                <Button variant="outline" className={tall} onClick={() => setEditing("new")}>
                  {copy.accounts.add}
                </Button>
              )}
            </div>
          ) : null}
        </PageSection>
      ))}
    </>
  );
}
