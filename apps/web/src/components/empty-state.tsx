import type { ComponentType, ReactNode } from "react";

import { Inbox } from "lucide-react";

import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

type EmptyStateProps = {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly action?: ReactNode;
  readonly icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>;
  readonly className?: string;
};

/** Shared "nothing here yet" box for workspace lists. Announced politely to screen readers. */
export function EmptyState({ title, description, action, icon: Icon = Inbox, className }: EmptyStateProps) {
  return (
    <Empty className={`border bg-muted/30 py-10 ${className ?? ""}`} role="status">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden="true" className="text-muted-foreground" />
        </EmptyMedia>
        <EmptyTitle className="text-base">{title}</EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  );
}
