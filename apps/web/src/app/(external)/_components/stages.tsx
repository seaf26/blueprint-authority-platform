import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { landingCopy } from "@/lib/i18n/landing-copy";

import { formatStageNumber } from "./stage-number";

export function Stages({ copy, locale }: { copy: (typeof landingCopy)["en"]["stages"]; locale: DashboardLocale }) {
  return (
    <section aria-labelledby="stages-title" className="scroll-mt-16 border-b" id="stages">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-14 sm:px-6 sm:py-20">
        <div className="flex max-w-2xl flex-col gap-3">
          <p className="font-medium text-muted-foreground text-sm">{copy.eyebrow}</p>
          <h2 className="text-balance font-semibold text-2xl tracking-tight sm:text-3xl" id="stages-title">
            {copy.title}
          </h2>
          <p className="text-pretty text-muted-foreground leading-7">{copy.body}</p>
        </div>
        <ol
          aria-label={copy.listLabel}
          className="grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-3"
        >
          {copy.items.map((stage, index) => (
            <li className="flex flex-col gap-3 bg-background p-6" key={stage.name}>
              <span className="font-medium text-muted-foreground text-sm tabular-nums">
                {formatStageNumber(index + 1, locale)}
              </span>
              <h3 className="font-semibold text-lg tracking-tight">{stage.name}</h3>
              <p className="text-muted-foreground text-sm leading-6">{stage.body}</p>
              <p className="mt-auto border-t pt-3 text-sm leading-6">
                <span className="block font-medium text-muted-foreground text-xs">{copy.keptLabel}</span>
                {stage.kept}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
