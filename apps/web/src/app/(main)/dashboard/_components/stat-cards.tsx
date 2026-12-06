import type { ReactNode } from "react";

export type StatCard = {
  readonly id: string;
  readonly label: ReactNode;
  readonly value: ReactNode;
  /** One short line explaining where the number comes from. */
  readonly note?: ReactNode;
};

/** The row of summary tiles under a page header. New pages should use StatStrip (three tiles at most). */
export function StatCards({ cards, label }: { readonly cards: readonly StatCard[]; readonly label: string }) {
  return (
    <section aria-label={label} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <div key={card.id} className="bg-card space-y-1 rounded-lg border px-5 py-4">
          <p className="text-muted-foreground text-xs font-semibold tracking-wide">{card.label}</p>
          <p className="text-[1.75rem] leading-8 font-semibold tabular-nums">{card.value}</p>
          {card.note ? <p className="text-muted-foreground text-[0.8125rem] leading-5">{card.note}</p> : null}
        </div>
      ))}
    </section>
  );
}
