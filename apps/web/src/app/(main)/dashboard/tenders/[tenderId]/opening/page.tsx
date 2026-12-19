import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { OpeningCountdown } from "@/components/tender/opening-countdown";
import { BlockerHelp } from "@/components/blocker-help";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale, type DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { tenderBlockerCopy, tenderOpeningBlocker } from "@/lib/i18n/tender-blocker-copy";
import { permittedProjectDetails, SESSION_COOKIE, tenderOpeningWorkspace } from "@/server/auth/bff";

import { TenderOpeningActions } from "./tender-opening-actions";
import { TenderOpeningConfiguration } from "./tender-opening-configuration";

function formatNumber(value: number, locale: DashboardLocale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(value);
}

function humanize(value: string) {
  return value.replaceAll("-", " ").replaceAll("_", " ");
}

export async function generateMetadata({ params }: { params: Promise<{ tenderId: string }> }): Promise<Metadata> {
  const [{ tenderId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (handle) {
    const result = await tenderOpeningWorkspace(handle, tenderId);
    if (result.status === "ready") {
      const project = await permittedProjectDetails(handle, result.workspace.projectId);
      if (project.status === "ready") locale = resolveDashboardLocale(project.project.settings.uiLocale ?? locale);
    }
  }
  return { title: dashboardMessages[locale].tenderOpeningWorkspace.metadataTitle };
}

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].tenderOpeningWorkspace;
  const { tenderId } = await params;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await tenderOpeningWorkspace(handle, tenderId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status !== "ready")
    return (
      <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl">
        <Card>
          <CardHeader>
            <CardTitle>{copy.unavailableTitle}</CardTitle>
            <CardDescription>{result.status === "denied" ? copy.denied : copy.loadFailed}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );

  const { workspace } = result;
  const projectResult = await permittedProjectDetails(handle, workspace.projectId);
  const projectLocale = projectResult.status === "ready"
    ? resolveDashboardLocale(projectResult.project.settings.uiLocale ?? locale)
    : locale;
  const projectTimeZone = projectResult.status === "ready" ? projectResult.project.settings.timezone ?? "UTC" : "UTC";
  copy = dashboardMessages[projectLocale].tenderOpeningWorkspace;
  const ownAppointment = workspace.configuration?.members.find(
    (member) => member.accountId === workspace.viewer.accountId,
  );
  const canCheckIn = Boolean(ownAppointment && !ownAppointment.checkedIn && workspace.readiness.timeReached);
  const checkInNotOpen = Boolean(ownAppointment && !ownAppointment.checkedIn && !workspace.readiness.timeReached);
  const canConfigure = workspace.viewer.roleReference === "owner-procurement-manager";
  const roleLabels: Record<string, string> = {
    "owner-tender-committee-chair": copy.role.chair,
    "owner-tender-committee-member": copy.role.member,
  };
  const counts = {
    present: formatNumber(workspace.attendance.presentCount, projectLocale),
    required: formatNumber(workspace.attendance.requiredCount ?? 0, projectLocale),
    minimum: formatNumber(workspace.configuration?.requiredAttendance ?? 0, projectLocale),
    members: formatNumber(workspace.configuration?.memberCount ?? 0, projectLocale),
  };

  return (
    <PageFrame locale={projectLocale}>
      <PageHeader locale={projectLocale} title={copy.title} description={copy.description} />
      {canConfigure ? <Link className="w-fit text-sm underline-offset-4 hover:underline" href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/evaluation/configure`}>{copy.evaluationSetupLink}</Link> : null}
      <Link className="w-fit text-sm underline-offset-4 hover:underline" href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/opening-session`}>{onboardingMessages[projectLocale].tenderAward.session.link}</Link>
      <Card id="opening-check-in">
        <CardHeader>
          <CardTitle>{copy.readiness}</CardTitle>
          <CardDescription>
            {workspace.configuration
              ? interpolate(copy.scheduledFor, { date: formatProjectDateTime(workspace.configuration.openingAt, projectLocale, projectTimeZone) })
              : copy.noConfiguration}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {workspace.configuration && workspace.readiness.blockers.includes("scheduled-time-not-reached") ? (
            <OpeningCountdown locale={projectLocale} opensAt={workspace.configuration.openingAt} />
          ) : null}
          {workspace.configuration ? (
            <p className="text-sm">
              {interpolate(copy.attendance, { present: counts.present, required: counts.required })} · {" "}
              {interpolate(copy.chair, {
                name:
                  workspace.configuration.members.find(
                    (member) => member.accountId === workspace.configuration?.chairAccountId,
                  )?.label ?? copy.notFound,
              })}
            </p>
          ) : null}
          {/* Owner decision 17 Dec 2026: each blocker says why, links to the fix, or names who can fix it. Passive list: nobody is told from here. */}
          <BlockerHelp
            projectId={workspace.projectId}
            title={tenderBlockerCopy[projectLocale].opening.title}
            blockers={workspace.readiness.blockers
              // The financial-file protection key is checked where bids are really opened (the opening session), not here.
              .filter((blocker) => blocker !== "financial-envelope-protection-unvalidated")
              .map((blocker) =>
                tenderOpeningBlocker(blocker, {
                  locale: projectLocale,
                  tenderId,
                  openingAt: workspace.configuration
                    ? formatProjectDateTime(workspace.configuration.openingAt, projectLocale, projectTimeZone)
                    : null,
                  present: workspace.configuration ? counts.present : null,
                  required: workspace.configuration ? counts.required : null,
                  canConfigure,
                  fallback: copy.blocker[blocker as keyof typeof copy.blocker] ?? (humanize(blocker) || copy.unknownBlocker),
                }),
              )}
          />
          {canCheckIn ? <TenderOpeningActions tenderId={tenderId} locale={projectLocale} copy={copy.actions} /> : null}
          {checkInNotOpen ? <p className="text-muted-foreground text-sm" role="status">{copy.checkInOpensAt}</p> : null}
        </CardContent>
      </Card>
      {canConfigure ? (
        <Card id="opening-configuration">
          <CardContent className="pt-6">
            <TenderOpeningConfiguration
              tenderId={tenderId}
              locale={projectLocale}
              copy={copy.configuration}
              timeZone={projectTimeZone}
              expectedVersion={workspace.configuration?.version ?? 0}
              candidates={workspace.eligibleMembers}
              initialMemberIds={workspace.configuration?.members.map((member) => member.accountId) ?? []}
              initialChairId={workspace.configuration?.chairAccountId ?? ""}
              initialOpeningAt={workspace.configuration?.openingAt ?? null}
              initialRequiredAttendance={workspace.configuration?.requiredAttendance ?? 1}
            />
          </CardContent>
        </Card>
      ) : null}
      {workspace.configuration ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.appointedCommittee}</CardTitle>
            <CardDescription>
              {interpolate(copy.minimumAttendance, { required: counts.minimum, members: counts.members })}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {workspace.configuration.members.map((member) => (
              <div
                key={member.accountId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
              >
                <div>
                  <p className="font-medium" dir="auto">{member.label}</p>
                  <p className="text-muted-foreground">
                    {roleLabels[member.roleReference] ?? `${humanize(member.roleReference)} · ${copy.role.fallback}`}
                  </p>
                </div>
                <p className="text-muted-foreground">
                  {member.checkedIn
                    ? interpolate(copy.checkedIn, {
                        date: member.checkedInAt ? formatProjectDateTime(member.checkedInAt, projectLocale, projectTimeZone) : "",
                      })
                    : copy.notCheckedIn}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>{copy.officialUnavailable}</CardTitle>
          <CardDescription>{copy.officialUnavailableDescription}</CardDescription>
        </CardHeader>
      </Card>
    </PageFrame>
  );
}
