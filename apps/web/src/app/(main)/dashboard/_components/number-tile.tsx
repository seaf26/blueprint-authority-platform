import Link from "next/link";

const TONE = { danger: "text-destructive", warning: "text-warning" } as const;

/**
 * Layout A (owner 16 Dec 2026): one number tile, a small label over a large figure, the whole tile a link to where the
 * figure comes from. Used across the top of Home and of a project's Overview.
 */
export function NumberTile({
  label,
  value,
  href,
  note,
  tone,
}: {
  readonly label: string;
  readonly value: string;
  readonly href: string;
  readonly note?: string | null;
  readonly tone?: keyof typeof TONE;
}) {
  return (
    <li>
      <Link
        className="bg-card hover:bg-muted/40 focus-visible:ring-ring/50 flex h-full flex-col gap-1 rounded-xl border p-4 transition-colors outline-none focus-visible:ring-3"
        href={href}
        prefetch={false}
      >
        <span className="text-muted-foreground text-[0.8125rem]">{label}</span>
        <span className={`text-2xl font-semibold tabular-nums ${tone ? TONE[tone] : ""}`}>{value}</span>
        {note ? <span className="text-muted-foreground text-xs">{note}</span> : null}
      </Link>
    </li>
  );
}
