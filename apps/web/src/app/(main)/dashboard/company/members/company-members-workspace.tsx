"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import type { OnboardingCopy } from "@/lib/i18n/onboarding-copy";
import { formatDate, postJson } from "@/lib/onboarding-client";

export type MemberRow = {
  account_id: string;
  label: string;
  email: string | null;
  status: string;
  capabilities: string[];
};
export type InvitationRow = {
  invitation_id: string;
  email: string;
  account_label: string;
  capabilities: string[];
  status: string;
  expires_at: string;
};

const fieldClass = "min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";

export function CompanyMembersWorkspace({
  locale,
  copy,
  members,
  invitations,
}: {
  locale: DashboardLocale;
  copy: OnboardingCopy;
  members: MemberRow[];
  invitations: InvitationRow[];
}) {
  const text = copy.members;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  function describeFailure(result: Exclude<Awaited<ReturnType<typeof postJson>>, { ok: true }>): string {
    if (result === "csrf-missing") return copy.common.csrfMissing;
    if (result.httpStatus === 401) return copy.common.sessionExpired;
    if (result.httpStatus === 403) return copy.common.denied;
    if (result.code === "EMAIL_IN_USE") return text.invite.emailInUse;
    if (result.httpStatus === 422) return copy.common.invalid;
    return copy.common.failed;
  }

  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const capabilities: string[] = [];
    if (form.get("administrator")) capabilities.push("COMPANY_ADMINISTRATOR");
    if (form.get("billing")) capabilities.push("COMPANY_BILLING_ADMINISTRATOR");
    setPending(true);
    setMessage(null);
    const result = await postJson("/api/company/invitations", {
      email,
      account_label: String(form.get("label") ?? "").trim(),
      capabilities,
    });
    setPending(false);
    if (typeof result !== "string" && result.ok) {
      setMessage({ kind: "ok", text: interpolate(text.invite.sent, { email }) });
      (event.target as HTMLFormElement).reset();
      router.refresh();
    } else setMessage({ kind: "error", text: describeFailure(result as never) });
  }

  async function command(invitationId: string, action: "resend" | "revoke") {
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result = await postJson(`/api/company/invitations/${invitationId}/${action}`);
    setPending(false);
    if (typeof result !== "string" && result.ok) {
      setMessage({ kind: "ok", text: action === "resend" ? text.invitations.resent : text.invitations.revoked });
      router.refresh();
    } else setMessage({ kind: "error", text: describeFailure(result as never) });
  }

  async function copyId(accountId: string) {
    try {
      await navigator.clipboard.writeText(accountId);
      setCopied(accountId);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="grid gap-6">
      {message ? (
        <p
          className="rounded-md border px-3 py-2 text-sm"
          role={message.kind === "ok" ? "status" : "alert"}
          aria-live="polite"
        >
          {message.text}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{text.invite.title}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={invite} className="grid gap-4">
            <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm">
                {text.invite.email}
                <input name="email" type="email" required dir="ltr" className={fieldClass} />
              </label>
              <label className="grid gap-1.5 text-sm">
                {text.invite.label}
                <input name="label" required maxLength={255} className={fieldClass} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input name="administrator" type="checkbox" />
                {text.invite.administrator}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input name="billing" type="checkbox" />
                {text.invite.billing}
              </label>
            </fieldset>
            <div>
              <Button type="submit" disabled={pending}>
                {pending ? copy.common.saving : text.invite.submit}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{text.people.title}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 overflow-x-auto">
          {members.length === 0 ? (
            <p className="text-muted-foreground text-sm">{text.people.empty}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-2 pe-4 text-start font-medium">{text.people.name}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.people.email}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.people.roles}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.people.status}</th>
                  <th className="py-2 text-start font-medium">{text.people.accountId}</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.account_id} className="border-b align-top">
                    <td className="py-3 pe-4 font-medium">{member.label}</td>
                    <td className="py-3 pe-4" dir="ltr">
                      {member.email ?? copy.common.none}
                    </td>
                    <td className="py-3 pe-4">
                      {member.capabilities.length === 0
                        ? copy.common.none
                        : member.capabilities
                            .map(
                              (capability) =>
                                text.capabilities[capability as keyof typeof text.capabilities] ?? capability,
                            )
                            .join(", ")}
                    </td>
                    <td className="py-3 pe-4">{member.status}</td>
                    <td className="py-3">
                      <div className="flex items-center gap-2">
                        <code className="text-xs" dir="ltr">
                          {member.account_id.slice(0, 8)}…
                        </code>
                        <Button type="button" variant="outline" size="sm" onClick={() => copyId(member.account_id)}>
                          {copied === member.account_id ? copy.common.copied : copy.common.copy}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-muted-foreground text-xs">{text.accessHint}</p>
          <div>
            <Link href="/dashboard/access" className="text-sm underline underline-offset-4">
              {text.accessLink}
            </Link>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{text.invitations.title}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {invitations.length === 0 ? (
            <p className="text-muted-foreground text-sm">{text.invitations.empty}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-2 pe-4 text-start font-medium">{text.invitations.email}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.invitations.label}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.invitations.status}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.invitations.expires}</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {invitations.map((invitation) => (
                  <tr key={invitation.invitation_id} className="border-b align-top">
                    <td className="py-3 pe-4" dir="ltr">
                      {invitation.email}
                    </td>
                    <td className="py-3 pe-4">{invitation.account_label}</td>
                    <td className="py-3 pe-4">
                      {text.invitations.statuses[invitation.status as keyof typeof text.invitations.statuses] ??
                        invitation.status}
                    </td>
                    <td className="py-3 pe-4">{formatDate(invitation.expires_at, locale)}</td>
                    <td className="py-3">
                      {invitation.status === "issued" ? (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={pending}
                            onClick={() => command(invitation.invitation_id, "resend")}
                          >
                            {text.invitations.resend}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={pending}
                            onClick={() => command(invitation.invitation_id, "revoke")}
                          >
                            {text.invitations.revoke}
                          </Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
