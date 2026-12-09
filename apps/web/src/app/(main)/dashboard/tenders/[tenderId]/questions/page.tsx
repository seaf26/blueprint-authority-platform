import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { prequalQuestionsCopy } from "@/lib/tender/prequal-questions";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { ownerQuestions } from "@/server/tender-prequal-questions";

import { QuestionsEditor } from "./questions-editor";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${prequalQuestionsCopy[locale].ownerTitle} | Blueprint Authority` };
}

/** The owner's procurement manager sets the tender's pre-qualification questions (spec 345). */
export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = prequalQuestionsCopy[locale];
  const data = await ownerQuestions(handle, tenderId);
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.ownerTitle}
        description={copy.ownerIntro}
        actions={
          <Button asChild variant="outline">
            <Link href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/status`}>{copy.openHub}</Link>
          </Button>
        }
      />
      {data ? (
        <QuestionsEditor locale={locale} initial={data} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.ownerTitle}</CardTitle>
            <CardDescription>{copy.loadFailed}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}
