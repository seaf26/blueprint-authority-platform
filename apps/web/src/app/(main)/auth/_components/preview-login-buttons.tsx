"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { submitPreviewRoleLogin } from "@/lib/auth/login-flow.mjs";
import type { PreviewLoginRole } from "@/server/auth/preview-login.mjs";

type PreviewLoginCopy = Record<PreviewLoginRole, string> & {
  title: string;
  signingIn: string;
  unavailable: string;
};

const PREVIEW_DESTINATIONS: Record<PreviewLoginRole, string> = {
  owner: "/dashboard/projects",
  "design-consultant": "/dashboard/projects",
  "design-project-director": "/dashboard/projects",
  "design-document-controller": "/dashboard/projects",
  "design-owner-reviewer": "/dashboard/projects",
  "design-owner-ceo": "/dashboard/projects",
  "design-owner-document-controller": "/dashboard/projects",
  "owner-finance": "/dashboard/projects",
  "owner-technical-evaluator": "/dashboard/tenders/technical-review",
  "platform-tender-operations": "/dashboard/tenders/setup",
  contractor: "/dashboard/tenders/browse",
  "qualified-contractor": "/dashboard/tenders/d98ee275-8ab8-454a-bdc2-91be8b7453f6/status",
  "tender-consultant-evaluator": "/dashboard/tenders/technical-review",
  committee: "/dashboard/tenders/openings",
  "site-consultant": "/dashboard/site",
  "site-quantity-surveyor": "/dashboard/site",
  "site-resident-engineer": "/dashboard/site",
};

export function PreviewLoginButtons({ roles, copy }: { roles: PreviewLoginRole[]; copy: PreviewLoginCopy }) {
  const [pendingRole, setPendingRole] = useState<PreviewLoginRole | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (roles.length === 0) return null;

  async function signIn(role: PreviewLoginRole) {
    setPendingRole(role);
    setError(null);
    const result = await submitPreviewRoleLogin(fetch, role);
    setPendingRole(null);

    if (!result.ok) {
      setError(copy.unavailable);
      return;
    }

    window.location.assign(PREVIEW_DESTINATIONS[role]);
  }

  return (
    <section aria-labelledby="local-preview-login-title" className="mt-5 space-y-3 border-t pt-5">
      <h2 className="text-center text-sm font-medium" id="local-preview-login-title">
        {copy.title}
      </h2>
      {roles.map((role) => (
        <Button
          className="w-full"
          disabled={pendingRole !== null}
          key={role}
          onClick={() => void signIn(role)}
          type="button"
          variant="outline"
        >
          {pendingRole === role ? copy.signingIn : copy[role]}
        </Button>
      ))}
      {error ? (
        <p aria-live="polite" className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
