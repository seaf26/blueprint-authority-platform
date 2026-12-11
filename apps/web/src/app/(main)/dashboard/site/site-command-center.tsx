"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";
import { useCanOpenSiteInspections } from "@/app/(main)/dashboard/_components/viewer-access";
import { useSearchParams } from "next/navigation";

import { Fold } from "@/components/app/fold";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDate, formatProjectDateTime } from "@/lib/i18n/project-date";
import { keepSiteList, readSiteList } from "@/lib/offline/client";
import { parseSiteNotificationInbox } from "@/lib/site-notification-inbox.mjs";

import { WorkspaceHeader } from "../_components/workspace-header";
import { deriveSiteCommandCenter } from "./site-command-center-model.mjs";
import { localizeSystemNoticeTitle } from "./site-notification-title-model.mjs";
import { siteOutboxCopy } from "./site-outbox-copy";
import { SiteSystemOutageForm } from "./site-system-outage-form";
import { ProjectNotificationsPanel } from "../projects/[projectId]/project-notifications-panel";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function csrfToken(): string | null {
  const value = document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1];
  if (!value) return null;
  try { return decodeURIComponent(value); } catch { return null; }
}
type Queue<T> = {
  status: "loading" | "ready" | "inaccessible" | "unavailable";
  items: T[];
  serverTime?: string | null;
  serverClockMonotonicMilliseconds?: number | null;
  /** Spec 347: set when the items are the copy kept on this phone (no signal); no server clock then. */
  keptAt?: string | null;
};
type Inspection = {
  id: string;
  state: string;
  activity: string;
  due_at: string | null;
  adjusted_due_at?: string | null;
};
type Rfi = { id: string; subject: string; submittedAt?: string };
type Ncr = {
  ref: { recordId: string };
  state: string;
  severity: string;
  description: string;
  discipline: string;
  deadlineAt: string;
};
type Drawing = { ref: { recordId: string }; drawingNumber: string; title: string; discipline: string };
type Report = { ref: { recordId: string; businessVersion: number }; reportDate: string; submittedAt: string };
type MeetingAction = {
  ref: { recordId: string; businessVersion: number };
  title: string;
  state: string;
  dueDate: string;
  ownerAccountId: string;
};
type MeetingSummary = {
  ref: { recordId: string; businessVersion: number };
  meetingType: string;
  meetingDate: string;
  openActions: MeetingAction[];
};
type MeetingDetail = MeetingSummary & { actions?: MeetingAction[] };
type DrawingReturn = {
  parentReviewRef: { recordId: string };
  title: string;
  drawingNumber: string;
  decision: string;
};
type ContractorInspection = {
  ref: { recordId: string };
  activity: string;
  state: string;
  submittedAt?: string | null;
  correctionFollowUp?: { state: string };
  gradeOutcome?: { grade: string };
};
type Summary = {
  overdueInspections: Inspection[];
  rfis: (Rfi & { queue: "routing" | "response" })[];
  ncrs: Ncr[];
  drawings: Drawing[];
  reports: Report[];
  pendingActions: (MeetingAction & { meeting: MeetingSummary })[];
};
type SiteNotification = {
  id: string;
  category: "assigned" | "returned" | "approved" | "overdue";
  title: string;
  systemNoticeCode: string | null;
  targetPath: string;
  readAt: string | null;
  occurredAt: string;
};
type NotificationInbox = {
  status: "loading" | "ready" | "unavailable" | "inaccessible";
  items: SiteNotification[];
  unreadCount: number;
  mutedCategories: SiteNotification["category"][];
};
type CenterData = {
  serverTime: string | null;
  serverClockMonotonicMilliseconds: number | null;
  inspections: Queue<Inspection>;
  routingRfis: Queue<Rfi>;
  responseRfis: Queue<Rfi>;
  ncrs: Queue<Ncr>;
  drawings: Queue<Drawing>;
  reports: Queue<Report>;
  meetingDetails: Queue<MeetingDetail>;
  drawingReturns: Queue<DrawingReturn>;
  myInspections: Queue<ContractorInspection>;
};
type QueueName = keyof Omit<CenterData, "serverTime" | "serverClockMonotonicMilliseconds" | "drawingReturns" | "myInspections">;
const initialQueue = <T,>(): Queue<T> => ({ status: "loading", items: [], serverTime: null });

