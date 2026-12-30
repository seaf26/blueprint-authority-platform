"use client";

import type { ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Fields big enough for a thumb at the gate. */
export function TextField({
  id,
  label,
  hint,
  bad = false,
  value,
  onChange,
  ...input
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  bad?: boolean;
  value: string;
  inputMode?: "decimal";
  maxLength?: number;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id} className="leading-5">
        {label}
      </Label>
      <Input
        id={id}
        dir={input.inputMode ? undefined : "auto"}
        autoComplete="off"
        className="max-sm:h-11"
        aria-invalid={bad ? true : undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...input}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** The phone's own list, so long material names stay readable. */
export function Choice({
  id,
  label,
  pick,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  pick: string;
  value: string;
  options: { value: string; text: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        className="border-input bg-background h-11 w-full min-w-0 rounded-md border px-3 text-sm sm:h-9"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{pick}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.text}
          </option>
        ))}
      </select>
    </div>
  );
}
