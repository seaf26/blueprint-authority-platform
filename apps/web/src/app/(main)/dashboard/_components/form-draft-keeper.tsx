"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { usePathname } from "next/navigation";

import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { myDrafts, readDraftRaw, writeDraft } from "@/lib/form-drafts/form-drafts.client";
import {
  type DraftFieldValue,
  draftKey,
  filledCount,
  isSensitiveField,
  parseDraft,
  sameAsForm,
  serializeDraft,
} from "@/lib/form-drafts/form-drafts.mjs";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { interpolate } from "@/lib/i18n/dashboard-locale";
import { formDraftsCopy, relativeTime } from "@/lib/i18n/form-drafts-copy";

type Field = DraftFieldValue & { el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement };
type Tracked = {
  readonly formKey: string;
  readonly storageKey: string;
  readonly host: HTMLElement;
  readonly mode: "offer" | "saved" | "restored";
  readonly savedAt: number;
  readonly filled: number;
  readonly total: number;
};

const SAVE_DELAY_MS = 600;
const SUBMIT_CHECKS_MS = [5_000, 15_000];

function fieldsOf(form: HTMLFormElement): Field[] {
  const out: Field[] = [];
  const seen = new Map<string, number>();
  let index = 0;
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement))
      continue;
    if (el.closest("[data-no-draft], [data-draft-host]")) continue;
    const type = el instanceof HTMLInputElement ? el.type : el instanceof HTMLTextAreaElement ? "textarea" : "select";
    if (isSensitiveField({ type, name: el.name, id: el.id, autocomplete: el.autocomplete })) continue;
    index += 1;
    const toggle = el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio");
    const base = `${el.name || el.id || `${el.tagName.toLowerCase()}-${index}`}${toggle ? `=${el.value}` : ""}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    out.push({
      k: count === 1 ? base : `${base}~${count}`,
      v: toggle ? (el as HTMLInputElement).checked : el.value,
      el,
    });
  }
  return out;
}

function eligible(form: HTMLFormElement) {
  if (form.closest("[data-no-draft]") || form.getAttribute("role") === "search") return false;
  const fields = fieldsOf(form);
  return (
    fields.length > 0 && fields.some((field) => !(field.el instanceof HTMLInputElement && field.el.type === "search"))
  );
}

/** Short stable text hash, so a form key never carries what was typed or shown. */
function hash(text: string) {
  let value = 5381;
  for (let index = 0; index < text.length; index += 1) value = ((value * 33) ^ text.charCodeAt(index)) >>> 0;
  return value.toString(36);
}

/**
 * Which form on the page this is: its id or name when it has one; otherwise the heading around it and the shape of
 * its fields, so a "raise" form and an "edit" form on the same page never share a draft. Same-looking forms are
 * told apart by their order.
 */
function formKeyOf(form: HTMLFormElement) {
  if (form.id) return `id:${form.id}`;
  const name = form.getAttribute("name") ?? form.getAttribute("aria-label");
  if (name) return `name:${name}`;
  const signature = (target: HTMLFormElement) =>
    hash(
      `${pageTitle(target)}|${fieldsOf(target)
        .map((field) => `${field.k}:${field.el.tagName}`)
        .join(",")}`,
    );
  const own = signature(form);
  const twins = Array.from(document.forms).filter((other) => !other.id && signature(other) === own);
  return `s:${own}:${twins.indexOf(form)}`;
}

/** A name people recognise: the form's own label, the heading of the card or dialog around it, the page heading, or the tab title without the product name. */
function pageTitle(form: HTMLFormElement) {
  const own = form.getAttribute("aria-label")?.trim();
  if (own) return own;
  for (let node: Element | null = form; node && node !== document.body; node = node.parentElement) {
    const heading = node.querySelector("h1, h2, h3, [data-slot=card-title], [data-slot=dialog-title]");
    const text = heading?.textContent?.trim();
    if (text && !form.contains(heading)) return text;
  }
  const page = document.querySelector("h1")?.textContent?.trim();
  return page || document.title.replace(/\s*[|·–-]\s*Blueprint Authority\s*$/, "");
}

function setValue(el: Field["el"], value: string | boolean) {
  if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
    if (el.checked !== value) el.click();
    return;
  }
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, String(value));
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * Keeps what a person types in any dashboard form on this device, so leaving the page never loses it (owner request
 * 9 Dec 2026). Coming back offers "Carry on" or "Start again"; nothing is put back without that press. Passwords, codes,
 * card and bank fields and files are never kept. A form marked data-no-draft is left alone.
 */
export function FormDraftKeeper({ accountId, locale }: { accountId: string; locale: DashboardLocale }) {
  const pathname = usePathname();
  const copy = formDraftsCopy[locale];
  const [tracked, setTracked] = useState<Tracked[]>([]);
  const forms = useRef(new WeakMap<HTMLFormElement, string>());
  /** What each form showed when it first appeared, so only fields the person changed count as filled. */
  const baselines = useRef(new WeakMap<HTMLFormElement, Map<string, string | boolean>>());
  const offering = useRef(new Set<string>());
  const restoring = useRef(false);
  const timers = useRef(new Map<string, number>());

  const hostFor = useCallback((form: HTMLFormElement) => {
    const existing = form.querySelector<HTMLElement>(":scope > [data-draft-host]");
    if (existing) return existing;
    const host = document.createElement("div");
    host.setAttribute("data-draft-host", "");
    form.prepend(host);
    return host;
  }, []);

  const upsert = useCallback((entry: Tracked) => {
    setTracked((list) => [...list.filter((item) => item.formKey !== entry.formKey), entry]);
  }, []);

  useEffect(() => {
    const path = `${pathname}${window.location.search}`;
    myDrafts(accountId);
    forms.current = new WeakMap();
    baselines.current = new WeakMap();
    offering.current = new Set();
    setTracked([]);

    const scan = () => {
      for (const form of Array.from(document.forms)) {
        if (forms.current.has(form) || !eligible(form)) continue;
        const formKey = formKeyOf(form);
        forms.current.set(form, formKey);
        baselines.current.set(form, new Map(fieldsOf(form).map((field) => [field.k, field.v])));
        const storageKey = draftKey(accountId, path, formKey);
        const draft = parseDraft(readDraftRaw(storageKey), accountId, Date.now());
        if (!draft) continue;
        if (sameAsForm(draft.fields, fieldsOf(form))) {
          writeDraft(storageKey, null);
          continue;
        }
        offering.current.add(formKey);
        upsert({
          formKey,
          storageKey,
          host: hostFor(form),
          mode: "offer",
          savedAt: draft.savedAt,
          filled: filledCount(draft.fields),
          total: draft.total,
        });
      }
    };

    const save = (form: HTMLFormElement) => {
      const formKey = forms.current.get(form);
      if (!formKey || offering.current.has(formKey) || !form.isConnected) return;
      const baseline = baselines.current.get(form);
      const fields = fieldsOf(form).map(({ k, v }) => ({ k, v, c: baseline ? baseline.get(k) !== v : true }));
      const now = Date.now();
      const storageKey = draftKey(accountId, path, formKey);
      const raw = serializeDraft({
        accountId,
        path,
        formKey,
        title: pageTitle(form),
        fields,
        total: fields.length,
        now,
      });
      writeDraft(storageKey, raw);
      if (raw === null) return;
      upsert({
        formKey,
        storageKey,
        host: hostFor(form),
        mode: "saved",
        savedAt: now,
        filled: filledCount(fields),
        total: fields.length,
      });
    };

    const onEdit = (event: Event) => {
      if (restoring.current || !event.isTrusted) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const form = target.closest("form");
      if (!form) return;
      if (!forms.current.has(form)) scan();
      const formKey = forms.current.get(form);
      if (!formKey) return;
      window.clearTimeout(timers.current.get(formKey));
      timers.current.set(
        formKey,
        window.setTimeout(() => save(form), SAVE_DELAY_MS),
      );
    };

    // A form that was sent and then went away (or was emptied) is done with; one still showing its values may have
    // been refused, so its draft stays.
    const onSubmit = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      const formKey = forms.current.get(form);
      if (!formKey || offering.current.has(formKey)) return;
      window.clearTimeout(timers.current.get(formKey));
      const storageKey = draftKey(accountId, path, formKey);
      for (const delay of SUBMIT_CHECKS_MS) {
        window.setTimeout(() => {
          const baseline = baselines.current.get(form);
          const untouched =
            baseline !== undefined && fieldsOf(form).every((field) => baseline.get(field.k) === field.v);
          if (!form.isConnected || untouched) {
            writeDraft(storageKey, null);
            setTracked((list) => list.filter((item) => item.storageKey !== storageKey));
          }
        }, delay);
      }
    };

    scan();
    let pending = 0;
    const observer = new MutationObserver(() => {
      window.clearTimeout(pending);
      pending = window.setTimeout(scan, 300);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("input", onEdit, true);
    document.addEventListener("change", onEdit, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      observer.disconnect();
      window.clearTimeout(pending);
      document.removeEventListener("input", onEdit, true);
      document.removeEventListener("change", onEdit, true);
      document.removeEventListener("submit", onSubmit, true);
      for (const host of Array.from(document.querySelectorAll("[data-draft-host]"))) host.remove();
    };
    // The search part of the address is read inside: a new page means a new pathname here.
  }, [accountId, pathname, hostFor, upsert]);

  const carryOn = (entry: Tracked) => {
    const form = entry.host.closest("form");
    const draft = parseDraft(readDraftRaw(entry.storageKey), accountId, Date.now());
    offering.current.delete(entry.formKey);
    if (form && draft) {
      const byKey = new Map(fieldsOf(form).map((field) => [field.k, field.el]));
      restoring.current = true;
      try {
        for (const field of draft.fields) {
          const el = byKey.get(field.k);
          if (el) setValue(el, field.v);
        }
      } finally {
        restoring.current = false;
      }
    }
    upsert({ ...entry, mode: "restored" });
  };

  const startAgain = (entry: Tracked) => {
    offering.current.delete(entry.formKey);
    writeDraft(entry.storageKey, null);
    setTracked((list) => list.filter((item) => item.formKey !== entry.formKey));
  };

  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const clock = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { timeStyle: "short" });

  return (
    <>
      {tracked.map((entry) =>
        entry.host.isConnected
          ? createPortal(
              entry.mode === "offer" ? (
                <div
                  className="bg-muted/60 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3"
                  role="status"
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="text-sm font-semibold">{copy.backTitle}</p>
                    <p className="text-muted-foreground text-[0.8125rem]">
                      {interpolate(copy.backNote, {
                        when: relativeTime(entry.savedAt, Date.now(), locale),
                        filled: numbers.format(entry.filled),
                        total: numbers.format(entry.total),
                      })}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button className="min-h-10" onClick={() => carryOn(entry)} type="button">
                      {copy.carryOn}
                    </Button>
                    <Button className="min-h-10" onClick={() => startAgain(entry)} type="button" variant="outline">
                      {copy.startAgain}
                    </Button>
                  </div>
                </div>
              ) : (
                <p aria-live="polite" className="text-muted-foreground mb-3 text-xs">
                  {entry.mode === "restored"
                    ? copy.restored
                    : interpolate(copy.savedAt, { time: clock.format(entry.savedAt) })}
                </p>
              ),
              entry.host,
              entry.storageKey,
            )
          : null,
      )}
    </>
  );
}
