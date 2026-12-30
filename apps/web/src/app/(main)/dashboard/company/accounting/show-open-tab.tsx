"use client";

import { useEffect } from "react";

import { usePathname } from "next/navigation";

/** On a phone the row of tabs is wider than the screen: bring the open page's tab into view. */
export function ShowOpenTab() {
  const pathname = usePathname();
  useEffect(() => {
    const open = document.querySelector(`nav a[aria-current="page"][href="${pathname}"]`);
    open?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);
  return null;
}
