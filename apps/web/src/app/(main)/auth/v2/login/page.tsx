import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";

import { LoginForm } from "../../_components/login-form";

export const metadata: Metadata = {
  title: `Sign in — ${APP_CONFIG.name}`,
  description: "Sign in to Blueprint Authority.",
  alternates: {
    canonical: "/auth/v2/login",
  },
};

export default function LoginV2() {
  return (
    <div className="mx-auto flex w-full flex-col justify-center space-y-8 sm:w-[350px]">
      <div className="space-y-2 text-center">
        <h1 className="text-3xl font-medium">Sign in</h1>
        <p className="text-muted-foreground text-sm">Use your company account to continue.</p>
      </div>
      <LoginForm />
    </div>
  );
}
