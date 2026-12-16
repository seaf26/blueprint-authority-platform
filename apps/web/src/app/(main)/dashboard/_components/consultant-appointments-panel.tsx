"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { OnboardingCopy } from "@/lib/i18n/onboarding-copy";
import { formatDate, postJson } from "@/lib/onboarding-client";

export type AppointmentRow = {
  appointment_id: string;
  consultant_company_id: string;
  consultant_company_label: string;
  status: string;
  effective_from: string;
  effective_until: string;
};
export type ConsultantCompany = { company_id: string; label: string };

/** Appoint or end the Design Consultant of a project or the Execution Consultant of a contract. */
export function ConsultantAppointmentsPanel({
  kind,
  targetId,
  locale,
  copy,
  appointments,
  companies,
  canManage = true,
}: {
  kind: "design" | "execution";
  targetId: string;
  locale: DashboardLocale;
  copy: OnboardingCopy;
  appointments: AppointmentRow[];
  companies: ConsultantCompany[];
  /** False when the viewer may only look (the owner CEO): no Appoint form, no End buttons. */
  canManage?: boolean;
}) {
  const text = copy.appointments;
  const heading = kind === "design" ? text.design : text.execution;
  const base =
    kind === "design"
      ? `/api/projects/${targetId}/design-appointments`
      : `/api/contracts/${targetId}/execution-appointments`;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function failure(result: Exclude<Awaited<ReturnType<typeof postJson>>, { ok: true }>): string {
    if (result === "csrf-missing") return copy.common.csrfMissing;
    if (result.httpStatus === 401) return copy.common.sessionExpired;
    if (result.httpStatus === 403) return copy.common.denied;
    if (result.code === "INVALID_COMPANY") return text.invalidCompany;
    if (result.code === "CONTRACT_CLOSED") return text.contractClosed;
    if (result.httpStatus === 422) return copy.common.invalid;
    return copy.common.failed;
  }

  async function appoint(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const companyId = String(new FormData(event.currentTarget).get("company") ?? "");
    setPending(true);
    setMessage(null);
    const result = await postJson(base, { consultant_company_id: companyId });
    setPending(false);
    if (typeof result !== "string" && result.ok) {
      setMessage({ ok: true, text: text.appointed });
      router.refresh();
    } else setMessage({ ok: false, text: failure(result as never) });
  }

  async function end(appointmentId: string) {
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result = await postJson(`${base}/${appointmentId}/end`);
    setPending(false);
    if (typeof result !== "string" && result.ok) {
      setMessage({ ok: true, text: text.ended });
      router.refresh();
    } else setMessage({ ok: false, text: failure(result as never) });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{heading.title}</CardTitle>
        <CardDescription>{heading.description}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {message ? (
          <p className="rounded-md border px-3 py-2 text-sm" role={message.ok ? "status" : "alert"} aria-live="polite">
            {message.text}
          </p>
        ) : null}
        {appointments.length === 0 ? (
          <p className="text-muted-foreground text-sm">{text.empty}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-2 pe-4 text-start font-medium">{text.company}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.status}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.from}</th>
                  <th className="py-2 pe-4 text-start font-medium">{text.until}</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {appointments.map((appointment) => (
                  <tr key={appointment.appointment_id} className="border-b">
                    <td className="py-3 pe-4 font-medium">{appointment.consultant_company_label}</td>
                    <td className="py-3 pe-4">
                      {text.statuses[appointment.status as keyof typeof text.statuses] ?? appointment.status}
                    </td>
                    <td className="py-3 pe-4">{formatDate(appointment.effective_from, locale)}</td>
                    <td className="py-3 pe-4">{formatDate(appointment.effective_until, locale)}</td>
                    <td className="py-3">
                      {canManage && appointment.status === "active" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={pending}
                          onClick={() => end(appointment.appointment_id)}
                        >
                          {text.end}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {canManage && companies.length === 0 ? (
          <p className="text-muted-foreground text-sm">{text.noCompanies}</p>
        ) : null}
        {canManage && companies.length > 0 ? (
          <form onSubmit={appoint} className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1.5 text-sm">
              {text.company}
              <select
                name="company"
                required
                defaultValue=""
                className="min-h-10 min-w-56 rounded-md border bg-background px-3 py-2 text-sm"
              >
                <option value="" disabled>
                  {text.choose}
                </option>
                {companies.map((company) => (
                  <option key={company.company_id} value={company.company_id}>
                    {company.label}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" disabled={pending}>
              {pending ? copy.common.saving : text.appoint}
            </Button>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
