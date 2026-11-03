"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

import { WorkspaceHeader } from "../_components/workspace-header";
import { deriveSiteCommandCenter } from "./site-command-center-model.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Queue<T> = { status: "loading" | "ready" | "inaccessible" | "unavailable"; items: T[] };
type Inspection = { id: string; state: string; activity: string; due_at: string | null };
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
type QueueName = keyof Omit<CenterData, "drawingReturns" | "myInspections">;
const initialQueue = <T,>(): Queue<T> => ({ status: "loading", items: [] });

async function readQueue<T>(path: string): Promise<Queue<T>> {
  try {
    const response = await fetch(path, { cache: "no-store" });
    if (response.status === 401 || response.status === 403 || response.status === 404)
      return { status: "inaccessible", items: [] };
    const result = await response.json().catch(() => null);
    let queueItems = Array.isArray(result?.items) ? result.items : null;
    if (!queueItems && Array.isArray(result?.resubmissionOptions)) queueItems = result.resubmissionOptions;
    if (!response.ok || result?.status !== "ready" || !queueItems) return { status: "unavailable", items: [] };
    return { status: "ready", items: queueItems as T[] };
  } catch {
    return { status: "unavailable", items: [] };
  }
}

export function SiteCommandCenter({ locale }: { locale: DashboardLocale }) {
  const search = useSearchParams();
  const contractId = search.get("contractId") ?? "";
  const projectId = search.get("projectId") ?? "";
  const copy = dashboardMessages[locale].siteCommandCenter;
  const [data, setData] = useState<CenterData>({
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
  const [refreshing, setRefreshing] = useState(false);
  const [inbox, setInbox] = useState<NotificationInbox>({
    status: "loading",
    items: [],
    unreadCount: 0,
    mutedCategories: [],
  });
  const [notificationCategory, setNotificationCategory] = useState<"all" | SiteNotification["category"]>("all");
  const requestId = useRef(0);
  const inboxRequestId = useRef(0);
  const inboxScopeRef = useRef(contractId);
  inboxScopeRef.current = contractId;
  const validContext = UUID.test(contractId) && UUID.test(projectId);
  const summary = useMemo(() => deriveSiteCommandCenter(data), [data]);

  const refreshInbox = useCallback(async () => {
    const inboxScope = contractId;
    if (!UUID.test(inboxScope) || inboxScope !== inboxScopeRef.current) return;
    const currentInboxRequest = ++inboxRequestId.current;
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(inboxScope)}/site-notifications`, {
        cache: "no-store",
      });
      const payload = await response.json().catch(() => null);
      if (currentInboxRequest !== inboxRequestId.current || inboxScope !== inboxScopeRef.current) return;
      if (
        !response.ok ||
        payload?.status !== "ready" ||
        !Array.isArray(payload.items) ||
        !Number.isInteger(payload.unreadCount)
      ) {
        if (response.status === 401 || response.status === 404 || response.status === 403) {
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
        items: payload.items as SiteNotification[],
        unreadCount: payload.unreadCount,
        mutedCategories: Array.isArray(payload.mutedCategories) ? payload.mutedCategories : [],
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

  useEffect(() => {
    const inboxScope = contractId;
    inboxRequestId.current += 1;
    setInbox({ status: "loading", items: [], unreadCount: 0, mutedCategories: [] });
    void refreshInbox();
    const stream = new EventSource(`/api/contracts/${encodeURIComponent(contractId)}/site-notifications/stream`);
    stream.addEventListener("inbox", (event) => {
      if (inboxScope !== inboxScopeRef.current) return;
      try {
        const payload = JSON.parse(event.data) as Partial<NotificationInbox>;
        const unreadCount = payload.unreadCount;
        if (Array.isArray(payload.items) && typeof unreadCount === "number" && Number.isInteger(unreadCount))
          setInbox({
            status: "ready",
            items: payload.items as SiteNotification[],
            unreadCount,
            mutedCategories: Array.isArray(payload.mutedCategories)
              ? (payload.mutedCategories as SiteNotification["category"][])
              : [],
          });
      } catch {
        // A malformed event is discarded; EventSource remains connected for the next authorized snapshot.
      }
    });
    stream.addEventListener("access-revoked", () => {
      stream.close();
      if (inboxScope !== inboxScopeRef.current) return;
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
        readQueue<Ncr>(`${base}/site-ncrs`),
        readQueue<Drawing>(`${base}/site-contractor-drawings/review-queue`),
        readQueue<Report>(`${base}/daily-reports`),
        readQueue<MeetingSummary>(`${base}/site-meeting-minutes/history`),
        readQueue<DrawingReturn>(`${base}/site-contractor-drawing-options`),
        readQueue<ContractorInspection>(`${base}/site-my-inspection-requests`),
      ]);

    const meetingDetails: Queue<MeetingDetail> =
      minutes.status === "ready" ? { status: "ready", items: minutes.items } : { status: minutes.status, items: [] };

    if (currentRequest === requestId.current) {
      setData({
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
      if (disclosure && !disclosure.open) {
        disclosure.open = true;
        window.requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
      }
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

  const anyUnavailable = Object.values(data).some((section) => section.status === "unavailable");
  const anyInaccessible = Object.values(data).some((section) => section.status === "inaccessible");
  const anyAccessible = Object.values(data).some((section) => section.status === "ready");
  const context = `contractId=${encodeURIComponent(contractId)}&projectId=${encodeURIComponent(projectId)}`;
  const formatDate = (value?: string | null) => {
    if (!value) return copy.noDeadline;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return copy.noDeadline;
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium" }).format(date);
  };
  const anchor = (id: string) => `/dashboard/site?${context}#${id}`;
  const detail = (id: string, query: string) => `/dashboard/site?${context}&${query}#${id}`;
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
              href={`/dashboard/site/inspections/${encodeURIComponent(item.id)}?${context}`}
              title={item.activity}
              detail={copy.due.replace("{date}", formatDate(item.due_at))}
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
            detail={`${formatDate(item.submittedAt)} · v${item.ref.businessVersion}`}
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
            <p>{copy.description}</p>
            <p className="mt-1 text-xs">{copy.contract.replace("{id}", contractId.slice(0, 8))}</p>
          </>
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/dashboard/site/report?${context}`}>{copy.openReport}</Link>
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
        {cards.map((card) => {
          const unavailable = sectionUnavailable(card.key);
          const inaccessible = sectionInaccessible(card.key);
          const loading = card.key.some((key) => data[key].status === "loading");
          const ready = card.key.some((key) => data[key].status === "ready");
          const complete = card.key.every((key) => data[key].status === "ready");
          return (
            <Card key={card.title}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <CardTitle className="text-base">{card.title}</CardTitle>
                  <Badge variant={card.count > 0 ? "default" : "secondary"}>{complete ? card.count : "—"}</Badge>
                </div>
                {complete && card.count > 0 ? (
                  <CardDescription>{copy.openCount.replace("{count}", String(card.count))}</CardDescription>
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
                {inaccessible ? (
                  <p role="status" className="text-muted-foreground text-sm">
                    {copy.inaccessible}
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
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">{copy.alertsTitle}</CardTitle>
              <CardDescription>{copy.alertsDescription}</CardDescription>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Badge variant={inbox.unreadCount > 0 ? "default" : "secondary"}>{inbox.unreadCount}</Badge>
              {inbox.unreadCount > 0 ? (
                <span className="text-muted-foreground text-xs">
                  {copy.unreadNotifications.replace("{count}", String(inbox.unreadCount))}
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
                const csrf = document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1];
                if (!csrf) return;
                setInbox((current) => ({
                  ...current,
                  unreadCount: 0,
                  items: current.items.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })),
                }));
                reconcileNotificationMutation(
                  fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-notifications/commands:read-all`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", "X-CSRF-Token": decodeURIComponent(csrf) },
                    body: "{}",
                  }),
                );
              }}
            >
              {copy.markAllNotificationsRead}
            </Button>
            <span className="text-muted-foreground text-xs">{copy.notificationPreferences}</span>
            {(["assigned", "returned", "approved", "overdue"] as const).map((category) => (
              <Button
                key={category}
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={inbox.mutedCategories.includes(category)}
                onClick={() => {
                  const mutedCategories = inbox.mutedCategories.includes(category)
                    ? inbox.mutedCategories.filter((value) => value !== category)
                    : [...inbox.mutedCategories, category];
                  const csrf = document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1];
                  if (!csrf) return;
                  setInbox((current) => ({ ...current, mutedCategories }));
                  reconcileNotificationMutation(
                    fetch(`/api/contracts/${encodeURIComponent(contractId)}/notification-preferences`, {
                      method: "PUT",
                      headers: { "Content-Type": "application/json", "X-CSRF-Token": decodeURIComponent(csrf) },
                      body: JSON.stringify({ mutedCategories }),
                    }),
                  );
                }}
              >
                {
                  copy[
                    `alert${category[0].toUpperCase()}${category.slice(1)}` as
                      | "alertAssigned"
                      | "alertReturned"
                      | "alertApproved"
                      | "alertOverdue"
                  ]
                }
              </Button>
            ))}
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
                  const csrf = document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1];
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
                        headers: { "Content-Type": "application/json", "X-CSRF-Token": decodeURIComponent(csrf) },
                        body: "{}",
                        keepalive: true,
                      },
                    ),
                  );
                }}
                className="hover:bg-muted/60 rounded-md border px-3 py-2 transition-colors"
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="block truncate text-sm font-medium">{notification.title}</span>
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
                  · {formatDate(notification.occurredAt)} ·{" "}
                  {notification.readAt ? copy.notificationRead : copy.notificationUnread}
                </span>
              </Link>
            ))}
          {inbox.items.length > 20 ? <p className="text-muted-foreground text-xs">+{inbox.items.length - 20}</p> : null}
        </CardContent>
      </Card>
      {!anyAccessible && Object.values(data).every((section) => section.status !== "loading") ? (
        <p className="text-muted-foreground text-xs">{copy.accessLimited}</p>
      ) : null}
    </section>
  );
}

function ItemLink({ href, title, detail }: { href: string; title: string; detail: string }) {
  return (
    <Link href={href} className="hover:bg-muted/60 rounded-md border px-3 py-2 transition-colors">
      <span className="block truncate text-sm font-medium">{title}</span>
      <span className="text-muted-foreground block truncate text-xs">{detail}</span>
    </Link>
  );
}
