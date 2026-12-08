"use client";

import { type ReactNode, useTransition } from "react";

import { useRouter } from "next/navigation";

import { saveDashboardLocale } from "@/app/(main)/dashboard/_components/header/locale-actions";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Switches the whole site to the given language and remembers the choice. */
export function LandingLocaleButton({
  target,
  label,
  className,
  children,
}: {
  target: DashboardLocale;
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function switchLocale() {
    startTransition(async () => {
      await saveDashboardLocale(target);
      router.refresh();
    });
  }

  return (
    <button
      aria-label={label}
      className={className}
      disabled={isPending}
      lang={target}
      onClick={switchLocale}
      type="button"
    >
      {children}
    </button>
  );
}
