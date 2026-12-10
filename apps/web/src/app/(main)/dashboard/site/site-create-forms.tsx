"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { SiteCreateCopy, SiteCreateFormId } from "@/lib/i18n/site-create-copy";

/**
 * One button per create form; a press opens only that form (owner decision 10 Dec 2026).
 * Every form stays mounted, hidden when not chosen, so typed work survives switching between them.
 * A form that hides itself for this role (renders nothing) gets no button.
 * A link to `#<form id>` (from a drawing pin, a report or a notification) opens that form.
 */
export function SiteCreateForms({
  copy,
  forms,
}: {
  copy: SiteCreateCopy;
  forms: readonly { id: SiteCreateFormId; node: ReactNode }[];
}) {
  const [active, setActive] = useState<SiteCreateFormId | null>(null);
  const [usable, setUsable] = useState<ReadonlySet<SiteCreateFormId> | null>(null);
  const holder = useRef<HTMLDivElement>(null);

  // Which forms render anything for this role. They load their own access, so watch for changes.
  useEffect(() => {
    const root = holder.current;
    if (!root) return;
    const measure = () => {
      const next = new Set<SiteCreateFormId>();
      for (const section of root.querySelectorAll<HTMLElement>("section[data-form]")) {
        if (section.childElementCount > 0) next.add(section.dataset.form as SiteCreateFormId);
      }
      setUsable((current) =>
        current && current.size === next.size && [...next].every((id) => current.has(id)) ? current : next,
      );
    };
    measure();
    const observer = new MutationObserver(measure);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  // Open the form a link points at, now and whenever the address's #part changes.
  useEffect(() => {
    const openFromHash = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1));
      const match = forms.find((form) => hash === form.id || hash.startsWith(`${form.id}-`));
      if (!match) return;
      setActive(match.id);
      requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ block: "start" }));
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [forms]);

  const shown = forms.filter((form) => usable === null || usable.has(form.id));

  return (
    <section aria-labelledby="site-create-title" className="grid gap-4 border-b pb-6">
      <div className="grid gap-1">
        <h2 className="text-lg font-semibold" id="site-create-title">
          {copy.title}
        </h2>
        <p className="text-muted-foreground text-sm">{usable !== null && shown.length === 0 ? copy.none : copy.hint}</p>
      </div>
      {shown.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {shown.map((form) => {
            const isOpen = active === form.id;
            return (
              <Button
                aria-controls={form.id}
                aria-expanded={isOpen}
                key={form.id}
                onClick={() => setActive(isOpen ? null : form.id)}
                type="button"
                variant={isOpen ? "default" : "outline"}
              >
                {isOpen ? <X aria-hidden="true" /> : <Plus aria-hidden="true" />}
                {isOpen ? `${copy.close}: ${copy.forms[form.id]}` : copy.forms[form.id]}
              </Button>
            );
          })}
        </div>
      ) : null}
      <div ref={holder}>
        {forms.map((form) => (
          <section className="scroll-mt-16" data-form={form.id} hidden={active !== form.id} id={form.id} key={form.id}>
            {form.node}
          </section>
        ))}
      </div>
    </section>
  );
}