// Owner decision 9 Dec 2026: only the lists a site engineer needs on site are kept on the phone.
const PHONE_LISTS = [/\/site-inspections$/, /\/site-my-inspection-requests$/, /\/site-ncrs$/];
const keepsOnPhone = (path: string) => PHONE_LISTS.some((pattern) => pattern.test(path));

async function phoneCopy<T>(path: string): Promise<Queue<T>> {
  const kept = keepsOnPhone(path) ? await readSiteList<T[]>(`queue:${path}`) : null;
  if (!kept || !Array.isArray(kept.value)) return { status: "unavailable", items: [] };
  return { status: "ready", items: kept.value, serverTime: null, serverClockMonotonicMilliseconds: null, keptAt: kept.savedAt };
}

async function readQueue<T>(path: string): Promise<Queue<T>> {
  try {
    const response = await fetch(path, { cache: "no-store" });
    if (response.status === 401 || response.status === 403 || response.status === 404)
      return { status: "inaccessible", items: [] };
    const result = await response.json().catch(() => null);
    let queueItems = Array.isArray(result?.items) ? result.items : null;
    if (!queueItems && Array.isArray(result?.resubmissionOptions)) queueItems = result.resubmissionOptions;
    if (!response.ok || result?.status !== "ready" || !queueItems) return { status: "unavailable", items: [] };
    const serverTime = typeof result?.serverTime === "string" && Number.isFinite(Date.parse(result.serverTime))
      ? result.serverTime
      : null;
    if (keepsOnPhone(path)) void keepSiteList(`queue:${path}`, queueItems);
    return {
      status: "ready",
      items: queueItems as T[],
      serverTime,
      serverClockMonotonicMilliseconds: serverTime === null ? null : performance.now(),
    };
  } catch {
    return phoneCopy<T>(path);
  }
}

