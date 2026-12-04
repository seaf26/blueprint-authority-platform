import { BrandMark } from "@/components/brand-mark";
import { APP_CONFIG } from "@/config/app-config";
import type { landingCopy } from "@/lib/i18n/landing-copy";

export function Footer({ copy }: { copy: (typeof landingCopy)["en"]["footer"] }) {
  return (
    <footer className="border-t">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-8 text-muted-foreground text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <span className="flex items-center gap-2 font-medium text-foreground">
          <BrandMark className="size-5" />
          {APP_CONFIG.name}
        </span>
        <p>
          <span dir="ltr">{APP_CONFIG.copyright}</span> {copy.rights}
        </p>
      </div>
    </footer>
  );
}
