"use client";

import { useEffect } from "react";

/**
 * Registers `/sw.js` so phones can install the app (add to home screen). The worker caches only public
 * build files and an offline page; it never stores API responses or dashboard pages. Renders nothing.
 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Installability is optional: the app works the same without the worker.
    });
  }, []);
  return null;
}
