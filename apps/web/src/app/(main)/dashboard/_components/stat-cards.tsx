import type { ReactNode } from "react";

import { Card, CardContent } from "@/components/ui/card";

export type StatCard = {
  readonly id: string;
  readonly label: ReactNode;
  readonly value: ReactNode;
  /** One short line explaining where the number comes from. */
  readonly note?: ReactNode;
};

/** The row of three to five summary cards under a page header. */
export function StatCards({ cards, label }: { readonly cards: readonly StatCard[]; readonly label: string }) {
  return (
    <section aria-label={label} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <Card key={card.id} className="py-0">
          <CardContent className="space-y-1 p-4">
            <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">{card.label}</p>
            <p className="text-2xl font-semibold tabular-nums">{card.value}</p>
            {card.note ? <p className="text-muted-foreground text-xs leading-5">{card.note}</p> : null}
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
