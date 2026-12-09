"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type Buildup, type BuildupList, money, numberFrom, ratesCopy, sendRates } from "@/lib/company/rates";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

const box = "h-9 w-full rounded-md border bg-background px-2 text-sm";

export function BuildupListView({ locale, initial }: { locale: DashboardLocale; initial: BuildupList }) {
  const copy = ratesCopy[locale];
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [reference, setReference] = useState("");
  const [currency, setCurrency] = useState("EGP");
  const [overhead, setOverhead] = useState("10");
  const [profit, setProfit] = useState("8");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    const result = await sendRates<Buildup>(
      "/api/company/price-buildups",
      "POST",
      {
        buildup: {
          title: title.trim(),
          reference: reference.trim() || null,
          currency: currency.trim().toUpperCase(),
          overheadPct: numberFrom(overhead) ?? 0,
          profitPct: numberFrom(profit) ?? 0,
          lines: [],
        },
        recordVersion: 0,
      },
      copy,
    );
    setBusy(false);
    if (result.ok) router.push(`/dashboard/company/price-buildups/${result.data.id}`);
    else setError(result.error);
  }

  return (
    <div className="flex flex-col gap-4">
      {initial.canEdit && open ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{copy.newBuildup}</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-3 md:grid-cols-5"
              onSubmit={(event) => {
                event.preventDefault();
                void create();
              }}
            >
              <label className="flex flex-col gap-1 text-sm md:col-span-2">
                {copy.title}
                <input
                  className={box}
                  dir="auto"
                  required
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                {copy.reference}
                <input
                  className={box}
                  dir="auto"
                  maxLength={120}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                {copy.overheadPct}
                <input
                  className={box}
                  dir="ltr"
                  inputMode="decimal"
                  value={overhead}
                  onChange={(e) => setOverhead(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                {copy.profitPct}
                <input
                  className={box}
                  dir="ltr"
                  inputMode="decimal"
                  value={profit}
                  onChange={(e) => setProfit(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                {copy.currency}
                <input
                  className={box}
                  dir="ltr"
                  required
                  pattern="[A-Za-z]{3}"
                  maxLength={3}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                />
              </label>
              <div className="flex items-end gap-2 md:col-span-4">
                <Button type="submit" disabled={busy}>
                  {busy ? copy.saving : copy.create}
                </Button>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  {copy.cancel}
                </Button>
              </div>
              {error ? (
                <p role="alert" className="text-destructive text-sm md:col-span-5">
                  {error}
                </p>
              ) : null}
            </form>
          </CardContent>
        </Card>
      ) : null}
      {initial.canEdit && !open ? (
        <Button type="button" className="w-fit" onClick={() => setOpen(true)}>
          {copy.newBuildup}
        </Button>
      ) : null}
      {initial.canEdit ? null : <p className="rounded-md border border-dashed p-3 text-sm">{copy.readOnly}</p>}
      {initial.buildups.length === 0 ? (
        <p className="text-muted-foreground text-sm">{copy.noBuildups}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="px-2 py-2 text-start font-medium">{copy.title}</th>
                <th className="px-2 py-2 text-start font-medium">{copy.reference}</th>
                <th className="px-2 py-2 text-end font-medium">{copy.lines}</th>
                <th className="px-2 py-2 text-end font-medium">{copy.unpriced}</th>
                <th className="px-2 py-2 text-end font-medium">{copy.total}</th>
                <th className="px-2 py-2 text-start font-medium">{copy.updated}</th>
              </tr>
            </thead>
            <tbody>
              {initial.buildups.map((buildup) => (
                <tr key={buildup.id} className="border-t">
                  <td className="px-2 py-2">
                    <Link
                      className="underline-offset-4 hover:underline"
                      href={`/dashboard/company/price-buildups/${buildup.id}`}
                    >
                      <bdi dir="auto">{buildup.title}</bdi>
                    </Link>
                  </td>
                  <td className="px-2 py-2" dir="auto">
                    {buildup.reference ?? "—"}
                  </td>
                  <td className="px-2 py-2 text-end">
                    {buildup.lineCount.toLocaleString(locale === "ar" ? "ar-EG" : "en-GB")}
                  </td>
                  <td className="px-2 py-2 text-end">
                    {buildup.unpriced.toLocaleString(locale === "ar" ? "ar-EG" : "en-GB")}
                  </td>
                  <td className="px-2 py-2 text-end font-medium">
                    <bdi dir="ltr">
                      {buildup.currency} {money(buildup.total, locale)}
                    </bdi>
                  </td>
                  <td className="px-2 py-2">
                    <bdi dir="ltr">{buildup.updatedAt.slice(0, 16)}</bdi>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
