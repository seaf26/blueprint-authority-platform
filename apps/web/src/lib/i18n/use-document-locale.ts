"use client";

import { useSyncExternalStore } from "react";

import type { DashboardLocale } from "./dashboard-locale";

// <html lang> only changes on a server render after the locale switch, so there is nothing to subscribe to.
const subscribe = () => () => undefined;
const readDocumentLocale = (): DashboardLocale => (document.documentElement.lang === "ar" ? "ar" : "en");
const serverLocale = (): DashboardLocale => "en";

/**
 * Locale for client-only screens such as error boundaries. The root layout sets <html lang> from the
 * httpOnly `ba_locale` cookie, which client code cannot read directly.
 */
export function useDocumentLocale(): DashboardLocale {
  return useSyncExternalStore(subscribe, readDocumentLocale, serverLocale);
}
