import { cookies } from "next/headers";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { siteFormsCopy } from "@/lib/site/forms/site-forms";
import { contractLetterhead, contractWorkItems, siteFormRead, siteFormsContext } from "@/server/site-forms";

import { SiteFormEditor } from "./site-form-editor";

type Props = {
  params: Promise<{ formId: string }>;
  searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[] }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${siteFormsCopy[locale].pageTitle} | Blueprint Authority` };
}

/** One site form: fill in and submit, answer, or close it, depending on the caller's side and the form's step. */
export default async function Page({ params, searchParams }: Props) {
  const [{ formId }, query] = await Promise.all([params, searchParams]);
  const context = await siteFormsContext(query);
  const copy = siteFormsCopy[context.locale];
  const [form, letterhead, workItems] =
    context.projectId && context.contractId
      ? await Promise.all([
          siteFormRead(context.handle, context.contractId, formId),
          contractLetterhead(context.handle, context.contractId),
          contractWorkItems(context.handle, context.contractId),
        ])
      : [null, null, []];
  const definition = form ? context.definitions.find((one) => one.type === form.formType) : undefined;
  return (
    <PageFrame locale={context.locale}>
      {form && definition && context.projectId ? (
        <SiteFormEditor
          locale={context.locale}
          projectId={context.projectId}
          definition={definition}
          initialForm={form}
          letterhead={letterhead}
          timeZone={context.timeZone}
          workItems={workItems}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.pageTitle}</CardTitle>
            <CardDescription>{copy.loadFailed}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}
