"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type SectionTab = {
  id: string;
  label: string;
  href: string /** Paths under this one also count (records). */;
  nested?: boolean;
};

/** The pages of one project stage as a row of tabs under the place bar; only pages the person can open are passed in. */
export function SectionTabs({ label, tabs }: { label: string; tabs: readonly SectionTab[] }) {
  const pathname = usePathname();
  if (tabs.length < 2) return null;
  const isOn = (tab: SectionTab) => {
    const base = tab.href.split(/[?#]/, 1)[0] ?? tab.href;
    return pathname === base || (tab.nested === true && pathname.startsWith(`${base}/`));
  };
  return (
    <nav aria-label={label} className="mx-auto mb-6 w-full max-w-[1200px] overflow-x-auto overflow-y-hidden border-b">
      <ul className="flex min-w-max gap-1">
        {tabs.map((tab) => {
          const on = isOn(tab);
          return (
            <li key={tab.id}>
              <Link
                aria-current={on ? "page" : undefined}
                className={`relative -mb-px flex min-h-11 items-center border-b-2 px-3 text-sm transition-colors ${
                  on
                    ? "border-primary text-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground border-transparent"
                }`}
                href={tab.href}
                prefetch={false}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
