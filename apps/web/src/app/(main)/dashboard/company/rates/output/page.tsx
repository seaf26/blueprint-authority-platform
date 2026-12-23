import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { plain, ratesCopy } from "@/lib/company/rates";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { outputCheck } from "@/server/company-rates";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${ratesCopy[locale].outputTitle} | Blueprint Authority` };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function Variance({ value, locale }: { value: number | null; locale: "en" | "ar" }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  let tone = "";
  if (value <= -15) tone = "text-destructive";
  else if (value >= 0) tone = "text-emerald-700 dark:text-emerald-400";
  return (
    <bdi dir="ltr" className={`font-medium ${tone}`}>
      {value > 0 ? "+" : ""}
      {plain(value, locale, 1)}%
    </bdi>
  );
}

/** The contractor's own daily-report output against its private crew norms (spec 346). */
export default async function Page({ searchParams }: { searchParams: Promise<{ contractId?: string }> }) {
  const { contractId: asked } = await searchParams;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = ratesCopy[locale];
  const first = await outputCheck(handle, asked && UUID.test(asked) ? asked : null);
  const contractId = first?.contractId ?? first?.contracts[0]?.id ?? null;
  const data = first && !first.contractId && contractId ? await outputCheck(handle, contractId) : first;
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.outputTitle}
        description={copy.outputIntro}
        actions={
          data ? (
            <Button asChild variant="outline">
              <Link href="/dashboard/company/rates">{copy.libraryLink}</Link>
            </Button>
          ) : undefined
        }
      />
      {data ? (
        <>
          {data.contracts.length > 1 ? (
            <form className="flex flex-wrap items-end gap-2" action="/dashboard/company/rates/output">
              <label className="flex flex-col gap-1 text-sm">
                {copy.chooseContract}
                <select
                  name="contractId"
                  defaultValue={contractId ?? ""}
                  className="bg-background h-9 rounded-md border px-2 text-sm"
                >
                  {data.contracts.map((contract) => (
                    <option key={contract.id} value={contract.id}>
                      {contract.project}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit" variant="outline">
                {copy.open}
              </Button>
            </form>
          ) : (
            <p className="text-sm">
              {copy.chooseContract}: <bdi dir="auto">{data.contracts[0]?.project ?? "—"}</bdi>
            </p>
          )}
          {data.rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.noRows}</p>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{copy.summary}</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-muted-foreground">
                        <th className="px-2 py-1 text-start font-medium">{copy.code}</th>
                        <th className="px-2 py-1 text-start font-medium">{copy.description}</th>
                        <th className="px-2 py-1 text-end font-medium">{copy.days}</th>
                        <th className="px-2 py-1 text-end font-medium">{copy.done}</th>
                        <th className="px-2 py-1 text-end font-medium">{copy.perCrewDay}</th>
                        <th className="px-2 py-1 text-end font-medium">{copy.outputPerDay}</th>
                        <th className="px-2 py-1 text-end font-medium">{copy.variance}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.summary.map((line) => (
                        <tr key={line.rateItemId} className="border-t">
                          <td className="px-2 py-1 font-mono text-xs whitespace-nowrap" dir="ltr">
                            {line.code}
                          </td>
                          <td className="px-2 py-1" dir="auto">
                            {line.description}
                          </td>
                          <td className="px-2 py-1 text-end">{plain(line.days, locale)}</td>
                          <td className="px-2 py-1 text-end">
                            {plain(line.quantity, locale)} <bdi dir="auto">{line.unit}</bdi>
                          </td>
                          <td className="px-2 py-1 text-end">{plain(line.perCrewDay, locale)}</td>
                          <td className="px-2 py-1 text-end">{plain(line.outputPerDay, locale)}</td>
                          <td className="px-2 py-1 text-end">
                            <Variance value={line.variancePct} locale={locale} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{copy.byDay}</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-muted-foreground">
                        <th className="px-2 py-1 text-start font-medium">{copy.date}</th>
                        <th className="px-2 py-1 text-start font-medium">{copy.activity}</th>
                        <th className="px-2 py-1 text-start font-medium">{copy.rateItem}</th>
                        <th className="px-2 py-1 text-end font-medium">{copy.done}</th>
                        <th className="px-2 py-1 text-end font-medium">{copy.crews}</th>
                        <th className="px-2 py-1 text-end font-medium">{copy.norm}</th>
                        <th className="px-2 py-1 text-end font-medium">{copy.variance}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.map((row, index) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: one report can hold the same item twice.
                        <tr key={`${row.reportId}-${index}`} className="border-t align-top">
                          <td className="px-2 py-1">
                            <bdi dir="ltr">{row.date}</bdi>
                            {row.reportState === "issued" ? null : (
                              <Badge variant="outline" className="ms-1">
                                {copy.draft}
                              </Badge>
                            )}
                          </td>
                          <td className="px-2 py-1" dir="auto">
                            {row.activity ?? "—"}
                            {row.location ? <div className="text-muted-foreground text-xs">{row.location}</div> : null}
                          </td>
                          <td className="px-2 py-1">
                            {row.itemMissing ? (
                              <span className="text-destructive text-xs">{copy.missingItem}</span>
                            ) : (
                              <bdi dir="ltr" className="font-mono text-xs">
                                {row.itemCode}
                              </bdi>
                            )}
                          </td>
                          <td className="px-2 py-1 text-end">
                            {plain(row.quantityDone, locale)} <bdi dir="auto">{row.unit ?? ""}</bdi>
                          </td>
                          <td className="px-2 py-1 text-end">{plain(row.crews, locale)}</td>
                          <td className="px-2 py-1 text-end">{plain(row.norm, locale)}</td>
                          <td className="px-2 py-1 text-end">
                            <Variance value={row.variancePct} locale={locale} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </>
          )}
        </>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.outputTitle}</CardTitle>
            <CardDescription>{copy.closed}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}
