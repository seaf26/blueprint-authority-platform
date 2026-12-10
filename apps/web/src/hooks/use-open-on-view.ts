"use client";

import { useEffect, useRef } from "react";

/**
 * Calls `onView` once, the first time the returned element comes near the screen.
 * Files on a page open by themselves as the reader scrolls to them (owner rule, 10 Dec 2026),
 * so a long list loads one file at a time instead of all at once.
 */
export function useOpenOnView<T extends Element>(enabled: boolean, onView: () => void) {
  const ref = useRef<T>(null);
  const seen = useRef(false);
  const latest = useRef(onView);

  useEffect(() => {
    latest.current = onView;
  });

  useEffect(() => {
    if (!enabled || seen.current) return;
    const element = ref.current;
    if (!element) return;
    if (typeof IntersectionObserver !== "function") {
      seen.current = true;
      latest.current();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        seen.current = true;
        observer.disconnect();
        latest.current();
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled]);

  return ref;
}
