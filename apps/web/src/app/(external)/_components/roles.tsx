import { Building2, DraftingCompass, HardHat } from "lucide-react";

import type { landingCopy } from "@/lib/i18n/landing-copy";

const ROLE_ICONS = [Building2, DraftingCompass, HardHat] as const;

export function Roles({ copy }: { copy: (typeof landingCopy)["en"]["roles"] }) {
  return (
    <section aria-labelledby="roles-title" className="border-b bg-muted/40">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-14 sm:px-6 sm:py-20">
        <div className="flex max-w-2xl flex-col gap-3">
          <p className="font-medium text-muted-foreground text-sm">{copy.eyebrow}</p>
          <h2 className="text-balance font-semibold text-2xl tracking-tight sm:text-3xl" id="roles-title">
            {copy.title}
          </h2>
        </div>
        <ul className="grid gap-4 md:grid-cols-3">
          {copy.items.map((role, index) => {
            const Icon = ROLE_ICONS[index] ?? Building2;
            return (
              <li className="flex flex-col gap-4 rounded-2xl border bg-background p-6 shadow-xs" key={role.name}>
                <span className="flex size-10 items-center justify-center rounded-lg border bg-muted/60">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <h3 className="font-semibold text-lg tracking-tight">{role.name}</h3>
                <p className="text-muted-foreground text-sm leading-6">{role.body}</p>
                <div className="mt-auto border-t pt-3">
                  <p className="font-medium text-muted-foreground text-xs">{copy.worksInLabel}</p>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {role.works.map((area) => (
                      <li className="rounded-md border bg-muted/60 px-2 py-0.5 text-xs" key={area}>
                        {area}
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
