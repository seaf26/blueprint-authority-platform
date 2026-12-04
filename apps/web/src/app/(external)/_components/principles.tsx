import { FileCheck2, Languages, ShieldCheck } from "lucide-react";

import type { landingCopy } from "@/lib/i18n/landing-copy";

const PRINCIPLE_ICONS = [ShieldCheck, FileCheck2, Languages] as const;

export function Principles({ copy }: { copy: (typeof landingCopy)["en"]["principles"] }) {
  return (
    <section aria-labelledby="principles-title" className="border-b">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-14 sm:px-6 sm:py-20">
        <h2 className="font-medium text-muted-foreground text-sm" id="principles-title">
          {copy.eyebrow}
        </h2>
        <ul className="grid gap-10 md:grid-cols-3">
          {copy.items.map((item, index) => {
            const Icon = PRINCIPLE_ICONS[index] ?? ShieldCheck;
            return (
              <li className="flex flex-col gap-3" key={item.name}>
                <Icon aria-hidden="true" className="size-5" />
                <h3 className="font-semibold text-lg tracking-tight">{item.name}</h3>
                <p className="text-muted-foreground text-sm leading-6">{item.body}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
