"use client";

import { useEffect, useState } from "react";

/**
 * Owner request 2026-12-18 (spec 362): after an invited contractor saves its company details, the menu's Browse
 * Tenders link is highlighted once, until the person opens a tender page. Kept on this device only.
 */
const key = (accountId: string) => `ba_tender_hint:${accountId}`;
export const TENDER_HINT_URL = "/dashboard/tenders/browse";

export function markTenderHint(accountId: string) {
  try {
    window.localStorage.setItem(key(accountId), "1");
  } catch {
    // Storage blocked: the menu is simply not highlighted.
  }
}

/** True while the hint waits; opening any tender page ends it for good. */
export function useTenderHint(accountId: string | null, path: string): boolean {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!accountId) return;
    try {
      if (window.localStorage.getItem(key(accountId)) !== "1") return setShow(false);
      if (path === "/dashboard/tenders" || path.startsWith("/dashboard/tenders/")) {
        window.localStorage.removeItem(key(accountId));
        setShow(false);
        return;
      }
      setShow(true);
    } catch {
      setShow(false);
    }
  }, [accountId, path]);
  return show;
}
