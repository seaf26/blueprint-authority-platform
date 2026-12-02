"use client";

import { useRef, useState } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import type { TenderEvaluationConfigurationWorkspace } from "@/server/auth/dashboard-data.mjs";

type Copy = (typeof dashboardMessages)[DashboardLocale]["technical"];
type CriterionDraft = { criterionId: string; label: string; labelAr: string; weight: string; minimumScore: string; maximumScore: string; evidenceRequired: boolean };
type Candidate = { accountId: string; label: string; roleReference: string };

function csrfToken() {
  const cookie = document.cookie.split(";").map((item) => item.trim()).find((item) => item.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.slice("blueprint-csrf=".length)); } catch { return null; }
}

function emptyCriterion(index: number): CriterionDraft {
  return { criterionId: `technical-criterion-${index}`, label: "", labelAr: "", weight: "0", minimumScore: "0", maximumScore: "5", evidenceRequired: true };
}

export function ConfigureTenderEvaluation({
  tenderId, locale, workspace, copy,
}: { tenderId: string; locale: DashboardLocale; workspace: TenderEvaluationConfigurationWorkspace; copy: Copy }) {
  const existing = workspace.configuration;
  const [criteria, setCriteria] = useState<CriterionDraft[]>(() => existing
    ? existing.criteria.map((item) => ({ criterionId: item.criterionId, label: item.label, labelAr: item.labelAr ?? "", weight: String(item.weight), minimumScore: String(item.minimumScore), maximumScore: String(item.maximumScore), evidenceRequired: item.evidenceRequired }))
    : [emptyCriterion(1), emptyCriterion(2)]);
  const [committeeIds, setCommitteeIds] = useState(existing?.committeeAccountIds ?? []);
  const [approvalIds, setApprovalIds] = useState(existing?.approvalAccountIds ?? []);
  const [alternativeMinimumAssessments, setAlternativeMinimumAssessments] = useState(existing?.alternativeMinimumAssessments == null ? "" : String(existing.alternativeMinimumAssessments));
  const [alternativeDecisionAuthorityAccountId, setAlternativeDecisionAuthorityAccountId] = useState(existing?.alternativeDecisionAuthorityAccountId ?? "");
  const [technicalPassMark, setTechnicalPassMark] = useState(existing?.technicalPassMarkPercentage == null ? "" : String(existing.technicalPassMarkPercentage));
  const [amendmentAllowed, setAmendmentAllowed] = useState(existing?.amendmentAllowed ?? false);
  const [amendmentMode, setAmendmentMode] = useState(false);
  const [selectedAddendum, setSelectedAddendum] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const command = useRef<{ fingerprint: string; id: string } | null>(null);
  function update(index: number, patch: Partial<CriterionDraft>) {
    setCriteria((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }

  function toggle(ids: string[], setIds: (value: string[]) => void, id: string) {
    setIds(ids.includes(id) ? ids.filter((candidateId) => candidateId !== id) : [...ids, id]);
  }

  function appendCriterion() {
    setCriteria((items) => {
      const used = new Set(items.map((item) => item.criterionId));
      let index = items.length + 1;
      while (used.has(`technical-criterion-${index}`)) index += 1;
      return [...items, emptyCriterion(index)];
    });
  }

  async function submit() {
    const parsed = criteria.map((criterion) => ({
      criterionId: criterion.criterionId.trim(), category: "technical" as const, label: criterion.label.trim(),
      ...(criterion.labelAr.trim() ? { labelAr: criterion.labelAr.trim() } : {}),
      weight: Number(criterion.weight), minimumScore: Number(criterion.minimumScore),
      maximumScore: Number(criterion.maximumScore), evidenceRequired: criterion.evidenceRequired,
    }));
    if ((existing && !amendmentMode) || (amendmentMode && (!existing?.amendmentAllowed || !selectedAddendum)) || parsed.length < 2 || parsed.some((item) => !item.criterionId || !item.label || !Number.isFinite(item.weight) || item.weight < 0 || item.weight > 100 || !Number.isFinite(item.minimumScore) || !Number.isFinite(item.maximumScore) || item.minimumScore >= item.maximumScore) || parsed.reduce((total, item) => total + item.weight, 0) <= 0 ||
      new Set(parsed.map((item) => item.criterionId)).size !== parsed.length || committeeIds.length === 0 || approvalIds.length === 0 ||
      (alternativeMinimumAssessments !== "" && (!Number.isSafeInteger(Number(alternativeMinimumAssessments)) || Number(alternativeMinimumAssessments) < 1 || Number(alternativeMinimumAssessments) > committeeIds.length)) ||
      (alternativeDecisionAuthorityAccountId !== "" && !committeeIds.includes(alternativeDecisionAuthorityAccountId)) ||
      (technicalPassMark !== "" && (!Number.isFinite(Number(technicalPassMark)) || Number(technicalPassMark) < 0 || Number(technicalPassMark) > 100))) {
      setMessage(copy.configurationInvalid);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) { setMessage(copy.refreshSession); return; }
    const payload = amendmentMode && existing
      ? { expectedConfigurationVersion: existing.version, packageVersion: workspace.packageVersion, addendum: selectedAddendum, criteria: parsed }
      : { expectedVersion: workspace.expectedVersion, packageVersion: workspace.packageVersion, amendmentAllowed, criteria: parsed, committeeAccountIds: [...committeeIds].sort(), approvalAccountIds: [...approvalIds].sort(),
          alternativeMinimumAssessments: alternativeMinimumAssessments === "" ? null : Number(alternativeMinimumAssessments),
          alternativeDecisionAuthorityAccountId: alternativeDecisionAuthorityAccountId || null,
          technicalPassMarkPercentage: technicalPassMark === "" ? null : Number(technicalPassMark) };
    const fingerprint = JSON.stringify(payload);
    if (command.current?.fingerprint !== fingerprint) command.current = { fingerprint, id: crypto.randomUUID() };
    const commandId = command.current.id;
    setPending(true);
    try {
      const [addendumNumber, addendumVersion] = amendmentMode ? selectedAddendum.split(":").map(Number) : [0, 0];
      const body = amendmentMode
        ? { commandId, expectedConfigurationVersion: existing?.version, packageVersion: workspace.packageVersion, addendumNumber, addendumVersion, criteria: parsed }
        : { commandId, expectedVersion: workspace.expectedVersion, packageVersion: workspace.packageVersion, amendmentAllowed,
            criteria: parsed, committeeAccountIds: [...committeeIds].sort(), approvalAccountIds: [...approvalIds].sort(),
            alternative_minimum_assessments: alternativeMinimumAssessments === "" ? null : Number(alternativeMinimumAssessments),
            alternative_decision_authority_account_id: alternativeDecisionAuthorityAccountId || null,
            technical_pass_mark_percentage: technicalPassMark === "" ? null : Number(technicalPassMark) };
      const response = await fetch(amendmentMode
        ? `/api/tenders/${encodeURIComponent(tenderId)}/evaluation-configuration/amend`
        : `/api/tenders/${encodeURIComponent(tenderId)}/evaluation-configuration`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
        body: JSON.stringify(body),
      });
      if (response.status === 201 || response.status === 200) {
        command.current = null;
        setMessage(copy.configurationSaved);
        window.location.reload();
      } else if (response.status === 409) { command.current = null; setMessage(copy.configurationConflict); }
      else if (response.status === 403) { command.current = null; setMessage(copy.configurationDenied); }
      else if (response.status === 422) { command.current = null; setMessage(copy.configurationInvalid); }
      else setMessage(copy.configurationFailed);
    } catch { setMessage(copy.configurationFailed); }
    finally { setPending(false); }
  }

  function candidateList(title: string, candidates: Candidate[], selected: string[], setSelected: ((value: string[]) => void) | undefined, empty: string, locked = false) {
    return <fieldset className="space-y-2 rounded-lg border p-4">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {candidates.length === 0 ? <p className="text-muted-foreground text-sm">{empty}</p> : candidates.map((candidate) => (
        <label key={candidate.accountId} className="flex items-start gap-3 rounded-md border p-3 text-sm">
          <input type="checkbox" disabled={locked} checked={selected.includes(candidate.accountId)} onChange={() => { if (setSelected) toggle(selected, setSelected, candidate.accountId); }} className="mt-1" />
          <span><span className="block font-medium" dir="auto">{candidate.label}</span><span className="text-muted-foreground" dir="auto">{candidate.roleReference}</span></span>
        </label>
      ))}
    </fieldset>;
  }

  return <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto grid w-full max-w-5xl gap-5">
    <Link className="w-fit text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/opening`}>{copy.backToOpeningQueue}</Link>
    <header className="space-y-1">
      <h1 className="text-2xl font-semibold tracking-tight">{copy.configurationTitle}</h1>
      <p className="text-muted-foreground text-sm">{copy.configurationDescription}</p>
      {existing
        ? <p className="text-muted-foreground text-sm" dir="ltr">{copy.configurationReady.replace("{version}", String(existing.version)).replace("{package}", String(workspace.packageVersion))}</p>
        : <p className="text-muted-foreground text-sm">{copy.configurationMissing} <span dir="ltr">· v{workspace.packageVersion}</span></p>}
    </header>
    {existing && !amendmentMode ? <>
      <div className="rounded-lg border p-4"><p className="font-medium">{copy.configurationReadOnly}</p>
        <p className="mt-3 text-sm">{copy.technicalPassMark}: {existing.technicalPassMarkPercentage == null ? copy.notConfigured : `${existing.technicalPassMarkPercentage}%`}</p>
        <p className="text-sm">{copy.alternativeMinimumAssessments}: {existing.alternativeMinimumAssessments ?? copy.notConfigured}</p>
        <p className="text-sm">{copy.alternativeDecisionAuthority}: {existing.alternativeDecisionAuthorityAccountId ?? copy.notConfigured}</p>
        <div className="mt-4 grid gap-3">{existing.criteria.map((item) => <article key={item.criterionId} className="rounded-md bg-muted/40 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="font-medium" dir="auto">{locale === "ar" ? item.labelAr ?? item.label : item.label}</h2><span className="text-muted-foreground text-sm" dir="ltr">{item.weight}% · {item.minimumScore}–{item.maximumScore}</span></div>
          {locale === "ar" && item.labelAr ? <p className="text-muted-foreground text-sm" dir="ltr">{item.label}</p> : null}
        </article>)}</div>
        {candidateList(copy.committeeTitle, workspace.committeeCandidates, existing.committeeAccountIds, undefined, copy.noCommitteeCandidates, true)}
        {candidateList(copy.approvalsTitle, workspace.approvalCandidates, existing.approvalAccountIds, undefined, copy.noApprovalCandidates, true)}
      </div>
      {existing.amendmentAllowed ? (workspace.publishedAddenda.length > 0
        ? <Button type="button" variant="outline" onClick={() => setAmendmentMode(true)}>{copy.startCriteriaAmendment}</Button>
        : <p className="text-muted-foreground text-sm">{copy.noCriteriaAddenda}</p>) : null}
    </> : <>
      {amendmentMode ? <label className="grid max-w-xl gap-2 text-sm"><span className="font-medium">{copy.chooseCriteriaAddendum}</span>
        <select className="bg-background h-10 rounded-md border px-3" value={selectedAddendum} onChange={(event) => setSelectedAddendum(event.target.value)}>
          <option value="">{copy.chooseCriteriaAddendum}</option>
          {workspace.publishedAddenda.map((addendum) => <option key={`${addendum.number}:${addendum.businessVersion}`} value={`${addendum.number}:${addendum.businessVersion}`}>
            {copy.criteriaAddendumOption.replace("{number}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(addendum.number)).replace("{version}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(addendum.businessVersion))}
          </option>)}
        </select>
      </label> : null}
      <section className="space-y-3 rounded-lg border p-4">
        <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{copy.criteriaTitle}</h2><Button type="button" variant="outline" onClick={appendCriterion}>{copy.addCriterion}</Button></div>
        {criteria.map((criterion, index) => <fieldset key={index} className="grid gap-3 rounded-lg border p-4 md:grid-cols-2">
          <legend className="px-1 text-sm font-medium">{copy.criterionId} {index + 1}</legend>
          <label className="grid gap-1 text-sm"><span>{copy.criterionId}</span><input className="bg-background h-10 rounded-md border px-3" value={criterion.criterionId} onChange={(event) => update(index, { criterionId: event.target.value })} maxLength={80} /></label>
          <label className="grid gap-1 text-sm"><span>{copy.criterionName}</span><input className="bg-background h-10 rounded-md border px-3" value={criterion.label} onChange={(event) => update(index, { label: event.target.value })} maxLength={240} /></label>
          <label className="grid gap-1 text-sm"><span>{copy.criterionNameAr}</span><input className="bg-background h-10 rounded-md border px-3" dir="auto" lang="ar" value={criterion.labelAr} onChange={(event) => update(index, { labelAr: event.target.value })} maxLength={240} /></label>
          <label className="grid gap-1 text-sm"><span>{copy.criterionWeight}</span><input className="bg-background h-10 rounded-md border px-3" type="number" min="0" max="100" step="0.01" value={criterion.weight} onChange={(event) => update(index, { weight: event.target.value })} /></label>
          <label className="grid gap-1 text-sm"><span>{copy.minimumScore}</span><input className="bg-background h-10 rounded-md border px-3" type="number" step="0.01" value={criterion.minimumScore} onChange={(event) => update(index, { minimumScore: event.target.value })} /></label>
          <label className="grid gap-1 text-sm"><span>{copy.maximumScore}</span><input className="bg-background h-10 rounded-md border px-3" type="number" step="0.01" value={criterion.maximumScore} onChange={(event) => update(index, { maximumScore: event.target.value })} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={criterion.evidenceRequired} onChange={(event) => update(index, { evidenceRequired: event.target.checked })} />{copy.evidenceRequired}</label>
          {criteria.length > 2 ? <Button type="button" variant="ghost" className="w-fit" onClick={() => setCriteria((items) => items.filter((_, itemIndex) => itemIndex !== index))}>{copy.removeCriterion}</Button> : null}
        </fieldset>)}
      </section>
      {candidateList(copy.committeeTitle, workspace.committeeCandidates, committeeIds, setCommitteeIds, copy.noCommitteeCandidates, amendmentMode)}
      {candidateList(copy.approvalsTitle, workspace.approvalCandidates, approvalIds, setApprovalIds, copy.noApprovalCandidates, amendmentMode)}
      {!amendmentMode ? <section className="grid gap-3 rounded-lg border p-4 md:grid-cols-2">
        <label className="grid gap-2 text-sm md:col-span-2" htmlFor="technical-pass-mark"><span className="font-medium">{copy.technicalPassMark}</span>
          <input id="technical-pass-mark" className="bg-background h-10 rounded-md border px-3 md:max-w-48" type="number" min="0" max="100" step="0.01" inputMode="decimal" value={technicalPassMark} onChange={(event) => setTechnicalPassMark(event.target.value)} />
          <span className="text-muted-foreground text-xs">{copy.technicalPassMarkHelp}</span>
        </label>
        <label className="grid gap-2 text-sm" htmlFor="alternative-minimum-assessments"><span className="font-medium">{copy.alternativeMinimumAssessments}</span>
          <input id="alternative-minimum-assessments" className="bg-background h-10 rounded-md border px-3" type="number" min="1" max={committeeIds.length || undefined} step="1" inputMode="numeric" value={alternativeMinimumAssessments} onChange={(event) => setAlternativeMinimumAssessments(event.target.value)} />
        </label>
        <label className="grid gap-2 text-sm" htmlFor="alternative-decision-authority"><span className="font-medium">{copy.alternativeDecisionAuthority}</span>
          <select id="alternative-decision-authority" className="bg-background h-10 rounded-md border px-3" value={alternativeDecisionAuthorityAccountId} onChange={(event) => setAlternativeDecisionAuthorityAccountId(event.target.value)}>
            <option value="">{copy.notConfigured}</option>
            {workspace.committeeCandidates.filter((candidate) => committeeIds.includes(candidate.accountId)).map((candidate) => <option key={candidate.accountId} value={candidate.accountId}>{candidate.label} · {candidate.roleReference}</option>)}
          </select>
        </label>
        <p className="text-muted-foreground text-sm md:col-span-2">{copy.alternativeConfigurationHelp}</p>
      </section> : null}
      {!amendmentMode ? <label className="flex items-start gap-3 rounded-lg border p-4 text-sm"><input type="checkbox" checked={amendmentAllowed} onChange={(event) => setAmendmentAllowed(event.target.checked)} className="mt-1" /><span>{copy.allowAmendment}<span className="text-muted-foreground mt-1 block">{copy.configurationReadOnly}</span></span></label> : null}
      <p className="text-muted-foreground text-sm">{copy.financialNotConfigured}</p>
      {message ? <p role="status" aria-live="polite" className="text-sm">{message}</p> : null}
      <Button type="button" onClick={submit} disabled={pending || workspace.committeeCandidates.length === 0 || workspace.approvalCandidates.length === 0}>
        {pending ? copy.savingConfiguration : amendmentMode ? copy.saveCriteriaAmendment : copy.saveConfiguration}
      </Button>
      {amendmentMode ? <Button type="button" variant="ghost" className="w-fit" onClick={() => { setAmendmentMode(false); setSelectedAddendum(""); setMessage(""); }}>{copy.cancelCriteriaAmendment}</Button> : null}
    </>}
  </section>;
}
