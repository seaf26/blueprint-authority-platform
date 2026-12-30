"use client";

import { useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { priceRequestsCopy, type SupplierChoice } from "@/lib/purchasing/price-requests";

/** Tick the suppliers to write to. One without an email can be ticked too: the person calls or prints. */
export function SupplierPicker({
  locale,
  id,
  suppliers,
  chosen,
  onChange,
}: {
  locale: DashboardLocale;
  id: string;
  suppliers: readonly SupplierChoice[];
  chosen: readonly string[];
  onChange: (ids: string[]) => void;
}) {
  const copy = priceRequestsCopy[locale].form;
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  // A ticked supplier stays in sight whatever is typed.
  const shown = suppliers.filter(
    (supplier) =>
      chosen.includes(supplier.id) || `${supplier.name} ${supplier.sells ?? ""}`.toLowerCase().includes(wanted),
  );
  return (
    <div className="grid gap-3">
      {suppliers.length > 6 ? (
        <Input
          type="search"
          className="max-w-md"
          aria-label={copy.find}
          placeholder={copy.find}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      ) : null}
      <ul className="grid max-h-80 gap-1 overflow-y-auto sm:grid-cols-2">
        {shown.map((supplier) => (
          <li key={supplier.id}>
            <label
              htmlFor={`${id}-${supplier.id}`}
              className="hover:bg-muted/50 flex min-h-11 cursor-pointer items-start gap-3 rounded-md p-2 text-sm"
            >
              <Checkbox
                id={`${id}-${supplier.id}`}
                className="mt-0.5"
                checked={chosen.includes(supplier.id)}
                onCheckedChange={(on) =>
                  onChange(on === true ? [...chosen, supplier.id] : chosen.filter((entry) => entry !== supplier.id))
                }
              />
              <span className="grid min-w-0">
                <span className="font-medium">
                  <bdi dir="auto">{supplier.name}</bdi>
                </span>
                {supplier.sells ? (
                  <span>
                    <bdi dir="auto">{supplier.sells}</bdi>
                  </span>
                ) : null}
                {supplier.email ? (
                  <span className="text-muted-foreground break-all">
                    <bdi dir="ltr">{supplier.email}</bdi>
                  </span>
                ) : (
                  <span className="text-muted-foreground">{copy.noEmail}</span>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
