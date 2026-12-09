import { cookies } from "next/headers";

import type { Metadata } from "next";

import { SiteFormPaper } from "@/components/site-forms/form-paper";
import { PrintableSheet } from "@/components/site-forms/printable-sheet";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { siteFormsCopy } from "@/lib/site/forms/site-forms";
import { contractLetterhead, siteFormRead, siteFormsContext } from "@/server/site-forms";

type Props = {
  params: Promise<{ formId: string }>;
  searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[] }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${siteFormsCopy[locale].print} | Blueprint Authority` };
}

/** A site form on its A4 paper layout, ready for print → Save as PDF (owner decision 2026-12-06: browser print). */
export default async function Page({ params, searchParams }: Props) {
  const [{ formId }, query] = await Promise.all([params, searchParams]);
  const context = await siteFormsContext(query);
  const copy = siteFormsCopy[context.locale];
  const [form, letterhead] =
    context.projectId && context.contractId
      ? await Promise.all([
          siteFormRead(context.handle, context.contractId, formId),
          contractLetterhead(context.handle, context.contractId),
        ])
      : [null, null];
  const definition = form ? context.definitions.find((one) => one.type === form.formType) : undefined;
  const back =
    form && context.projectId
      ? `/dashboard/site/forms/${form.id}?${new URLSearchParams({ projectId: context.projectId, contractId: form.contractId }).toString()}`
      : "/dashboard/site/forms";
  return (
    <PrintableSheet locale={context.locale} backHref={back} failed={form && definition ? null : copy.loadFailed}>
      {form && definition ? (
        <SiteFormPaper
          definition={definition}
          form={form}
          letterhead={letterhead}
          locale={context.locale}
          timeZone={context.timeZone}
        />
      ) : null}
    </PrintableSheet>
  );
}
