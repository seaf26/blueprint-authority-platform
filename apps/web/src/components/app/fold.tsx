import type { ReactNode } from "react";

import { ChevronDown } from "lucide-react";

/** A closed-by-default block for the less used parts of a page: one line to read until it is wanted. */
export function Fold({ title, id, children }: { readonly title: string; readonly id?: string; readonly children: ReactNode }) {
  return (
    <details className="group scroll-mt-16 rounded-lg border" id={id}>
      <summary className="hover:bg-muted/50 focus-visible:outline-ring flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-2 text-base font-semibold focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown aria-hidden="true" className="text-muted-foreground size-4 shrink-0 group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-4 p-4 pt-2">{children}</div>
    </details>
  );
}
