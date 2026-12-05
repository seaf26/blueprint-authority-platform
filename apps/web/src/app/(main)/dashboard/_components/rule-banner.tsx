import type { ReactNode } from "react";

import { Info } from "lucide-react";

/** States plainly what a page must never be taken to mean (Stitch's governance banner), in our black-and-white style. */
export function RuleBanner({ title, children }: { readonly title: ReactNode; readonly children: ReactNode }) {
  return (
    <aside className="bg-muted/40 flex gap-3 rounded-md border p-4 text-sm">
      <Info aria-hidden="true" className="text-muted-foreground mt-0.5 size-4 shrink-0" />
      <div className="space-y-1">
        <p className="font-medium">{title}</p>
        <div className="text-muted-foreground leading-6">{children}</div>
      </div>
    </aside>
  );
}
