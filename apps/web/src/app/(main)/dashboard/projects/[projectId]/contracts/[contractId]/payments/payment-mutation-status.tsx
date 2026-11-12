import Link from "next/link";

import { dashboardMessages, type DashboardLocale } from "@/lib/i18n/dashboard-locale";

export function PaymentMutationStatus({ message, locale }: { message: string; locale: DashboardLocale }) {
  if (!message) return null;
  const copy = dashboardMessages[locale].workspace.payments;
  const subscriptionRequired = message === copy.subscriptionRequired;

  return (
    <p lang={locale} dir="auto" role="status" className="text-sm">
      {message}
      {subscriptionRequired ? (
        <> <Link href="/dashboard/billing" className="text-primary underline underline-offset-4">{copy.billingLink}</Link></>
      ) : null}
    </p>
  );
}
