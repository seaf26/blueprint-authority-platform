"use client";

import { useEffect } from "react";

/**
 * Puts `data-required` on the label of every control the browser or the page marks required
 * (`required` or `aria-required="true"`), so the rules in globals.css can draw the red star everywhere:
 * "true" = the label sits beside its control (star after the text), "wrap" = the label wraps its control
 * (star hangs at the start edge, because the text cannot be touched without upsetting React).
 * It only sets an attribute on the label — React never owns that — and skips labels that already carry a
 * <RequiredMark />.
 */
const CONTROLS = "input[required], select[required], textarea[required], [aria-required='true']";
const SKIP_TYPES = new Set(["hidden", "checkbox", "radio", "button", "submit", "reset"]);

function labelsOf(control: Element): HTMLLabelElement[] {
  const found = new Set<HTMLLabelElement>();
  const native = (control as HTMLInputElement).labels;
  if (native) for (const label of Array.from(native)) found.add(label);
  for (const id of (control.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean)) {
    const target = document.getElementById(id);
    if (target instanceof HTMLLabelElement) found.add(target);
  }
  return [...found];
}

function wanted(): Map<HTMLLabelElement, "true" | "wrap"> {
  const out = new Map<HTMLLabelElement, "true" | "wrap">();
  for (const control of Array.from(document.querySelectorAll(CONTROLS))) {
    if (control instanceof HTMLInputElement && SKIP_TYPES.has(control.type)) continue;
    for (const label of labelsOf(control)) {
      if (label.querySelector("[data-required-mark]")) continue;
      out.set(label, label.contains(control) ? "wrap" : "true");
    }
  }
  return out;
}

function apply() {
  const next = wanted();
  for (const label of Array.from(document.querySelectorAll("label[data-required]"))) {
    if (!next.has(label as HTMLLabelElement)) label.removeAttribute("data-required");
  }
  for (const [label, kind] of next) if (label.dataset.required !== kind) label.dataset.required = kind;
}

export function RequiredFieldMarker() {
  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(apply);
    };
    apply();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["required", "aria-required", "for", "id", "aria-labelledby"],
    });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
