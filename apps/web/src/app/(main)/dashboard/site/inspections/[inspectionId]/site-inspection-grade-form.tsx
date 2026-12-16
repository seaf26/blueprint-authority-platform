"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, type dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

import { FileDropInput } from "@/components/file-drop-input";
type Props = {
  contractId: string;
  copy: (typeof dashboardMessages)[DashboardLocale]["siteInspection"];
  inspectionId: string;
  locale: DashboardLocale;
  businessVersion: number;
  drawingId: string;
  drawingBusinessVersion: number;
  quantityLimit: {
    contractedQuantity: string;
    previouslyAcceptedQuantity: string;
    remainingQuantity: string;
    unit: string;
  } | null;
};

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function SiteInspectionGradeForm({
  contractId,
  copy,
  inspectionId,
  locale,
  businessVersion,
  drawingId,
  drawingBusinessVersion,
  quantityLimit,
}: Props) {
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.gradeForm.leaveUnsavedConfirm);
  const commandId = useRef("");
  const uploadCommandIds = useRef<string[]>([]);
  const photoInput = useRef<HTMLInputElement>(null);
  const [grade, setGrade] = useState<"A" | "B" | "C" | "D">("C");
  const [reason, setReason] = useState("");
  const [verifiedQuantity, setVerifiedQuantity] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const hasRemainingQuantity = quantityLimit !== null && /[1-9]/.test(quantityLimit.remainingQuantity);

  function updateDraft(next: {
    grade?: "A" | "B" | "C" | "D";
    reason?: string;
    verifiedQuantity?: string;
    files?: File[];
  }) {
    const nextGrade = next.grade ?? grade;
    const nextReason = next.reason ?? reason;
    const nextQuantity = next.verifiedQuantity ?? verifiedQuantity;
    const nextFiles = next.files ?? files;
    if (nextGrade === "C" && nextReason === "" && nextQuantity === "" && nextFiles.length === 0) {
      clearDirty("site-inspection-grade");
    } else {
      markDirty("site-inspection-grade");
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.gradeForm.missingCsrf);
      return;
    }
    if (
      (grade !== "A" && !reason.trim()) ||
      (grade === "B" && !reason.trim()) ||
      (["A", "B"].includes(grade) &&
        (!/^\d{1,21}(?:\.\d{1,9})?$/.test(verifiedQuantity) || Number(verifiedQuantity) <= 0)) ||
      files.length === 0
    ) {
      setMessage(copy.gradeForm.invalidSubmission);
      return;
    }
    commandId.current ||= crypto.randomUUID();
    setPending(true);
    setMessage("");
    try {
      const photoIds: string[] = [];
      for (const [index, file] of files.entries()) {
        uploadCommandIds.current[index] ||= crypto.randomUUID();
        const form = new FormData();
        form.append("file", file, file.name);
        const response = await fetch(
          `/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(inspectionId)}/photos`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: { "X-CSRF-Token": csrf, "Idempotency-Key": uploadCommandIds.current[index] },
            body: form,
          },
        );
        const body: unknown = await response.json().catch(() => null);
        const fileVersionId =
          body && typeof body === "object" && "fileVersionId" in body && typeof body.fileVersionId === "string"
            ? body.fileVersionId
            : null;
        if (!response.ok || !fileVersionId) {
          if ([403, 404, 409, 422].includes(response.status)) uploadCommandIds.current[index] = "";
          setMessage(response.status === 403 ? copy.gradeForm.uploadDenied : copy.gradeForm.uploadFailed);
          return;
        }
        photoIds.push(fileVersionId);
      }

      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(inspectionId)}/grade`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            commandId: commandId.current,
            businessVersion,
            drawingId,
            drawingBusinessVersion,
            grade,
            ...(grade === "A" ? {} : { reason: reason.trim() }),
            ...(grade === "A" || grade === "B" ? { verifiedQuantity } : {}),
            inspectionPhotoFileVersionIds: photoIds,
          }),
        },
      );
      const body: unknown = await response.json().catch(() => null);
      const status =
        body && typeof body === "object" && "status" in body && typeof body.status === "string" ? body.status : "";
      if (!response.ok || status !== "committed") {
        if ([403, 404, 409, 422].includes(response.status)) commandId.current = "";
        setMessage(response.status === 409 ? copy.gradeForm.quantityConflict : copy.gradeForm.submissionFailed);
        return;
      }
      commandId.current = "";
      uploadCommandIds.current = [];
      clearDirty("site-inspection-grade");
      setMessage(interpolate(copy.gradeForm.recorded, { grade }));
      router.refresh();
    } catch {
      setMessage(copy.gradeForm.submissionUnconfirmed);
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid gap-3" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} onSubmit={submit}>
      {hasUnsavedChanges ? (
        <p className="text-muted-foreground text-sm" role="status">
          {copy.gradeForm.unsavedStatus}
        </p>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor="site-grade">{copy.gradeForm.gradeLabel}</Label>
        <Select
          disabled={pending}
          value={grade}
          onValueChange={(value) => {
            commandId.current = "";
            const nextGrade = ["A", "B", "C", "D"].includes(value) ? (value as "A" | "B" | "C" | "D") : "C";
            updateDraft({ grade: nextGrade });
            setGrade(nextGrade);
          }}
        >
          <SelectTrigger id="site-grade" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {hasRemainingQuantity ? <SelectItem value="A">{copy.gradeForm.options.A}</SelectItem> : null}
            {hasRemainingQuantity ? <SelectItem value="B">{copy.gradeForm.options.B}</SelectItem> : null}
            <SelectItem value="C">{copy.gradeForm.options.C}</SelectItem>
            <SelectItem value="D">{copy.gradeForm.options.D}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {(grade === "A" || grade === "B") && hasRemainingQuantity ? (
        <div className="grid gap-2">
          <Label htmlFor="verified-quantity">{copy.gradeForm.verifiedQuantity}</Label>
          <Input
            id="verified-quantity"
            disabled={pending}
            inputMode="decimal"
            value={verifiedQuantity}
            onChange={(event) => {
              commandId.current = "";
              updateDraft({ verifiedQuantity: event.target.value });
              setVerifiedQuantity(event.target.value);
            }}
          />
          <span className="text-muted-foreground">
            {interpolate(copy.gradeForm.quantityGuidance, {
              contractedQuantity: quantityLimit?.contractedQuantity ?? copy.gradeForm.unavailable,
              previouslyAcceptedQuantity: quantityLimit?.previouslyAcceptedQuantity ?? copy.gradeForm.unavailable,
              remainingQuantity: quantityLimit?.remainingQuantity ?? copy.gradeForm.unavailable,
              unit: quantityLimit?.unit ?? "",
            })}
          </span>
        </div>
      ) : null}
      {!hasRemainingQuantity ? (
        <p className="text-muted-foreground text-sm">{copy.gradeForm.noQuantityRemaining}</p>
      ) : null}
      {grade !== "A" ? (
        <div className="grid gap-2">
          <Label htmlFor="site-grade-reason">
            {grade === "B" ? copy.gradeForm.openCondition : copy.gradeForm.reason}
          </Label>
          <Textarea
            id="site-grade-reason"
            disabled={pending}
            maxLength={10000}
            value={reason}
            onChange={(event) => {
              commandId.current = "";
              updateDraft({ reason: event.target.value });
              setReason(event.target.value);
            }}
          />
        </div>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor="site-inspection-photos">{copy.gradeForm.photos}</Label>
        <FileDropInput
          id="site-inspection-photos"
          ref={photoInput}
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          disabled={pending}
          multiple
          type="file"
          onChange={(event) => {
            commandId.current = "";
            uploadCommandIds.current = [];
            const nextFiles = Array.from(event.currentTarget.files ?? []);
            updateDraft({ files: nextFiles });
            setFiles(nextFiles);
          }}
        />
        {files.length > 0 ? (
          <Button
            disabled={pending}
            onClick={() => {
              commandId.current = "";
              uploadCommandIds.current = [];
              updateDraft({ files: [] });
              setFiles([]);
              if (photoInput.current) photoInput.current.value = "";
            }}
            type="button"
            variant="outline"
          >
            {copy.gradeForm.clearPhotos}
          </Button>
        ) : null}
      </div>
      <Button disabled={pending} type="submit">
        {pending ? copy.gradeForm.recording : interpolate(copy.gradeForm.record, { grade })}
      </Button>
      {message ? (
        <p className="text-muted-foreground text-sm" role="status">
          {message}
        </p>
      ) : null}
    </form>
  );
}
