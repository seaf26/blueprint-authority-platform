"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type GuardRegistration = {
  dirtyForms: Set<string>;
  leaveMessage: string;
  clear: () => void;
};

const registrations = new Map<symbol, GuardRegistration>();
let removeGlobalListeners: (() => void) | null = null;
let allowConfirmedLeave = false;
let suppressPopstate = false;
let historyIndex: number | null = null;
let protectedUrl = "";
let protectedState: unknown;

function navigationEntryIndex(): number | null {
  const navigation = (window as Window & { navigation?: { currentEntry?: { index?: number } } }).navigation;
  const index = navigation?.currentEntry?.index;
  return typeof index === "number" && Number.isInteger(index) ? index : null;
}

function dirtyRegistrations() {
  return [...registrations.values()].filter((registration) => registration.dirtyForms.size > 0);
}

function clearAllDrafts() {
  for (const registration of dirtyRegistrations()) registration.clear();
}

function installGlobalListeners() {
  if (removeGlobalListeners) return;

  function warnBeforeUnload(event: BeforeUnloadEvent) {
    if (allowConfirmedLeave || dirtyRegistrations().length === 0) return;
    event.preventDefault();
    event.returnValue = "";
  }

  function confirmDashboardNavigation(event: MouseEvent) {
    const dirty = dirtyRegistrations();
    if (allowConfirmedLeave || dirty.length === 0 || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>("a[href]");
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const destination = new URL(link.href, window.location.href);
    if (destination.origin !== window.location.origin ||
        (destination.pathname === window.location.pathname && destination.search === window.location.search)) return;
    if (!window.confirm(dirty[0].leaveMessage)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    allowConfirmedLeave = true;
    clearAllDrafts();
    window.location.assign(destination.href);
  }

  function protectHistoryNavigation(event: PopStateEvent) {
    const destinationIndex = navigationEntryIndex();
    if (suppressPopstate) {
      suppressPopstate = false;
      historyIndex = destinationIndex;
      return;
    }
    const dirty = dirtyRegistrations();
    if (allowConfirmedLeave || dirty.length === 0) {
      historyIndex = destinationIndex;
      return;
    }
    if (window.confirm(dirty[0].leaveMessage)) {
      allowConfirmedLeave = true;
      clearAllDrafts();
      historyIndex = destinationIndex;
      return;
    }

    event.stopImmediatePropagation();
    const currentIndex = historyIndex;
    if (currentIndex !== null && destinationIndex !== null) {
      suppressPopstate = true;
      window.history.go(currentIndex - destinationIndex);
    } else {
      // Older browsers do not expose a traversal index. Restore the route/state
      // React is still rendering instead of guessing whether to go back or forward.
      window.history.replaceState(protectedState, "", protectedUrl);
    }
  }

  historyIndex = navigationEntryIndex();
  window.addEventListener("beforeunload", warnBeforeUnload);
  document.addEventListener("click", confirmDashboardNavigation, true);
  window.addEventListener("popstate", protectHistoryNavigation, true);
  removeGlobalListeners = () => {
    window.removeEventListener("beforeunload", warnBeforeUnload);
    document.removeEventListener("click", confirmDashboardNavigation, true);
    window.removeEventListener("popstate", protectHistoryNavigation, true);
    removeGlobalListeners = null;
    historyIndex = null;
    suppressPopstate = false;
    allowConfirmedLeave = false;
    protectedUrl = "";
    protectedState = undefined;
  };
}

function registerGuard(id: symbol, registration: GuardRegistration) {
  const first = registrations.size === 0;
  registrations.set(id, registration);
  if (first && registration.dirtyForms.size > 0) {
    protectedUrl = window.location.href;
    protectedState = window.history.state;
    allowConfirmedLeave = false;
  }
  installGlobalListeners();
  return () => {
    registrations.delete(id);
    if (registrations.size === 0) removeGlobalListeners?.();
  };
}

/** Shares one navigation confirmation across all unsaved forms on the current dashboard page. */
export function useUnsavedDashboardNavigation(leaveMessage: string) {
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const dirtyForms = useRef<Set<string>>(new Set());
  const id = useRef(Symbol("dashboard-unsaved-form"));

  const clearAll = useCallback(() => {
    dirtyForms.current.clear();
    setHasUnsavedChanges(false);
  }, []);

  useEffect(() => registerGuard(id.current, {
    dirtyForms: dirtyForms.current,
    leaveMessage,
    clear: clearAll,
  }), [clearAll, leaveMessage]);

  const markDirty = useCallback((key: string) => {
    if (dirtyForms.current.has(key)) return;
    if (dirtyRegistrations().length === 0) {
      protectedUrl = window.location.href;
      protectedState = window.history.state;
      historyIndex = navigationEntryIndex();
    }
    allowConfirmedLeave = false;
    dirtyForms.current.add(key);
    setHasUnsavedChanges(true);
  }, []);

  const clearDirty = useCallback((key: string) => {
    if (!dirtyForms.current.delete(key)) return;
    setHasUnsavedChanges(dirtyForms.current.size > 0);
  }, []);

  return { dirtyForms, hasUnsavedChanges, markDirty, clearDirty };
}
