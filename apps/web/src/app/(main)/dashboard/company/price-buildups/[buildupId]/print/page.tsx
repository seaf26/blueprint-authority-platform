import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import {
  FormLetterheadFooter,
  type Letterhead,
  LetterheadBand,
  letterheadName,
  ownBand,
} from "@/components/print/letterhead";
import { PrintableSheet } from "@/components/site-forms/printable-sheet";
import { fill, money, plain, ratesCopy } from "@/lib/company/rates";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { unbroken } from "@/lib/site/risks";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { priceBuildup } from "@/server/company-rates";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${ratesCopy[locale].buildupsTitle} | Blueprint Authority` };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A private price build-up on A4 under the company's own letterhead (spec 346). Never shown to another company. */
export default async function Page({ params }: { params: Promise<{ buildupId: string }> }) {
  const { buildupId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = ratesCopy[locale];
  const [buildup, profile] = await Promise.all([
    UUID.test(buildupId) ? priceBuildup(handle, buildupId) : null,
    onboardingSessionRequest(handle, "GET", "/api/v1/company/profile"),
  ]);
  const company = profile.status === "ok" ? (profile.data as Letterhead) : null;
  const backHref = `/dashboard/company/price-buildups/${buildupId}`;
  if (!buildup || buildup === "closed")
    return (
      <PrintableSheet
        locale={locale}
        backHref="/dashboard/company/price-buildups"
        failed={buildup ? copy.buildupsClosed : copy.buildupsUnavailable}
      >
        {null}
      </PrintableSheet>
    );
  const items = new Map(buildup.items.map((item) => [item.id, item]));
  const percent = (value: number) =>
    (value / 100).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { style: "percent", maximumFractionDigits: 2 });
  const today = new Date().toISOString().slice(0, 10);
  const name = letterheadName(company, locale);
  return (
    <PrintableSheet locale={locale} backHref={backHref} failed={null}>
      <article className="form-sheet" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <LetterheadBand band={ownBand(company, locale === "ar" ? "right" : "left")} locale={locale} />
        <h1>{ratesCopy[locale].sheetTitle}</h1>
        <p className="form-subtitle">({ratesCopy[locale === "ar" ? "en" : "ar"].sheetTitle})</p>
        <div className="form-fields">
          <div className="form-field">
            <span>{copy.title} :</span>
            <span dir="auto">{buildup.title}</span>
          </div>
          <div className="form-field">
            <span>{copy.reference} :</span>
            <span dir="auto">{buildup.reference ?? ""}</span>
          </div>
          <div className="form-field">
            <span>
              {copy.overheadPct} / {copy.profitPct} :
            </span>
            <span>
              {percent(buildup.overheadPct)} / {percent(buildup.profitPct)}
            </span>
          </div>
          <div className="form-field">
            <span>{copy.printedOn} :</span>
            <span dir="ltr">{today}</span>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>{copy.ref}</th>
              <th>{copy.description}</th>
              <th>{copy.unit}</th>
              <th className="form-num">{copy.qty}</th>
              <th>{copy.rateItem}</th>
              <th className="form-num">{copy.directCost}</th>
              <th className="form-num">{copy.unitRate}</th>
              <th className="form-num">{copy.amount}</th>
            </tr>
          </thead>
          <tbody>
            {buildup.lines.map((line, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines print in their saved order.
              <tr key={index}>
                <td>{line.ref ? unbroken(line.ref) : ""}</td>
                <td dir="auto">{line.description}</td>
                <td dir="auto">{line.unit ?? ""}</td>
                <td className="form-num">{plain(line.quantity, locale)}</td>
                <td>{line.rateItemId ? unbroken(items.get(line.rateItemId)?.code ?? "?") : ""}</td>
                <td className="form-num">{money(line.directCost, locale)}</td>
                <td className="form-num">{money(line.unitRate, locale)}</td>
                <td className="form-num">{money(line.amount, locale)}</td>
              </tr>
            ))}
            <tr>
              <td colSpan={7}>{copy.directTotal}</td>
              <td className="form-num">{money(buildup.direct, locale)}</td>
            </tr>
            <tr>
              <th colSpan={7} style={{ textAlign: locale === "ar" ? "right" : "left" }}>
                {copy.withMarkup} ({buildup.currency})
              </th>
              <th className="form-num">{money(buildup.total, locale)}</th>
            </tr>
          </tbody>
        </table>
        <p style={{ marginTop: "3mm", fontSize: "8pt" }}>{copy.rateNote}</p>
        <p style={{ marginTop: "2mm", fontSize: "8pt", fontWeight: 600 }}>
          {fill(copy.privateMark, { company: name })}
        </p>
        <FormLetterheadFooter party={company} locale={locale} />
      </article>
    </PrintableSheet>
  );
}
