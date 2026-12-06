import type { ReactNode } from "react";

export type StatTileData = {
  readonly id: string;
  readonly label: ReactNode;
  readonly value: ReactNode;
  /** One short line saying where the number comes from or what to do next. */
  readonly note?: ReactNode;
};

type StatStripProps = {
  /** What needs the signed-in person now. Three tiles at most. */
  readonly tiles: readonly [StatTileData] | readonly [StatTileData, StatTileData] | readonly [StatTileData, StatTileData, StatTileData];
  readonly label: string;
};

export function StatStrip({ tiles, label }: StatStripProps) {
  return (
    <section aria-label={label} className="grid gap-4 sm:grid-cols-3">
      {tiles.map((tile) => (
        <div key={tile.id} className="bg-card space-y-1 rounded-lg border px-5 py-4">
          <p className="text-muted-foreground text-xs font-semibold tracking-wide">{tile.label}</p>
          <p className="font-mono text-[1.75rem] leading-8 font-semibold tabular-nums" dir="ltr">
            {tile.value}
          </p>
          {tile.note ? <p className="text-muted-foreground text-[0.8125rem] leading-5">{tile.note}</p> : null}
        </div>
      ))}
    </section>
  );
}
