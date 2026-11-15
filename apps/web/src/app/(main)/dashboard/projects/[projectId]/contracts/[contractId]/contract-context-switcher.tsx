"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { Check, FileStack } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { interpolate, type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

export function ContractContextSwitcher({
  projectId,
  contractId,
  contracts,
  locale,
}: {
  projectId: string;
  contractId: string;
  contracts: ReadonlyArray<string>;
  locale: DashboardLocale;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const copy = dashboardMessages[locale].nav;
  const contractSegment = `/contracts/${encodeURIComponent(contractId)}`;
  if (!pathname.includes(contractSegment)) return null;
  const downstreamPath = pathname.slice(pathname.indexOf(contractSegment) + contractSegment.length);
  const query = searchParams.toString();
  const destinationSuffix = `${downstreamPath}${query ? `?${query}` : ""}`;
  const contractNumber = (id: string) =>
    interpolate(copy.contractContext, {
      number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(contracts.indexOf(id) + 1),
    });

  return (
    <div className="mb-4 flex min-w-0 items-center gap-2" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      <Button asChild className="min-w-0 justify-start gap-2" size="sm" variant="outline">
        <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`} prefetch={false}>
          <FileStack aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">{copy.projectContext}</span>
        </Link>
      </Button>
      {contracts.length > 1 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button aria-label={copy.chooseContract} className="max-w-56 min-w-0 justify-start" size="sm" variant="ghost">
              <span className="truncate">{contractNumber(contractId)}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-[min(70vh,28rem)] min-w-56 overflow-y-auto">
            <p className="px-2 py-1.5 text-muted-foreground text-xs">{copy.contractsForProject}</p>
            {contracts.map((id) => (
              <DropdownMenuItem asChild key={id}>
                <Link
                  href={`/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(id)}${destinationSuffix}`}
                  prefetch={false}
                >
                  <span className="min-w-0 flex-1 truncate">{contractNumber(id)}</span>
                  {id === contractId ? <Check aria-hidden="true" className="size-4 shrink-0" /> : null}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <span className="truncate text-muted-foreground text-sm">{contractNumber(contractId)}</span>
      )}
    </div>
  );
}
