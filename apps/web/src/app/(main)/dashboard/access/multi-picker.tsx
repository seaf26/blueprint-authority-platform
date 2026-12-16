"use client";

import { useId, useMemo, useState } from "react";

import { Check, ChevronDown, Search, X } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type PickerOption = { value: string; label: string; detail?: string | null; group?: string };

type PickerCopy = {
  search: string;
  noMatch: string;
  selectAll: string;
  clearAll: string;
  selectedCount: string;
  remove: string;
};

/** What the closed picker shows: the one chosen name, or how many are chosen. */
function triggerText(value: string[], byValue: Map<string, PickerOption>, copy: PickerCopy) {
  if (value.length === 0) return null;
  if (value.length === 1) return byValue.get(value[0] ?? "")?.label ?? null;
  return copy.selectedCount.replace("{count}", String(value.length));
}

/** A list you can tick several entries in: search box, grouped tick boxes, and the chosen ones shown as chips. */
export function MultiPicker({
  label,
  placeholder,
  options,
  value,
  onChange,
  copy,
  disabled = false,
  single = false,
}: {
  label: string;
  placeholder: string;
  options: PickerOption[];
  value: string[];
  onChange: (next: string[]) => void;
  copy: PickerCopy;
  disabled?: boolean;
  /** One choice only: no tick boxes or chips, and the list closes on a pick. */
  single?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const chosen = new Set(value);
  const byValue = useMemo(() => new Map(options.map((option) => [option.value, option])), [options]);

  const needle = query.trim().toLocaleLowerCase();
  const visible =
    needle === ""
      ? options
      : options.filter((option) => `${option.label} ${option.detail ?? ""}`.toLocaleLowerCase().includes(needle));
  const groups: { name: string; items: PickerOption[] }[] = [];
  for (const option of visible) {
    const name = option.group ?? "";
    const last = groups.at(-1);
    if (last && last.name === name) last.items.push(option);
    else groups.push({ name, items: [option] });
  }

  const toggle = (optionValue: string) => {
    if (single) {
      onChange([optionValue]);
      setOpen(false);
      setQuery("");
      return;
    }
    onChange(chosen.has(optionValue) ? value.filter((item) => item !== optionValue) : [...value, optionValue]);
  };
  const allVisibleChosen = visible.length > 0 && visible.every((option) => chosen.has(option.value));
  const shown = triggerText(value, byValue, copy);

  return (
    <div className="grid content-start gap-1.5 text-sm">
      <span id={`${id}-label`}>{label}</span>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
      >
        <PopoverTrigger asChild disabled={disabled}>
          <button
            type="button"
            aria-labelledby={`${id}-label ${id}-value`}
            className="flex min-h-10 w-full items-center gap-2 rounded-md border bg-background px-3 py-2 text-start text-sm outline-none transition-colors hover:bg-muted/40 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span id={`${id}-value`} className={`min-w-0 flex-1 truncate ${shown ? "" : "text-muted-foreground"}`}>
              {shown ?? placeholder}
            </span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 gap-0 p-0">
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={copy.search}
              aria-label={copy.search}
              className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          {single ? null : (
            <div className="flex items-center justify-between gap-2 border-b px-3 py-1.5 text-xs">
              <span className="text-muted-foreground">
                {copy.selectedCount.replace("{count}", String(value.length))}
              </span>
              <span className="flex gap-1">
                <button
                  type="button"
                  className="rounded px-2 py-1 font-medium hover:bg-muted disabled:opacity-50"
                  disabled={visible.length === 0 || allVisibleChosen}
                  onClick={() => onChange([...new Set([...value, ...visible.map((option) => option.value)])])}
                >
                  {copy.selectAll}
                </button>
                <button
                  type="button"
                  className="rounded px-2 py-1 font-medium hover:bg-muted disabled:opacity-50"
                  disabled={value.length === 0}
                  onClick={() => onChange([])}
                >
                  {copy.clearAll}
                </button>
              </span>
            </div>
          )}
          <div className="max-h-72 overflow-y-auto p-1">
            {visible.length === 0 ? (
              <p className="px-3 py-6 text-center text-muted-foreground text-sm">{copy.noMatch}</p>
            ) : null}
            {groups.map((group) => (
              <div key={group.name || "none"}>
                {group.name ? (
                  <p className="px-2 pt-2 pb-1 font-medium text-muted-foreground text-xs">{group.name}</p>
                ) : null}
                {group.items.map((option) => {
                  const checked = chosen.has(option.value);
                  const box = single
                    ? `text-foreground ${checked ? "opacity-100" : "opacity-0"}`
                    : `rounded-[4px] border ${checked ? "border-primary bg-primary text-primary-foreground" : "border-input text-transparent"}`;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={checked}
                      onClick={() => toggle(option.value)}
                      className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-start outline-none hover:bg-muted focus-visible:bg-muted aria-pressed:bg-primary/5"
                    >
                      <span className={`flex size-4 shrink-0 items-center justify-center ${box}`} aria-hidden>
                        <Check className="size-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{option.label}</span>
                        {option.detail ? (
                          <span className="block truncate text-muted-foreground text-xs">
                            <bdi>{option.detail}</bdi>
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      {single || value.length < 2 ? null : (
        <ul className="flex flex-wrap gap-1.5" aria-label={label}>
          {value.map((item) => {
            const option = byValue.get(item);
            if (!option) return null;
            return (
              <li
                key={item}
                className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted py-0.5 ps-2 pe-0.5 font-medium text-xs"
              >
                <span className="truncate">{option.label}</span>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={copy.remove.replace("{name}", option.label)}
                  className="rounded p-1 opacity-60 hover:bg-background hover:opacity-100 disabled:opacity-30"
                  onClick={() => toggle(item)}
                >
                  <X className="size-3" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