async function readAllNcrPages(path: string): Promise<Queue<Ncr>> {
  const items: Ncr[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | null = null;
  do {
    try {
      const query: string = cursor === null ? "" : `?${new URLSearchParams({ cursor }).toString()}`;
      const response: Response = await fetch(`${path}${query}`, { cache: "no-store" });
      if (response.status === 401 || response.status === 403 || response.status === 404)
        return { status: "inaccessible", items: [] };
      const result: { status?: unknown; items?: unknown; nextCursor?: string | null } | null = await response.json().catch(() => null);
      if (!response.ok || result?.status !== "ready" || !Array.isArray(result.items) ||
        (result.nextCursor !== null && typeof result.nextCursor !== "string")) return { status: "unavailable", items: [] };
      items.push(...result.items as Ncr[]);
      cursor = result.nextCursor ?? null;
      if (cursor !== null && (seenCursors.has(cursor) || !cursor)) return { status: "unavailable", items: [] };
      if (cursor !== null) seenCursors.add(cursor);
    } catch {
      return phoneCopy<Ncr>(path);
    }
  } while (cursor !== null);

  void keepSiteList(`queue:${path}`, items);
  return { status: "ready", items };
}

export function SiteCommandCenter({
  locale,
  timeZone,
  children,
}: {
  locale: DashboardLocale;
  timeZone: string;
  /** Shown under the waiting work and before the notices (the Owner inspection record). */
  children?: ReactNode;
}) {
  const canOpenInspections = useCanOpenSiteInspections();
  const search = useSearchParams();
  const contractId = search.get("contractId") ?? "";
  const projectId = search.get("projectId") ?? "";
  const copy = dashboardMessages[locale].siteCommandCenter;
  const formatCount = (count: number) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(count);
  const systemNoticeTitles: Record<string, string> = {
    "site-grade-outcome-recorded": copy.siteGradeOutcomeNoticeTitle,
    "site-inspection-sla-breach-recorded": copy.siteInspectionSlaBreachNoticeTitle,
    "grade-dispute-decision-recorded": copy.gradeDisputeNoticeTitle,
    "grade-d-ncr-recorded": copy.gradeDNcrNoticeTitle,
    "grade-d-ncr-response-submitted": copy.gradeDNcrResponseNoticeTitle,
    "grade-d-ncr-closed": copy.gradeDNcrClosedNoticeTitle,
    "grade-d-ncr-instructions-ready": copy.gradeDNcrInstructionsNoticeTitle,
    "manual-ncr-response-submitted": copy.manualNcrResponseNoticeTitle,
    "manual-ncr-response-reviewed": copy.manualNcrResponseReviewedNoticeTitle,
    "rfi-response-issued": copy.rfiResponseNoticeTitle,
    "meeting-action-completed": copy.meetingActionCompletedNoticeTitle,
    "site-team-change-approved": copy.siteTeamChangeApprovedNoticeTitle,
    "site-team-change-rejected": copy.siteTeamChangeRejectedNoticeTitle,
    "shop-drawing-first-rejection-warning": copy.shopDrawingFirstRejectionWarningTitle,
    "shop-drawing-second-rejection-warning": copy.shopDrawingSecondRejectionWarningTitle,
    "shop-drawing-third-rejection-escalation": copy.shopDrawingThirdRejectionEscalationTitle,
  };
  const [data, setData] = useState<CenterData>({
    serverTime: null,
    serverClockMonotonicMilliseconds: null,
    inspections: initialQueue(),
    routingRfis: initialQueue(),
    responseRfis: initialQueue(),
    ncrs: initialQueue(),
    drawings: initialQueue(),
    reports: initialQueue(),
    meetingDetails: initialQueue(),
    drawingReturns: initialQueue(),
    myInspections: initialQueue(),
  });
  // Spec 347: the oldest phone copy shown, when any list could not reach the server.
  const phoneKeptAt =
    [data.inspections, data.ncrs, data.myInspections]
      .map((queue) => queue.keptAt)
      .filter((value): value is string => typeof value === "string")
      .sort()[0] ?? null;
  const [refreshing, setRefreshing] = useState(false);
  const [serverClock, setServerClock] = useState<{ epochMilliseconds: number; monotonicMilliseconds: number } | null>(null);
  const [clockPulse, setClockPulse] = useState(0);
  const [inbox, setInbox] = useState<NotificationInbox>({
    status: "loading",
    items: [],
    unreadCount: 0,
    mutedCategories: [],
  });
  const [notificationCategory, setNotificationCategory] = useState<"all" | SiteNotification["category"]>("all");
  const [notificationPreferencesSaving, setNotificationPreferencesSaving] = useState(false);
  const [notificationStream, setNotificationStream] = useState<"connecting" | "connected" | "reconnecting" | "inaccessible">("connecting");
  const notificationStreamCopy = {
    connecting: copy.notificationStreamConnecting,
    connected: copy.notificationStreamConnected,
    reconnecting: copy.notificationStreamReconnecting,
    inaccessible: copy.notificationStreamInaccessible,
  }[notificationStream];
  const requestId = useRef(0);
  const inboxRequestId = useRef(0);
  const inboxScopeRef = useRef(contractId);
  inboxScopeRef.current = contractId;
  const validContext = UUID.test(contractId) && UUID.test(projectId);
  const serverNow = serverClock === null || Date.parse(data.serverTime ?? "") !== serverClock.epochMilliseconds
    ? null
    : serverClock.epochMilliseconds + Math.max(0, performance.now() - serverClock.monotonicMilliseconds);
  const summary = useMemo(() => deriveSiteCommandCenter(data, serverNow), [data, serverNow]);

  useEffect(() => {
    const timestamp = Date.parse(data.serverTime ?? "");
    const monotonicMilliseconds = data.serverClockMonotonicMilliseconds;
    setServerClock(Number.isFinite(timestamp) && typeof monotonicMilliseconds === "number" && Number.isFinite(monotonicMilliseconds)
      ? { epochMilliseconds: timestamp, monotonicMilliseconds }
      : null);
  }, [data.serverClockMonotonicMilliseconds, data.serverTime]);

  useEffect(() => {
    const interval = window.setInterval(() => setClockPulse((current) => current + 1), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const refreshInbox = useCallback(async () => {
    const inboxScope = contractId;
    if (!UUID.test(inboxScope) || inboxScope !== inboxScopeRef.current) return;
    const currentInboxRequest = ++inboxRequestId.current;
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(inboxScope)}/site-notifications`, {
        cache: "no-store",
      });
      const payload = await response.json().catch(() => null);
      const parsedInbox = parseSiteNotificationInbox(payload);
      if (currentInboxRequest !== inboxRequestId.current || inboxScope !== inboxScopeRef.current) return;
      if (
        !response.ok ||
        payload?.status !== "ready" ||
        !parsedInbox
      ) {
        if (response.status === 401 || response.status === 404 || response.status === 403) {
          setNotificationStream("inaccessible");
          setInbox((current) => ({
            ...current,
            status: "inaccessible",
            items: [],
            unreadCount: 0,
          }));
          return;
        }
        setInbox((current) => ({
          ...current,
          status: "unavailable",
        }));
        return;
      }
      setInbox({
        status: "ready",
        ...parsedInbox,
      });
    } catch {
      if (currentInboxRequest !== inboxRequestId.current || inboxScope !== inboxScopeRef.current) return;
      setInbox((current) => ({ ...current, status: "unavailable" }));
    }
  }, [contractId]);

  const reconcileNotificationMutation = (request: Promise<Response>) => {
    void request
      .then((response) => {
        if (!response.ok) void refreshInbox();
      })
      .catch(() => void refreshInbox());
  };

  const saveNotificationPreferences = async (mutedCategories: SiteNotification["category"][]) => {
    const csrf = csrfToken();
    if (!csrf || notificationPreferencesSaving) return;

    setNotificationPreferencesSaving(true);
    try {
      await fetch(`/api/contracts/${encodeURIComponent(contractId)}/notification-preferences`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ mutedCategories }),
      });
      await refreshInbox();
    } catch {
      await refreshInbox();
    } finally {
      setNotificationPreferencesSaving(false);
    }
  };

  useEffect(() => {
    const inboxScope = contractId;
    inboxRequestId.current += 1;
    setInbox({ status: "loading", items: [], unreadCount: 0, mutedCategories: [] });
    setNotificationStream("connecting");
    void refreshInbox();
    const stream = new EventSource(`/api/contracts/${encodeURIComponent(contractId)}/site-notifications/stream`);
    stream.onopen = () => {
      if (inboxScope === inboxScopeRef.current) setNotificationStream("connected");
    };
    stream.onerror = () => {
      if (inboxScope === inboxScopeRef.current) setNotificationStream("reconnecting");
    };
    stream.addEventListener("inbox", (event) => {
      if (inboxScope !== inboxScopeRef.current) return;
      try {
        const inbox = parseSiteNotificationInbox(JSON.parse(event.data));
        if (inbox) setInbox({ status: "ready", ...inbox });
      } catch {
        // A malformed event is discarded; EventSource remains connected for the next authorized snapshot.
      }
    });
    stream.addEventListener("access-revoked", () => {
      stream.close();
      if (inboxScope !== inboxScopeRef.current) return;
      setNotificationStream("inaccessible");
      setInbox((current) => ({ ...current, status: "inaccessible", items: [], unreadCount: 0 }));
    });
    return () => {
      inboxRequestId.current += 1;
      stream.close();
    };
  }, [contractId, refreshInbox]);

  const load = useCallback(async () => {
    if (!UUID.test(contractId) || !UUID.test(projectId)) return;
    const currentRequest = ++requestId.current;
    setRefreshing(true);
    setData({
      serverTime: null,
      serverClockMonotonicMilliseconds: null,
      inspections: initialQueue(),
      routingRfis: initialQueue(),
      responseRfis: initialQueue(),
      ncrs: initialQueue(),
      drawings: initialQueue(),
      reports: initialQueue(),
      meetingDetails: initialQueue(),
      drawingReturns: initialQueue(),
      myInspections: initialQueue(),
    });
    const base = `/api/contracts/${encodeURIComponent(contractId)}`;
    const [inspections, routingRfis, responseRfis, ncrs, drawings, reports, minutes, drawingOptions, myInspections] =
      await Promise.all([
        readQueue<Inspection>(`${base}/site-inspections`),
        readQueue<Rfi>(`${base}/site-rfi-routing-options`),
        readQueue<Rfi>(`${base}/site-rfi-response-options`),
        readAllNcrPages(`${base}/site-ncrs`),
        readQueue<Drawing>(`${base}/site-contractor-drawings/review-queue`),
        readQueue<Report>(`${base}/daily-reports`),
        readQueue<MeetingSummary>(`${base}/site-meeting-minutes/history`),
        readQueue<DrawingReturn>(`${base}/site-contractor-drawing-options`),
        readQueue<ContractorInspection>(`${base}/site-my-inspection-requests`),
      ]);

    const meetingDetails: Queue<MeetingDetail> =
      minutes.status === "ready" ? { status: "ready", items: minutes.items } : { status: minutes.status, items: [] };
    const serverTime = inspections.serverTime ?? null;

    if (currentRequest === requestId.current) {
      setData({
        serverTime,
        serverClockMonotonicMilliseconds: inspections.serverClockMonotonicMilliseconds ?? null,
        inspections,
        routingRfis,
        responseRfis,
        ncrs,
        drawings,
        reports,
        meetingDetails,
        drawingReturns: drawingOptions,
        myInspections,
      });
      setRefreshing(false);
    }
  }, [contractId, projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const revealHashTarget = () => {
      const encodedId = window.location.hash.slice(1);
      if (!encodedId) return false;

      let id: string;
      try {
        id = decodeURIComponent(encodedId);
      } catch {
        return false;
      }

      const target = document.getElementById(id);
      if (!target) return false;

      const disclosure = target.closest("details");
      if (disclosure && !disclosure.open) disclosure.open = true;
      // A link from Home ("Your tasks today") arrives by client navigation, where the browser does not jump to the
      // anchor itself. Jump now, and once more after the lists above have loaded and pushed it down.
      window.requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
      for (const delay of [1500, 3000])
        window.setTimeout(() => {
          if (window.location.hash.slice(1) === encodedId) target.scrollIntoView({ block: "start" });
        }, delay);
      return true;
    };

    const observer = new MutationObserver(() => {
      if (revealHashTarget()) observer.disconnect();
    });
    const onHashChange = () => {
      if (revealHashTarget()) observer.disconnect();
      else observer.observe(document.body, { childList: true, subtree: true });
    };

    if (!revealHashTarget()) observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("hashchange", onHashChange);
    return () => {
      observer.disconnect();
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  if (!validContext) {
    return (
      <Card id="site-command-center" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{copy.selectContract}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const sectionStatuses = [
    data.inspections.status,
    data.routingRfis.status,
    data.responseRfis.status,
    data.ncrs.status,
    data.drawings.status,
    data.reports.status,
    data.meetingDetails.status,
    data.drawingReturns.status,
    data.myInspections.status,
  ];
  const anyUnavailable = sectionStatuses.includes("unavailable");
  const anyInaccessible = sectionStatuses.includes("inaccessible");
  const anyAccessible = sectionStatuses.includes("ready");
  const context = `contractId=${encodeURIComponent(contractId)}&projectId=${encodeURIComponent(projectId)}`;
  const formatDate = (value?: string | null) => {
    if (!value) return copy.noDeadline;
    const date = formatProjectDate(value, locale, timeZone);
    return date === value && Number.isNaN(new Date(value).getTime()) ? copy.noDeadline : date;
  };
  const formatDateTime = (value?: string | null) => value ? formatProjectDateTime(value, locale, timeZone) : copy.noDeadline;
  // The queues sit in folded groups; `section` tells the page which group to open for this link.
  const section = (id: string) => (/^site-(daily-progress-report|meeting-minutes)/.test(id) ? "submit" : "review");
  const anchor = (id: string) => `/dashboard/site?${context}&section=${section(id)}#${id}`;
  const detail = (id: string, query: string) => `/dashboard/site?${context}&section=${section(id)}&${query}#${id}`;
  const summaryData = summary as Summary;
  const cards: { key: QueueName[]; title: string; count: number; href: string; render: () => ReactNode }[] = [
    {
      key: ["inspections"],
      title: copy.overdueInspections,
      count: summaryData.overdueInspections.length,
      href: anchor("site-inspection-queue"),
      render: () =>
        summaryData.overdueInspections
          .slice(0, 4)
          .map((item) => (
            <ItemLink
              key={item.id}
              href={canOpenInspections ? `/dashboard/site/inspections/${encodeURIComponent(item.id)}?${context}` : null}
              title={item.activity}
              detail={copy.due.replace("{date}", formatDateTime(item.due_at))}
            />
          )),
    },
    {
      key: ["routingRfis", "responseRfis"],
      title: copy.unansweredRfis,
      count: summaryData.rfis.length,
      href: anchor("site-rfi-routing"),
      render: () =>
        summaryData.rfis.slice(0, 4).map((item) => {
          const route = item.queue === "routing";
          const queueAnchor = route ? "site-rfi-routing" : "site-rfi-response";
          const label = route ? copy.routeRfi : copy.answerRfi;
          return (
            <ItemLink
              key={`${item.queue}-${item.id}`}
              href={anchor(`${queueAnchor}-${item.id}`)}
              title={item.subject}
              detail={label}
            />
          );
        }),
    },
    {
      key: ["ncrs"],
      title: copy.openNcrs,
      count: summaryData.ncrs.length,
      href: anchor("site-ncr-workflow"),
      render: () =>
        summaryData.ncrs
          .slice(0, 4)
          .map((item) => (
            <ItemLink
              key={item.ref.recordId}
              href={anchor(`site-ncr-${item.ref.recordId}`)}
              title={item.description}
              detail={`${item.severity} · ${item.discipline ?? ""}`}
            />
          )),
    },
    {
      key: ["drawings"],
      title: copy.drawingsAwaitingReview,
      count: summaryData.drawings.length,
      href: anchor("site-drawing-review"),
      render: () =>
        summaryData.drawings
          .slice(0, 4)
          .map((item) => (
            <ItemLink
              key={item.ref.recordId}
              href={anchor(`site-drawing-${item.ref.recordId}`)}
              title={`${item.drawingNumber} · ${item.title}`}
              detail={`${item.discipline} · ${copy.reviewDrawing}`}
            />
          )),
    },
    {
      key: ["reports"],
      title: copy.recentReports,
      count: summaryData.reports.length,
      href: anchor("site-daily-progress-report"),
      render: () =>
        summaryData.reports.map((item) => (
          <ItemLink
            key={item.ref.recordId}
            href={anchor("site-daily-progress-report")}
            title={copy.reportDate.replace("{date}", formatDate(item.reportDate))}
            detail={`${formatDateTime(item.submittedAt)} · v${item.ref.businessVersion}`}
          />
        )),
    },
    {
      key: ["meetingDetails"],
      title: copy.pendingActions,
      count: summaryData.pendingActions.length,
      href: anchor("site-meeting-minutes"),
      render: () =>
        summaryData.pendingActions
          .slice(0, 4)
          .map((item) => (
            <ItemLink
              key={item.ref.recordId}
              href={detail("site-meeting-minutes", `meetingMinutesId=${encodeURIComponent(item.meeting.ref.recordId)}`)}
              title={item.title}
              detail={`${formatDate(item.dueDate)} · ${copy.openMeeting}`}
            />
          )),
    },
  ];

  const sectionUnavailable = (keys: QueueName[]) => keys.some((key) => data[key].status === "unavailable");
  const sectionInaccessible = (keys: QueueName[]) => keys.every((key) => data[key].status === "inaccessible");

  return (
    <section
      id="site-command-center"
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
      className="flex flex-col gap-5"
    >
      <WorkspaceHeader
        locale={locale}
        title={copy.title}
        description={
          <>
            {copy.description}
            {/* Phone check 11 Dec 2026 (UX plan step 5, "plain record pages"): no raw contract code here; the header
                bar above already names the project and contract. */}
            {phoneKeptAt ? (
              <span className="mt-1 block text-xs" role="status">
                {siteOutboxCopy[locale].listFromPhone.replace("{when}", formatProjectDateTime(phoneKeptAt, locale, timeZone))}
              </span>
            ) : null}
          </>
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/dashboard/site/report?${context}`}>{copy.openReport}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/site/inspection-coordination?projectId=${encodeURIComponent(projectId)}`}>{copy.coordinateInspections}</Link>
            </Button>
            <Button type="button" variant="outline" onClick={() => void load()} disabled={refreshing}>
              {refreshing ? copy.refreshing : copy.refresh}
            </Button>
          </div>
        }
      />
      {anyUnavailable ? (
        <p role="status" className="text-muted-foreground text-sm">
          {copy.partial}
        </p>
      ) : null}
      {anyInaccessible && anyAccessible ? <p className="text-muted-foreground text-xs">{copy.accessLimited}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {/* A box this person can never open is left out; the note above says access is limited. */}
        {cards.filter((card) => !sectionInaccessible(card.key)).map((card) => {
          const unavailable = sectionUnavailable(card.key);
          const loading = card.key.some((key) => data[key].status === "loading");
          const ready = card.key.some((key) => data[key].status === "ready");
          const complete = card.key.every((key) => data[key].status === "ready");
          return (
            <Card key={card.title}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <CardTitle className="text-base">{card.title}</CardTitle>
                  <Badge variant={card.count > 0 ? "default" : "secondary"}>{complete ? new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(card.count) : "—"}</Badge>
                </div>
                {complete && card.count > 0 ? (
                  <CardDescription>{copy.openCount.replace("{count}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(card.count))}</CardDescription>
                ) : null}
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {loading ? (
                  <p role="status" className="text-muted-foreground text-sm">
                    {copy.loading}
                  </p>
                ) : null}
                {unavailable && !ready ? (
                  <p role="status" className="text-muted-foreground text-sm">
                    {copy.unavailable}
                  </p>
                ) : null}
                {ready && (unavailable || card.key.some((key) => data[key].status === "inaccessible")) ? (
                  <p className="text-muted-foreground text-xs">{copy.partial}</p>
                ) : null}
                {!loading && ready && complete && card.count === 0 ? (
                  <p className="text-muted-foreground text-sm">{copy.noItems}</p>
                ) : null}
                {ready ? card.render() : null}
                <Button asChild variant="link" className="h-auto self-start px-0">
                  <Link href={card.href}>{copy.seeQueue}</Link>
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
      {children}
      {validContext ? (
        <ProjectNotificationsPanel
          projectId={projectId}
          locale={locale}
          timeZone={timeZone}
          initialItems={[]}
          status="ready"
          copy={dashboardMessages[locale].workspace.design.transmittalReviewPage}
          allowedCodes={["site-rfi-answer-issued", "site-meeting-action-completed"]}
          allowMarkAll={false}
        />
      ) : null}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">{copy.alertsTitle}</CardTitle>
              <CardDescription>{copy.alertsDescription}</CardDescription>
              <p role="status" className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <span
                  aria-hidden="true"
                  className={`size-2 rounded-full ${notificationStream === "connected" ? "bg-success" : "bg-muted-foreground"}`}
                />
                {notificationStreamCopy}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Badge variant={inbox.unreadCount > 0 ? "default" : "secondary"}>{formatCount(inbox.unreadCount)}</Badge>
              {inbox.unreadCount > 0 ? (
                <span className="text-muted-foreground text-xs">
                  {copy.unreadNotifications.replace("{count}", formatCount(inbox.unreadCount))}
                </span>
              ) : null}
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="notification-category-filter">
              {copy.notificationCategory}
            </label>
            <select
              id="notification-category-filter"
              value={notificationCategory}
              onChange={(event) => setNotificationCategory(event.target.value as "all" | SiteNotification["category"])}
              className="border-input bg-background h-9 rounded-md border px-2 text-sm"
            >
              <option value="all">{copy.allNotificationCategories}</option>
              {(["assigned", "returned", "approved", "overdue"] as const).map((category) => (
                <option key={category} value={category}>
                  {
                    copy[
                      `alert${category[0].toUpperCase()}${category.slice(1)}` as
                        | "alertAssigned"
                        | "alertReturned"
                        | "alertApproved"
                        | "alertOverdue"
                    ]
                  }
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={inbox.unreadCount === 0}
              onClick={() => {
                const csrf = csrfToken();
                if (!csrf) return;
                setInbox((current) => ({
                  ...current,
                  unreadCount: 0,
                  items: current.items.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })),
                }));
                reconcileNotificationMutation(
                  fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-notifications/read-all`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
                    body: "{}",
                  }),
                );
              }}
            >
              {copy.markAllNotificationsRead}
            </Button>
            <details className="w-full">
              <summary className="text-muted-foreground cursor-pointer text-xs">{copy.notificationPreferences}</summary>
              <div className="flex flex-wrap items-center gap-2 pt-2">
            {notificationPreferencesSaving ? (
              <span role="status" className="text-muted-foreground text-xs">{copy.notificationPreferencesSaving}</span>
            ) : null}
            {(["assigned", "returned", "approved", "overdue"] as const).map((category) => {
              const muted = inbox.mutedCategories.includes(category);
              const categoryLabel = copy[
                `alert${category[0].toUpperCase()}${category.slice(1)}` as
                  | "alertAssigned"
                  | "alertReturned"
                  | "alertApproved"
                  | "alertOverdue"
              ];
              return (
                <Button
                  key={category}
                  type="button"
                  variant={muted ? "secondary" : "outline"}
                  size="sm"
                  aria-pressed={muted}
                  disabled={notificationPreferencesSaving}
                  aria-label={`${categoryLabel}: ${muted ? copy.notificationMuted : copy.notificationEnabled}`}
                  onClick={() => {
                    const mutedCategories = muted
                      ? inbox.mutedCategories.filter((value) => value !== category)
                      : [...inbox.mutedCategories, category];
                    void saveNotificationPreferences(mutedCategories);
                  }}
                >
                  {categoryLabel}
                  <span aria-hidden="true" className="ms-1 text-xs text-muted-foreground">
                    {muted ? copy.notificationMuted : copy.notificationEnabled}
                  </span>
                </Button>
              );
            })}
              </div>
            </details>
          </div>
          {inbox.status === "loading" ? (
            <p role="status" className="text-muted-foreground text-sm">
              {copy.notificationsLoading}
            </p>
          ) : null}
          {inbox.status === "unavailable" ? (
            <p role="status" className="text-muted-foreground text-sm">
              {copy.notificationsUnavailable}
            </p>
          ) : null}
          {inbox.status === "inaccessible" ? (
            <p className="text-muted-foreground text-sm">{copy.inaccessible}</p>
          ) : null}
          {inbox.status === "ready" && inbox.items.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.noAlerts}</p>
          ) : null}
          {inbox.items
            .filter((notification) => notificationCategory === "all" || notification.category === notificationCategory)
            .slice(0, 20)
            .map((notification) => (
              <Link
                key={notification.id}
                href={notification.targetPath}
                onClick={() => {
                  if (notification.readAt) return;
                  const csrf = csrfToken();
                  if (!csrf) return;
                  setInbox((current) => ({
                    ...current,
                    unreadCount: Math.max(0, current.unreadCount - 1),
                    items: current.items.map((item) =>
                      item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item,
                    ),
                  }));
                  reconcileNotificationMutation(
                    fetch(
                      `/api/contracts/${encodeURIComponent(contractId)}/site-notifications/${encodeURIComponent(notification.id)}/read`,
                      {
                        method: "POST",
                        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
                        body: "{}",
                        keepalive: true,
                      },
                    ),
                  );
                }}
                className="hover:bg-muted/60 rounded-md border px-3 py-2 transition-colors"
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="block truncate text-sm font-medium">
                    <bdi dir="auto">
                      {localizeSystemNoticeTitle(notification.title, notification.systemNoticeCode, systemNoticeTitles)}
                    </bdi>
                  </span>
                  {!notification.readAt ? (
                    <span className="bg-primary size-2 shrink-0 rounded-full" aria-hidden="true" />
                  ) : null}
                </span>
                <span className="text-muted-foreground block truncate text-xs">
                  {
                    copy[
                      `alert${notification.category[0].toUpperCase()}${notification.category.slice(1)}` as
                        | "alertAssigned"
                        | "alertReturned"
                        | "alertApproved"
                        | "alertOverdue"
                    ]
                  }{" "}
                  · {formatProjectDateTime(notification.occurredAt, locale, timeZone)} ·{" "}
                  {notification.readAt ? copy.notificationRead : copy.notificationUnread}
                </span>
              </Link>
            ))}
          {inbox.items.length > 20 ? <p className="text-muted-foreground text-xs">+{inbox.items.length - 20}</p> : null}
        </CardContent>
      </Card>
      {validContext ? (
        <Fold title={dashboardMessages[locale].siteOutageEvidence.title}>
          <SiteSystemOutageForm contractId={contractId} locale={locale} timeZone={timeZone} />
        </Fold>
      ) : null}
      {!anyAccessible && sectionStatuses.every((status) => status !== "loading") ? (
        <p className="text-muted-foreground text-xs">{copy.accessLimited}</p>
      ) : null}
    </section>
  );
}

/** With no `href` (a record this person cannot open) the item is shown as plain text. */
function ItemLink({ href, title, detail }: { href: string | null; title: string; detail: string }) {
  const body = (
    <>
      <span className="block truncate text-sm font-medium">
        <bdi dir="auto">{title}</bdi>
      </span>
      <span className="text-muted-foreground block truncate text-xs">
        <bdi dir="auto">{detail}</bdi>
      </span>
    </>
  );
  if (href === null) return <div className="rounded-md border px-3 py-2">{body}</div>;
  return (
    <Link href={href} className="hover:bg-muted/60 rounded-md border px-3 py-2 transition-colors">
      {body}
    </Link>
  );
}
