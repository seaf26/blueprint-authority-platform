import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { projectTimeZone } from "@/server/project-time-zone";

import { WorkspaceHeader } from "../../../../../_components/workspace-header";
import { parseTeamChat } from "./team-chat-records.mjs";
import { TeamChatWorkspace } from "./team-chat-workspace";

type Props = { params: Promise<{ projectId: string; contractId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const fallback = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const locale = UUID.test(projectId)
    ? await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, fallback)
    : fallback;
  const copy = dashboardMessages[locale].teamChat;
  return { title: copy.metadataTitle, description: copy.metadataDescription };
}

/** Stitch W-09: the contract's optional team chat, from real messages only. */
export default async function Page({ params }: Props) {
  const { projectId, contractId } = await params;
  const cookieStore = await cookies();
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (!UUID.test(projectId) || !UUID.test(contractId)) return <Unavailable locale={locale} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const [project, result] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/team-chat?seen=1`),
  ]);
  if (project.status === "unauthenticated" || result.status === "unauthenticated") redirect("/auth/v2/login");
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = await projectTimeZone(
    handle,
    projectId,
    project.status === "ready" ? project.project.settings.timezone : null,
  );
  if (result.status === "failed" && result.httpStatus === 404) return <Unavailable locale={locale} />;
  const chat = result.status === "ok" ? parseTeamChat(result.data) : null;
  // The chat must belong to the project in the address; otherwise record links would point at the wrong pages.
  if (chat && (chat.contractId !== contractId || chat.projectId !== projectId)) return <Unavailable locale={locale} />;

  const copy = dashboardMessages[locale].teamChat;
  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader
        locale={locale}
        eyebrow={interpolate(copy.eyebrow, { ref: contractId.slice(0, 8) })}
        title={copy.title}
        description={copy.description}
        action={
          <Button asChild variant="outline">
            <Link
              href={`/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}`}
            >
              {copy.backToContract}
            </Link>
          </Button>
        }
      />

      <p className="border-foreground/40 rounded-md border px-4 py-3 text-sm leading-6" role="note">
        <span className="font-semibold">{copy.noticeTitle}</span> {copy.noticeBody}
      </p>

      {chat ? (
        <TeamChatWorkspace
          locale={locale}
          timeZone={timeZone}
          projectId={projectId}
          contractId={contractId}
          initial={chat}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.loadErrorTitle}</CardTitle>
            <CardDescription>{copy.loadErrorBody}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}

function Unavailable({ locale }: { locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].teamChat;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailableTitle}</CardTitle>
        <CardDescription>{copy.unavailableBody}</CardDescription>
      </CardHeader>
    </Card>
  );
}
