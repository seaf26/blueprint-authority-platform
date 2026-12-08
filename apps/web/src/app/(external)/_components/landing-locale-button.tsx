"use client";

import { type ReactNode, useTransition } from "react";

import { usePathname, useRouter } from "next/navigation";

import { saveDashboardLocale } from "@/app/(main)/dashboard/_components/header/locale-actions";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { otherLanguagePath } from "@/lib/site-paths";

/** Switches to the same page in the other language (each has its own address) and remembers the choice. */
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
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  function switchLocale() {
    startTransition(async () => {
      await saveDashboardLocale(target);
      const next = otherLanguagePath(pathname, target);
      if (next) router.push(next);
      else router.refresh();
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
