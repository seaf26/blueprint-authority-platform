"use server";

import { cookies } from "next/headers";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

export async function saveDashboardLocale(locale: DashboardLocale) {
  if (locale !== "en" && locale !== "ar") return;
  (await cookies()).set("ba_locale", locale, {
    httpOnly: true,
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}
