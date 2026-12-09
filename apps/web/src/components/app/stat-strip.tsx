import type { ReactNode } from "react";

export type StatTileData = {
  readonly id: string;
  readonly label: ReactNode;
  readonly value: ReactNode;
  /** One short line saying where the number comes from or what to do next. */
  readonly note?: ReactNode;
  /** Status dot in the corner: ok = all clear, info = something waiting, alert = something late. Leave out for a plain tile. */
  readonly tone?: "ok" | "info" | "alert";
};

const DOT: Record<NonNullable<StatTileData["tone"]>, string> = {
  ok: "bg-success",
  info: "bg-info",
  alert: "bg-destructive",
};

type StatStripProps = {
  /** What needs the signed-in person now. Three tiles at most. */
  readonly tiles:
    | readonly [StatTileData]
    | readonly [StatTileData, StatTileData]
    | readonly [StatTileData, StatTileData, StatTileData];
  readonly label: string;
};

export function StatStrip({ tiles, label }: StatStripProps) {
  return (
    <section aria-label={label} className="grid gap-4 sm:grid-cols-3">
      {tiles.map((tile) => (
        <div key={tile.id} className="bg-card space-y-3 rounded-lg border px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase rtl:tracking-normal">
              {tile.label}
            </p>
            {tile.tone ? (
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${DOT[tile.tone]}`} />
            ) : null}
          </div>
          <p className="font-mono text-4xl leading-none font-semibold tabular-nums" dir="ltr">
            {tile.value}
          </p>
          {tile.note ? <p className="text-muted-foreground text-[0.8125rem] leading-5">{tile.note}</p> : null}
        </div>
      ))}
    </section>
  );
}
