"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type Props = {
  contractId: string;
  inspectionId: string;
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
  inspectionId,
  businessVersion,
  drawingId,
  drawingBusinessVersion,
  quantityLimit,
}: Props) {
  const router = useRouter();
  const commandId = useRef("");
  const uploadCommandIds = useRef<string[]>([]);
  const [grade, setGrade] = useState<"A" | "B" | "C" | "D">("C");
  const [reason, setReason] = useState("");
  const [verifiedQuantity, setVerifiedQuantity] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const hasRemainingQuantity = quantityLimit !== null && /[1-9]/.test(quantityLimit.remainingQuantity);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh the page to restore the secure session.");
      return;
    }
    if (
      (grade !== "A" && !reason.trim()) ||
      (grade === "B" && !reason.trim()) ||
      (["A", "B"].includes(grade) &&
        (!/^\d{1,21}(?:\.\d{1,9})?$/.test(verifiedQuantity) || Number(verifiedQuantity) <= 0)) ||
      files.length === 0
    ) {
      setMessage(
        "Enter a positive quantity for Grade A/B, describe any Grade B condition, and attach at least one inspection photo.",
      );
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
          setMessage(
            response.status === 403
              ? "Your current assignment can no longer add inspection photos."
              : "The inspection photo was not confirmed. Keep this page open and retry.",
          );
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
        setMessage(
          response.status === 409
            ? "The accepted quantity exceeds the signed Contract amount, or this inspection changed. Refresh and check the remaining quantity."
            : "The grade was not confirmed. Keep this page open and retry.",
        );
        return;
      }
      commandId.current = "";
      uploadCommandIds.current = [];
      setMessage(`Grade ${grade} recorded. Refreshing the current inspection.`);
      router.refresh();
    } catch {
      setMessage("The result is not confirmed. Keep this page open and retry with the same command.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid gap-3" onSubmit={submit}>
      <div className="grid gap-2">
        <Label htmlFor="site-grade">Grade</Label>
        <Select
          disabled={pending}
          value={grade}
          onValueChange={(value) => {
            commandId.current = "";
            setGrade(["A", "B", "C", "D"].includes(value) ? (value as "A" | "B" | "C" | "D") : "C");
          }}
        >
          <SelectTrigger id="site-grade" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {hasRemainingQuantity ? <SelectItem value="A">Grade A — accepted</SelectItem> : null}
            {hasRemainingQuantity ? <SelectItem value="B">Grade B — accepted with an open condition</SelectItem> : null}
            <SelectItem value="C">Grade C — correction required</SelectItem>
            <SelectItem value="D">Grade D — NCR</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {(grade === "A" || grade === "B") && hasRemainingQuantity ? (
        <div className="grid gap-2">
          <Label htmlFor="verified-quantity">Verified quantity</Label>
          <Input
            id="verified-quantity"
            disabled={pending}
            inputMode="decimal"
            value={verifiedQuantity}
            onChange={(event) => {
              commandId.current = "";
              setVerifiedQuantity(event.target.value);
            }}
          />
          <span className="text-muted-foreground">
            Signed Contract total: {quantityLimit?.contractedQuantity ?? "unavailable"} {quantityLimit?.unit ?? ""}.
            Accepted so far: {quantityLimit?.previouslyAcceptedQuantity ?? "unavailable"} {quantityLimit?.unit ?? ""}.
            Remaining: {quantityLimit?.remainingQuantity ?? "unavailable"} {quantityLimit?.unit ?? ""}. The API checks
            the remaining amount again before saving.
          </span>
        </div>
      ) : null}
      {!hasRemainingQuantity ? (
        <p className="text-muted-foreground text-sm">
          No signed Contract quantity remains, so Grade A/B cannot accept more work.
        </p>
      ) : null}
      {grade !== "A" ? (
        <div className="grid gap-2">
          <Label htmlFor="site-grade-reason">{grade === "B" ? "Open condition" : "Reason"}</Label>
          <Textarea
            id="site-grade-reason"
            disabled={pending}
            maxLength={10000}
            value={reason}
            onChange={(event) => {
              commandId.current = "";
              setReason(event.target.value);
            }}
          />
        </div>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor="site-inspection-photos">Inspection photos</Label>
        <Input
          id="site-inspection-photos"
          accept="image/jpeg,image/png,image/webp"
          disabled={pending}
          multiple
          type="file"
          onChange={(event) => {
            commandId.current = "";
            uploadCommandIds.current = [];
            setFiles(Array.from(event.currentTarget.files ?? []));
          }}
        />
      </div>
      <Button disabled={pending} type="submit">
        {pending ? "Recording…" : `Record Grade ${grade}`}
      </Button>
      {message ? (
        <p className="text-muted-foreground text-sm" role="status">
          {message}
        </p>
      ) : null}
    </form>
  );
}
