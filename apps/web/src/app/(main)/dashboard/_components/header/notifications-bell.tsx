"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import Link from "next/link";

import {
  AlarmClockPlusIcon,
  BellIcon,
  CalendarCheckIcon,
  CalendarOffIcon,
  CheckCheckIcon,
  FilePenLineIcon,
  FolderPlusIcon,
  HammerIcon,
  HandCoinsIcon,
  IdCardIcon,
  type LucideIcon,
  MessageSquareIcon,
  MessagesSquareIcon,
  PackageIcon,
  TriangleAlertIcon,
  TruckIcon,
  UserMinusIcon,
  WalletIcon,
  WarehouseIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  type BellItem,
  type BellKind,
  bellCopy,
  bellHref,
  bellTitle,
  parseBellFeed,
} from "@/lib/notifications/bell-copy";
import { chimeForMessage, newChatArrivals, primeChatChime } from "@/lib/notifications/chat-chime";
import { csrfToken } from "@/lib/onboarding-client";

import { ChatSoundToggle } from "./chat-sound-toggle";

const REFRESH_MS = 60_000;
/** A tab in the background checks every other minute, so a new chat message can still chime (owner request 16 Dec 2026). */
const HIDDEN_EVERY_TICKS = 2;

/**
 * Loads the person's feed now, again every minute while the tab is showing (every 2 minutes in the background),
 * and whenever the page is shown again.
 */
export function useBellFeed() {
  const [feed, setFeed] = useState<{ unreadCount: number; items: BellItem[] } | null>(null);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/me/notifications", { cache: "no-store" });
      const parsed = response.ok ? parseBellFeed(await response.json().catch(() => null)) : null;
      if (parsed) {
        setFeed(parsed);
        setFailed(false);
      } else if (response.status !== 401) {
        setFailed(true);
      }
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    let ticks = 0;
    const timer = window.setInterval(() => {
      ticks += 1;
      if (document.visibilityState === "visible" || ticks % HIDDEN_EVERY_TICKS === 0) void refresh();
    }, REFRESH_MS);
    const onShow = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [refresh]);

  const post = useCallback(
    async (path: string) => {
      try {
        await fetch(path, {
          method: "POST",
          cache: "no-store",
          keepalive: true,
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() ?? "" },
          body: "{}",
        });
      } catch {
        // The next refresh shows the true state.
      }
      await refresh();
    },
    [refresh],
  );

  const markRead = useCallback((id: string) => post(`/api/me/notifications/${encodeURIComponent(id)}/read`), [post]);
  const markAllRead = useCallback(() => post("/api/me/notifications/read-all"), [post]);
  return { feed, failed, refresh, markRead, markAllRead };
}

export function formatWhen(value: string, locale: DashboardLocale): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

const ROW_ICONS: Record<BellKind, LucideIcon> = {
  notice: BellIcon,
  "added-to-project": FolderPlusIcon,
  "design-comment": MessageSquareIcon,
  "design-revision": FilePenLineIcon,
  "team-chat-message": MessagesSquareIcon,
  "team-member-left": UserMinusIcon,
  "access-ended": UserMinusIcon,
  "blocker-help": TriangleAlertIcon,
  "material-request": PackageIcon,
  "price-request": PackageIcon,
  "equipment-paper": TruckIcon,
  "equipment-booking": TruckIcon,
  "equipment-breakdown": TruckIcon,
  "equipment-service": TruckIcon,
  "person-paper": IdCardIcon,
  "person-correction": IdCardIcon,
  attendance: CalendarCheckIcon,
  workers: HammerIcon,
  leave: CalendarOffIcon,
  overtime: AlarmClockPlusIcon,
  loan: HandCoinsIcon,
  "site-store": WarehouseIcon,
  "purchase-order": PackageIcon,
  "purchase-delivery": TruckIcon,
  accounting: WalletIcon,
};

function RowIcon({ kind }: { kind: BellKind }) {
  const Icon = ROW_ICONS[kind] ?? BellIcon;
  return <Icon aria-hidden className="size-4" />;
}

