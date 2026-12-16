"use client";

import { CheckCheckIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { bellCopy } from "@/lib/notifications/bell-copy";

import { NotificationRow, useBellFeed } from "../_components/header/notifications-bell";

export function NotificationsPageList({ locale }: { locale: DashboardLocale }) {
  const copy = bellCopy[locale];
  const { feed, failed, markRead, markAllRead } = useBellFeed();
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const unread = feed?.unreadCount ?? 0;

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-4" data-testid="notifications-page">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{copy.title}</h1>
          <p className="text-muted-foreground text-sm">
            {copy.pageIntro}
            {unread > 0 ? ` ${copy.unread.replace("{count}", numbers.format(unread))}.` : ""}
          </p>
        </div>
        {unread > 0 ? (
          <Button onClick={() => void markAllRead()} size="sm" type="button" variant="outline">
            <CheckCheckIcon aria-hidden />
            {copy.markAll}
          </Button>
        ) : null}
      </header>
      <div className="bg-card rounded-lg border p-1">
        {failed && !feed ? (
          <p className="text-muted-foreground p-4 text-sm" role="alert">
            {copy.unavailable}
          </p>
        ) : !feed ? (
          <p className="text-muted-foreground p-4 text-sm">{copy.loading}</p>
        ) : feed.items.length === 0 ? (
          <p className="text-muted-foreground p-4 text-sm">{copy.empty}</p>
        ) : (
          feed.items.map((item) => (
            <NotificationRow
              item={item}
              key={item.id}
              locale={locale}
              onOpen={(opened) => {
                if (opened.readAt === null) void markRead(opened.id);
              }}
            />
          ))
        )}
      </div>
    </section>
  );
}
