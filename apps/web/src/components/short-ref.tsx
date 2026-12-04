/**
 * Short reference for a record ID: the first eight characters, which is enough to tell records apart on screen.
 * The full ID stays available on hover for anyone who needs to quote it.
 */
export function ShortRef({ id }: { readonly id: string }) {
  if (id.length <= 8) return <bdi dir="ltr">{id}</bdi>;
  return (
    <bdi dir="ltr" title={id} className="cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2">
      {id.slice(0, 8)}
    </bdi>
  );
}
