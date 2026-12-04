import Link from "next/link";

import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { landingCopy } from "@/lib/i18n/landing-copy";

export function Closing({ copy }: { copy: (typeof landingCopy)["en"]["closing"] }) {
  return (
    <section aria-labelledby="closing-title">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-6 px-4 py-14 sm:px-6 sm:py-20 md:flex-row md:items-center md:justify-between">
        <div className="flex max-w-xl flex-col gap-2">
          <h2 className="text-balance font-semibold text-2xl tracking-tight" id="closing-title">
            {copy.title}
          </h2>
          <p className="text-muted-foreground leading-7">{copy.body}</p>
        </div>
        <Button asChild className="h-10 px-4" size="lg">
          <Link href="/auth/v2/login" prefetch={false}>
            {copy.action}
            <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" data-icon="inline-end" />
          </Link>
        </Button>
      </div>
    </section>
  );
}