export function NotificationRow({
  item,
  locale,
  onOpen,
}: {
  item: BellItem;
  locale: DashboardLocale;
  onOpen: (item: BellItem) => void;
}) {
  const copy = bellCopy[locale];
  const href = bellHref(item);
  const unread = item.readAt === null;
  const body = (
    <>
      <span className="bg-muted text-muted-foreground mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full">
        <RowIcon kind={item.kind} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={unread ? "block text-sm font-medium" : "text-muted-foreground block text-sm"} dir="auto">
          {bellTitle(item, locale)}
        </span>
        <span className="text-muted-foreground mt-0.5 block text-xs">
          {item.projectLabel ? (
            <>
              <bdi>{item.projectLabel}</bdi> ·{" "}
            </>
          ) : null}
          {formatWhen(item.occurredAt, locale)}
        </span>
      </span>
      {unread ? (
        <span className="bg-primary mt-1.5 size-2 shrink-0 rounded-full" role="img" aria-label={copy.newBadge} />
      ) : null}
    </>
  );
  const className =
    "hover:bg-accent flex items-start gap-3 rounded-md p-2 text-start outline-none focus-visible:ring-2";
  if (!href) return <div className={className}>{body}</div>;
  // A notice opens through the checked route, which sends the person to the exact record.
  return item.kind === "notice" ? (
    <a className={className} href={href} onClick={() => onOpen(item)}>
      {body}
    </a>
  ) : (
    <Link className={className} href={href} onClick={() => onOpen(item)} prefetch={false}>
      {body}
    </Link>
  );
}

/** The bell in the top bar: a count of what is new, and the latest items. Owner request 16 Dec 2026. */
export function NotificationsBell({ locale }: { locale: DashboardLocale }) {
  const copy = bellCopy[locale];
  const [open, setOpen] = useState(false);
  const { feed, failed, refresh, markRead, markAllRead } = useBellFeed();
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const unread = feed?.unreadCount ?? 0;
  const chatSeen = useRef<Map<string, string> | null>(null);

  useEffect(() => {
    primeChatChime();
  }, []);

  // A short chime when a chat gets a new unread message from someone else; never for what was there on page load.
  useEffect(() => {
    if (!feed) return;
    const { latest, arrived } = newChatArrivals(chatSeen.current, feed.items);
    chatSeen.current = latest;
    for (const arrival of arrived) chimeForMessage(arrival.messageId);
  }, [feed]);

  return (
    <Popover
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void refresh();
      }}
      open={open}
    >
      <PopoverTrigger asChild>
        <Button
          aria-label={
            unread > 0 ? `${copy.open}, ${copy.unread.replace("{count}", numbers.format(unread))}` : copy.open
          }
          className="relative"
          data-testid="notifications-bell"
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <BellIcon aria-hidden />
          {unread > 0 ? (
            <span
              className="bg-primary text-primary-foreground absolute -end-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-4 font-medium"
              data-testid="notifications-count"
            >
              {unread > 99 ? `${numbers.format(99)}+` : numbers.format(unread)}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[22rem] max-w-[calc(100vw-1.5rem)] gap-0 p-0"
        dir={locale === "ar" ? "rtl" : "ltr"}
      >
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
          <p className="text-sm font-medium">{copy.title}</p>
          <div className="flex items-center gap-1">
            <ChatSoundToggle locale={locale} />
            {unread > 0 ? (
              <Button onClick={() => void markAllRead()} size="xs" type="button" variant="ghost">
                <CheckCheckIcon aria-hidden />
                {copy.markAll}
              </Button>
            ) : null}
          </div>
        </div>
        <div className="max-h-96 overflow-y-auto p-1" data-testid="notifications-list">
          {failed && !feed ? (
            <p className="text-muted-foreground p-4 text-sm" role="alert">
              {copy.unavailable}
            </p>
          ) : !feed ? (
            <p className="text-muted-foreground p-4 text-sm">{copy.loading}</p>
          ) : feed.items.length === 0 ? (
            <p className="text-muted-foreground p-4 text-sm">{copy.empty}</p>
          ) : (
            feed.items.slice(0, 8).map((item) => (
              <NotificationRow
                item={item}
                key={item.id}
                locale={locale}
                onOpen={(opened) => {
                  setOpen(false);
                  if (opened.readAt === null) void markRead(opened.id);
                }}
              />
            ))
          )}
        </div>
        <div className="border-t p-1">
          <Button asChild className="w-full justify-center" size="sm" variant="ghost">
            <Link href="/dashboard/notifications" onClick={() => setOpen(false)} prefetch={false}>
              {copy.seeAll}
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
