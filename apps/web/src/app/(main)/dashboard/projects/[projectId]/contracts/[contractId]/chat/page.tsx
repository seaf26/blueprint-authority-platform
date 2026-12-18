import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { projectTimeZone } from "@/server/project-time-zone";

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
      {chat ? (
        <TeamChatWorkspace
          locale={locale}
          timeZone={timeZone}
          projectId={projectId}
          contractId={contractId}
          initial={chat}
          socket={teamChatSocket()}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              <h1>{copy.loadErrorTitle}</h1>
            </CardTitle>
            <CardDescription>{copy.loadErrorBody}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}

/** Instant team chat (owner request 18 Dec 2026): the public Reverb key, and an address only where it is not this site. */
function teamChatSocket(): { key: string; url: string | null } | null {
  const key = process.env.TEAM_CHAT_SOCKET_KEY?.trim();
  if (!key) return null;
  const url = process.env.TEAM_CHAT_SOCKET_URL?.trim();
  return { key, url: url ? url : null };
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
