import { type ReactNode, Suspense } from "react";

import { SiteFollowsChosenContract } from "./site-follows-chosen-contract";

/** Every Site page opens the chosen (or only) contract instead of stopping at "select a contract". */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={null}>
        <SiteFollowsChosenContract />
      </Suspense>
      {children}
    </>
  );
}
