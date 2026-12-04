"use client";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDocumentLocale } from "@/lib/i18n/use-document-locale";

import { programmeCopy } from "./programme-copy";

export default function ErrorBoundary({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const locale = useDocumentLocale();
  const copy = programmeCopy[locale];
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-3xl space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{copy.loadFailed}</CardTitle>
          <CardDescription>{copy.unavailableDescription}</CardDescription>
        </CardHeader>
      </Card>
      <Button variant="outline" onClick={reset}>
        {copy.retry}
      </Button>
    </div>
  );
}
