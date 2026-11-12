export type SiteNotificationCategory = "assigned" | "returned" | "approved" | "overdue";

export type SiteNotification = {
  id: string;
  category: SiteNotificationCategory;
  title: string;
  systemNoticeCode: string | null;
  targetPath: string;
  readAt: string | null;
  occurredAt: string;
};

export type SiteNotificationInbox = {
  items: SiteNotification[];
  unreadCount: number;
  mutedCategories: SiteNotificationCategory[];
};

export function parseSiteNotificationInbox(value: unknown): SiteNotificationInbox | null;
