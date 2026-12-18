"use client";

import { useCallback, useEffect, useState } from "react";

import { CompanyPicker, type ContractorCompany, loadContractorCompanies } from "@/components/tender/company-picker";
import { OutsideInviteeRows, readyInvitees } from "@/components/tender/outside-invitee-rows";
import type { OutsideInvitee } from "@/components/tender/outside-invitees";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { tenderAccessCopy } from "@/lib/i18n/tender-access-copy";

type Access = {
  visibility: "public" | "invited";
  canInvite: boolean;
  prequalificationClosesAt: string | null;
  invitations: {
    companyId: string;
    label: string;
    invitedAt: string;
    invitedBy: string | null;
    registered: boolean;
    email?: string | null;
    accountCreated?: boolean;
  }[];
};

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  return cookie ? decodeURIComponent(cookie.slice("blueprint-csrf=".length)) : null;
}

/** Spec 360: who may see the tender; on an invite-only one, the invited companies and "Invite more". */
export function TenderAccessCard({
  projectId,
  tenderId,
  locale,
  timeZone,
}: {
  projectId: string;
  tenderId: string;
  locale: DashboardLocale;
  timeZone: string;
}) {
  const words = tenderAccessCopy[locale];
  const base = `/api/projects/${encodeURIComponent(projectId)}/tenders/${encodeURIComponent(tenderId)}`;
  const [access, setAccess] = useState<Access | null>(null);
  const [picking, setPicking] = useState(false);
  const [companies, setCompanies] = useState<ContractorCompany[] | null | "failed">(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [outside, setOutside] = useState<OutsideInvitee[]>([]);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const read = useCallback(async () => {
    try {
      const response = await fetch(`${base}/access`, { credentials: "same-origin", cache: "no-store" });
      const body = await response.json();
      // Not the publisher, or an older server: show nothing.
      if (response.ok && body?.data && Array.isArray(body.data.invitations)) setAccess(body.data as Access);
    } catch {
      /* nothing to show */
    }
  }, [base]);

  useEffect(() => {
    void read();
  }, [read]);

  useEffect(() => {
    if (!picking || companies !== null) return;
    void loadContractorCompanies().then(setCompanies);
  }, [picking, companies]);

  if (access === null) return null;
  const date = (value: string) => formatProjectDateTime(value, locale, timeZone);

  if (access.visibility === "public") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{words.title}</CardTitle>
          <CardDescription>{words.cardPublic}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  async function invite() {
    const csrf = csrfToken();
    const invitees = readyInvitees(outside);
    if (invitees === null) {
      setMessage(words.outsideBad);
      return;
    }
    if (!csrf || (picked.length === 0 && invitees.length === 0)) return;
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(`${base}/invitations`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ companyIds: picked, invitees, message: note.trim() === "" ? null : note.trim() }),
      });
      const body = await response.json().catch(() => null);
      if (response.ok && body?.data) {
        setAccess(body.data as Access);
        setPicked([]);
        setOutside([]);
        setNote("");
        setPicking(false);
        setMessage(words.invited);
      } else if (body?.code === "EMAIL_IN_USE") {
        setMessage(words.emailInUse);
      } else if (body?.code === "INVITATIONS_CLOSED") {
        setMessage(words.invitationsClosed);
        void read();
      } else {
        setMessage(words.inviteFailed);
      }
    } catch {
      setMessage(words.inviteFailed);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {words.cardTitle} ({access.invitations.length})
        </CardTitle>
        <CardDescription>
          {access.canInvite
            ? interpolate(words.cardHelp, {
                date: access.prequalificationClosesAt ? date(access.prequalificationClosesAt) : "—",
              })
            : words.cardClosed}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <ul className="grid gap-2 sm:grid-cols-2">
          {access.invitations.map((item) => (
            <li key={item.companyId} className="rounded-lg border p-3">
              <p className="font-medium">
                <bdi dir="auto">{item.label}</bdi>
              </p>
              <p className="text-muted-foreground text-sm">
                {interpolate(words.invitedOn, { date: date(item.invitedAt), name: item.invitedBy ?? "—" })}
              </p>
              <p
                className={`mt-1 text-sm ${item.registered ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}
              >
                {item.registered ? words.registered : words.notRegistered}
              </p>
              {item.email ? (
                <p className="text-muted-foreground text-xs">
                  {item.accountCreated ? words.emailedNew : words.emailedExisting}: <bdi dir="ltr">{item.email}</bdi>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
        {access.canInvite && !picking ? (
          <div>
            <Button type="button" variant="outline" onClick={() => setPicking(true)}>
              {words.inviteMore}
            </Button>
          </div>
        ) : null}
        {access.canInvite && picking ? (
          <div className="grid gap-3">
            <p className="text-muted-foreground text-sm">{words.pickHelp}</p>
            <CompanyPicker
              companies={companies}
              picked={picked}
              onChange={setPicked}
              words={words}
              exclude={access.invitations.map((item) => item.companyId)}
            />
            <OutsideInviteeRows
              rows={outside}
              message={note}
              onChange={(rows, text) => {
                setOutside(rows);
                setNote(text);
              }}
              words={words}
              idPrefix="tender-invite-more"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={pending || picked.length + (readyInvitees(outside) ?? []).length === 0}
                onClick={invite}
              >
                {interpolate(words.inviteButton, { n: picked.length + (readyInvitees(outside) ?? []).length })}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setPicking(false)}>
                {words.cancel}
              </Button>
            </div>
          </div>
        ) : null}
        {message ? (
          <p className="text-sm" role="status">
            {message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
