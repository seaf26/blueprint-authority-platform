import type { ReactNode } from "react";

import { Info } from "lucide-react";

/** States plainly what a page must never be taken to mean (Stitch's governance banner), in our black-and-white style. */
export function RuleBanner({ title, children }: { readonly title: ReactNode; readonly children: ReactNode }) {
  return (
    <aside className="text-muted-foreground flex items-start gap-2 text-sm">
      <Info aria-hidden="true" className="mt-1 size-4 shrink-0" />
      <p className="leading-6">
        <span className="text-foreground font-medium">{title}</span> {children}
      </p>
    </aside>
  );
}
