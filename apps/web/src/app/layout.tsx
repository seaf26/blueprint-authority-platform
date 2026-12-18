import type { ReactNode } from "react";

import { cookies } from "next/headers";

import type { Metadata, Viewport } from "next";

import { RequiredFieldMarker } from "@/components/required-field-marker";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { APP_CONFIG } from "@/config/app-config";
import { fontVars } from "@/lib/fonts/registry";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { PREFERENCE_DEFAULTS } from "@/lib/preferences/preferences-config";
import { ThemeBootScript } from "@/scripts/theme-boot";
import { PreferencesStoreProvider } from "@/stores/preferences/preferences-provider";

import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(APP_CONFIG.siteUrl),
  title: APP_CONFIG.meta.title,
  description: APP_CONFIG.meta.description,
  openGraph: {
    siteName: APP_CONFIG.name,
    title: APP_CONFIG.meta.title,
    description: APP_CONFIG.meta.description,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
  },
  // Home-screen install on iPhone/iPad (the web app manifest covers Android and desktop).
  appleWebApp: {
    capable: true,
    title: "Blueprint",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafaf8" },
    { media: "(prefers-color-scheme: dark)", color: "#121211" },
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const direction = locale === "ar" ? "rtl" : "ltr";
  const {
    theme_mode,
    theme_preset,
    corner_style,
    sidebar_tone,
    content_layout,
    navbar_style,
    sidebar_variant,
    sidebar_collapsible,
    font,
  } = PREFERENCE_DEFAULTS;
  return (
    <html
      lang={locale}
      dir={direction}
      data-theme-mode={theme_mode}
      data-theme-preset={theme_preset}
      data-corner-style={corner_style}
      data-sidebar-tone={sidebar_tone}
      data-content-layout={content_layout}
      data-navbar-style={navbar_style}
      data-sidebar-variant={sidebar_variant}
      data-sidebar-collapsible={sidebar_collapsible}
      data-font={font}
      suppressHydrationWarning
    >
      <head>
        {/* Applies theme and layout preferences on load to avoid flicker and unnecessary server rerenders. */}
        <ThemeBootScript />
      </head>
      <body className={`${fontVars} min-h-screen antialiased`}>
        <TooltipProvider>
          <PreferencesStoreProvider initialValues={PREFERENCE_DEFAULTS}>
            {process.env.NODE_ENV === "development" ? (
              <div
                className="border-b bg-muted px-4 py-2 text-center text-muted-foreground text-sm"
                data-preview-notice
                role="status"
              >
                {dashboardMessages[locale].previewNotice}
              </div>
            ) : null}
            {children}
            <RequiredFieldMarker />
            <Toaster />
          </PreferencesStoreProvider>
        </TooltipProvider>
      </body>
    </html>
  );
}
