"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";
import { interpolate } from "@/lib/i18n/dashboard-locale";
import type { TenderAccessWords } from "@/lib/i18n/tender-access-copy";

export type ContractorCompany = { companyId: string; label: string };

/** Tick list of contractor companies with a search box (spec 360). */
export function CompanyPicker({
  companies,
  picked,
  onChange,
  words,
  exclude = [],
}: {
  companies: ContractorCompany[] | null | "failed";
  picked: string[];
  onChange: (ids: string[]) => void;
  words: TenderAccessWords;
  exclude?: string[];
}) {
  const [query, setQuery] = useState("");
  if (companies === "failed") return <p className="text-destructive text-sm">{words.loadFailed}</p>;
  if (companies === null) return <p className="text-muted-foreground text-sm">…</p>;
  const open = companies.filter((company) => !exclude.includes(company.companyId));
  if (companies.length === 0) return <p className="text-muted-foreground text-sm">{words.noCompanies}</p>;
  if (open.length === 0) return <p className="text-muted-foreground text-sm">{words.allInvited}</p>;
  const needle = query.trim().toLowerCase();
  const shown = needle ? open.filter((company) => company.label.toLowerCase().includes(needle)) : open;
  const toggle = (id: string, on: boolean) =>
    onChange(on ? [...picked.filter((item) => item !== id), id] : picked.filter((item) => item !== id));
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={words.search}
          aria-label={words.search}
          className="max-w-xs"
        />
        <span className="text-muted-foreground text-sm" role="status">
          {interpolate(words.picked, { n: picked.length })}
        </span>
      </div>
      <ul className="grid max-h-72 gap-1 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
        {shown.length === 0 ? <li className="text-muted-foreground p-2 text-sm">{words.noMatch}</li> : null}
        {shown.map((company) => (
          <li key={company.companyId}>
            <label className="hover:bg-muted flex cursor-pointer items-center gap-2 rounded-md p-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary size-4"
                checked={picked.includes(company.companyId)}
                onChange={(event) => toggle(company.companyId, event.target.checked)}
              />
              <bdi dir="auto">{company.label}</bdi>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Reads the invitable contractor companies; null while loading. */
export async function loadContractorCompanies(): Promise<ContractorCompany[] | "failed"> {
  try {
    const response = await fetch("/api/contractor-companies", { credentials: "same-origin", cache: "no-store" });
    const body = await response.json();
    const items = body?.data?.items;
    if (!response.ok || !Array.isArray(items)) return "failed";
    return items.filter((item: unknown): item is ContractorCompany => {
      const row = item as Partial<ContractorCompany> | null;
      return typeof row?.companyId === "string" && typeof row.label === "string";
    });
  } catch {
    return "failed";
  }
}
