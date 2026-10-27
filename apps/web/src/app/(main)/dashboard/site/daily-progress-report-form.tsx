"use client";

import type { FormEvent } from "react";
import { useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const values = (value: string) =>
  value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);

type Submission = { reportId: string; reportDate: string; submittedAt: string; businessVersion: number };

export function DailyProgressReportForm() {
  const search = useSearchParams();
  const contractId = search.get("contractId") ?? "";
  const [reportDate, setReportDate] = useState(new Date().toISOString().slice(0, 10));
  const [weather, setWeather] = useState("");
  const [labourCount, setLabourCount] = useState("");
  const [equipment, setEquipment] = useState("");
  const [completedActivities, setCompletedActivities] = useState("");
  const [ongoingActivities, setOngoingActivities] = useState("");
  const [issues, setIssues] = useState("");
  const [delays, setDelays] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [reportId, setReportId] = useState("");
  const [uploadCommandId, setUploadCommandId] = useState("");
  const [submitCommandId, setSubmitCommandId] = useState("");
  const [photoFileVersionIds, setPhotoFileVersionIds] = useState<string[]>([]);
  const [history, setHistory] = useState<Submission[]>([]);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionPhoto, setCorrectionPhoto] = useState<File | null>(null);
  const [correctionReportId, setCorrectionReportId] = useState("");
  const [correctionUploadCommandId, setCorrectionUploadCommandId] = useState("");
  const [correctionCommandId, setCorrectionCommandId] = useState("");
  const [correctionPhotoFileVersionIds, setCorrectionPhotoFileVersionIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const csrf =
    typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!UUID.test(contractId)) return;
    setBusy(true);
    setMessage("");
    const nextReportId = reportId || crypto.randomUUID();
    const nextUploadCommandId = uploadCommandId || crypto.randomUUID();
    const nextSubmitCommandId = submitCommandId || crypto.randomUUID();
    setReportId(nextReportId);
    setUploadCommandId(nextUploadCommandId);
    setSubmitCommandId(nextSubmitCommandId);
    let nextPhotos = photoFileVersionIds;
    if (!nextPhotos.length && photo) {
      const body = new FormData();
      body.append("file", photo, photo.name);
      body.append("businessVersion", "1");
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${nextReportId}/photos`,
        {
          method: "POST",
          headers: { "X-CSRF-Token": csrf, "Idempotency-Key": nextUploadCommandId },
          body,
        },
      );
      const uploaded = await response.json().catch(() => null);
      if (!response.ok || !UUID.test(uploaded?.fileVersionId ?? "")) {
        setBusy(false);
        setMessage("The photograph could not be saved. Keep this page open and retry with the same file.");
        return;
      }
      nextPhotos = [uploaded.fileVersionId];
      setPhotoFileVersionIds(nextPhotos);
    }
    const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/daily-reports/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({
        reportId: nextReportId,
        commandId: nextSubmitCommandId,
        reportDate,
        weather: weather.trim(),
        labourCount: labourCount.trim() === "" ? null : Number(labourCount),
        equipment: values(equipment),
        completedActivities: values(completedActivities),
        ongoingActivities: values(ongoingActivities),
        issues: values(issues),
        delays: values(delays),
        photoFileVersionIds: nextPhotos,
      }),
    });
    const result = await response.json().catch(() => null);
    setBusy(false);
    if (response.ok) {
      setHistory((current) => [
        { reportId: nextReportId, reportDate, submittedAt: new Date().toLocaleString(), businessVersion: 1 },
        ...current,
      ]);
      setMessage("Daily report issued and retained as an immutable version.");
      return;
    }
    if (result?.status === "incomplete" || Array.isArray(result?.missing)) {
      setMessage(
        `DAILY_REPORT_INCOMPLETE: ${Array.isArray(result?.missing) ? result.missing.join(", ") : "complete the required facts"}.`,
      );
      return;
    }
    setMessage(
      response.status === 409
        ? "The report source changed. Review the current Contract state before retrying."
        : "The report was not confirmed. Keep this page open and retry with the same report.",
    );
  }

  async function revise() {
    const source = history[0];
    if (!source || !correctionReason.trim() || !UUID.test(contractId)) return;
    setBusy(true);
    setMessage("");
    const nextReportId = correctionReportId || crypto.randomUUID();
    const nextUploadCommandId = correctionUploadCommandId || crypto.randomUUID();
    const nextCommandId = correctionCommandId || crypto.randomUUID();
    setCorrectionReportId(nextReportId);
    setCorrectionUploadCommandId(nextUploadCommandId);
    setCorrectionCommandId(nextCommandId);
    let nextPhotos = correctionPhotoFileVersionIds;
    if (!nextPhotos.length && correctionPhoto) {
      const body = new FormData();
      body.append("file", correctionPhoto, correctionPhoto.name);
      body.append("businessVersion", String(source.businessVersion + 1));
      const uploadedResponse = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${nextReportId}/photos`,
        {
          method: "POST",
          headers: { "X-CSRF-Token": csrf, "Idempotency-Key": nextUploadCommandId },
          body,
        },
      );
      const uploaded = await uploadedResponse.json().catch(() => null);
      if (!uploadedResponse.ok || !UUID.test(uploaded?.fileVersionId ?? "")) {
        setBusy(false);
        setMessage("The correction photograph could not be saved. Keep this page open and retry with the same file.");
        return;
      }
      nextPhotos = [uploaded.fileVersionId];
      setCorrectionPhotoFileVersionIds(nextPhotos);
    }
    const response = await fetch(
      `/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${source.reportId}/revise`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          reportId: nextReportId,
          commandId: nextCommandId,
          reportDate,
          weather: weather.trim(),
          labourCount: Number(labourCount),
          equipment: values(equipment),
          completedActivities: values(completedActivities),
          ongoingActivities: values(ongoingActivities),
          issues: values(issues),
          delays: values(delays),
          photoFileVersionIds: nextPhotos,
          correctionReason: correctionReason.trim(),
        }),
      },
    );
    const result = await response.json().catch(() => null);
    setBusy(false);
    if (response.ok) {
      const revisedId = result?.recordRef?.recordId;
      const revisedVersion = result?.recordRef?.businessVersion;
      if (UUID.test(revisedId ?? "") && Number.isSafeInteger(revisedVersion))
        setHistory((current) => [
          {
            reportId: revisedId,
            reportDate,
            submittedAt: new Date().toLocaleString(),
            businessVersion: revisedVersion,
          },
          ...current,
        ]);
      setCorrectionReason("");
      setCorrectionPhoto(null);
      setCorrectionReportId("");
      setCorrectionUploadCommandId("");
      setCorrectionCommandId("");
      setCorrectionPhotoFileVersionIds([]);
      setMessage("Correction issued as a linked immutable version.");
      return;
    }
    setMessage(
      response.status === 409
        ? "The issued source changed. Refresh and use the latest version before correcting it."
        : "The correction was not confirmed. Check the reason and current permission before retrying.",
    );
  }

  if (!UUID.test(contractId)) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Daily progress report</CardTitle>
        <CardDescription>
          Record the current site day against this exact Contract. Lists may be left empty when there is nothing to
          report.
        </CardDescription>
      </CardHeader>
      <form className="flex flex-col gap-4 px-6 pb-6" onSubmit={submit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Label>
            Report date
            <Input
              type="date"
              value={reportDate}
              disabled={Boolean(history.length)}
              onChange={(event) => setReportDate(event.target.value)}
              required
            />
          </Label>
          <Label>
            Weather
            <Input
              value={weather}
              disabled={Boolean(history.length)}
              onChange={(event) => setWeather(event.target.value)}
            />
          </Label>
          <Label>
            Labour count
            <Input
              type="number"
              value={labourCount}
              disabled={Boolean(history.length)}
              onChange={(event) => setLabourCount(event.target.value)}
            />
          </Label>
          <Label>
            Equipment (one per line)
            <Textarea
              value={equipment}
              disabled={Boolean(history.length)}
              onChange={(event) => setEquipment(event.target.value)}
            />
          </Label>
        </div>
        <Label>
          Completed activities (one per line)
          <Textarea
            value={completedActivities}
            disabled={Boolean(history.length)}
            onChange={(event) => setCompletedActivities(event.target.value)}
          />
        </Label>
        <Label>
          Ongoing activities (one per line)
          <Textarea
            value={ongoingActivities}
            disabled={Boolean(history.length)}
            onChange={(event) => setOngoingActivities(event.target.value)}
          />
        </Label>
        <Label>
          Issues (one per line)
          <Textarea
            value={issues}
            disabled={Boolean(history.length)}
            onChange={(event) => setIssues(event.target.value)}
          />
        </Label>
        <Label>
          Delays (one per line)
          <Textarea
            value={delays}
            disabled={Boolean(history.length)}
            onChange={(event) => setDelays(event.target.value)}
          />
        </Label>
        <Label>
          Photograph (optional)
          <Input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={Boolean(history.length)}
            onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
          />
        </Label>
        <Button type="submit" disabled={busy || Boolean(history.length)}>
          {busy ? "Issuing report…" : "Issue daily report"}
        </Button>
        {message ? (
          <p role="status" className="text-sm">
            {message}
          </p>
        ) : null}
      </form>
      {history.length ? (
        <div className="border-t px-6 py-4">
          <p className="font-medium">Issued this session</p>
          {history.map((item) => (
            <p className="text-muted-foreground text-sm" key={item.reportId}>
              {item.reportDate} · version {item.businessVersion} · {item.submittedAt}
            </p>
          ))}
          <div className="mt-4 flex flex-col gap-2">
            <Label>
              Correction reason
              <Textarea value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} />
            </Label>
            <Label>
              Correction photograph (optional)
              <Input
                key={correctionReportId || "new-correction"}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={(event) => {
                  setCorrectionPhoto(event.target.files?.[0] ?? null);
                  setCorrectionUploadCommandId("");
                  setCorrectionCommandId("");
                  setCorrectionPhotoFileVersionIds([]);
                }}
              />
            </Label>
            <Button type="button" disabled={busy || !correctionReason.trim()} onClick={revise}>
              Revise issued report
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
