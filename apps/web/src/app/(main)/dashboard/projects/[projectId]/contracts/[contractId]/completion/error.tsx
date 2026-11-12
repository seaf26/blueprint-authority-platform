"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { completionCopy } from "./completion-copy";

export default function ErrorBoundary({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [locale, setLocale] = useState<"en" | "ar">("en");
  useEffect(() => {
    if (document.cookie.split(";").some((item) => item.trim() === "ba_locale=ar")) setLocale("ar");
  }, []);
  const copy = completionCopy[locale];

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-3xl space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{copy.loadFailed}</CardTitle>
          <CardDescription>{copy.unavailableDescription}</CardDescription>
        </CardHeader>
      </Card>
      <Button variant="outline" onClick={reset}>{copy.retry}</Button>
    </div>
  );
}
