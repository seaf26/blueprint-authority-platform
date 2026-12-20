"use client";

import { useEffect, useRef, useState } from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { cn } from "cn";
import {
  CameraIcon,
  CheckIcon,
  CircleSlashIcon,
  ClipboardCheckIcon,
  type LucideIcon,
  MessageCircleQuestionIcon,
  MicIcon,
  NotebookPenIcon,
  SparklesIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";

import { AiAllowance, AiMark, AiWorkingSteps } from "@/components/ai/ai-parts";
import {
  Confirmation,
  ConfirmationActions,
  ConfirmationBody,
  ConfirmationHeader,
  ConfirmationOutcome,
} from "@/components/ai-elements/confirmation";
import { Plan, type PlanStepStatus } from "@/components/ai-elements/plan";
import { PromptInput } from "@/components/ai-elements/prompt-input";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { InputGroupButton } from "@/components/ui/input-group";
import { Message, MessageContent } from "@/components/ui/message";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { type AgentFillForm, requestAgentFill, useAgentSent } from "@/lib/agent-fill";
import { askKey, readKeptChat, writeKeptChat } from "@/lib/ai/ask-history";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

import { useViewerAccountId } from "../viewer-access";

/**
 * Spec 357 (owner decision 15 Dec 2026): the site agent. An "Agent" button in the top bar on every page opens a side
 * panel. The person writes or says one request (and may add a photo); the agent splits it into site-form steps and drafts
 * each. Every step waits for the person: Confirm fills that form on the Site page, where they check it and press Send.
 * The button is not drawn while the AI is off or the person may fill no site form.
 */
type Form = AgentFillForm;
export type AgentPlace = { projectId: string; contractId: string; projectLabel: string; forms: Form[] };
type Step = {
  form: Form;
  request: string;
  status: "ready" | "failed" | "limit-reached";
  reply: string;
  draft: Record<string, unknown> | null;
  observations: string[];
};
type StepState = "waiting" | "filled" | "sent" | "skipped";

export const siteAgentCopy = {
  en: {
    button: "Agent",
    title: "Site agent",
    intro: "Tell me what to prepare. I fill in the forms; you check and send each one.",
    contract: "Contract",
    canDo: "I can prepare:",
    placeholder: "For example: Inspection request for the level 2 column rebar, grid C4 to C6, tomorrow morning.",
    photo: "Add a photo",
    removePhoto: "Remove photo",
    prepare: "Prepare",
    working: "Preparing your forms…",
    steps: ["Reading your request", "Planning the steps", "Filling in each form", "Checking the drafts"],
    nothing: "There is nothing here I can prepare yet.",
    confirm: "Confirm",
    skip: "Skip",
    filled: "Filled in, not sent yet. Check the form and press Send.",
    sent: "Sent.",
    sentNumber: "Sent: No. {number}.",
    openAgain: "Open the form",
    skipped: "Skipped.",
    stepFailed: "This form could not be prepared. Fill it in yourself or try again.",
    stepLimit: "Your company has used this month's AI answers.",
    note: "Nothing is sent until you press Send in each form. The agent never approves, signs or pays.",
    left: "{count} AI answers left this month for your company.",
    again: "New request",
    you: "You",
    plan: "Plan",
    progress: "{done} of {count} done",
    send: "Prepare the forms",
    request: "Your request",
    forms: {
      "inspection-request": "Inspection request",
      rfi: "RFI",
      ncr: "NCR",
      "daily-report": "Daily report",
    },
    failed: {
      declined: "The agent could not help with this request.",
      "limit-reached": "Your company has used this month's AI answers.",
      busy: "The agent did not answer. Try again in a moment.",
      disabled: "The AI is turned off.",
      other: "The request could not be prepared. Try again.",
    },
  },
  ar: {
    button: "الوكيل",
    title: "وكيل الموقع",
    intro: "أخبرني بما تريد تجهيزه. أملأ النماذج، وأنت تراجع كل نموذج وترسله.",
    contract: "العقد",
    canDo: "أستطيع تجهيز:",
    placeholder: "مثال: طلب استلام حديد أعمدة الدور الثاني، محاور C4 إلى C6، صباح الغد.",
    photo: "أضف صورة",
    removePhoto: "احذف الصورة",
    prepare: "جهّز",
    working: "جارٍ تجهيز النماذج…",
    steps: ["قراءة طلبك", "تخطيط الخطوات", "ملء كل نموذج", "مراجعة المسودات"],
    nothing: "لا يوجد هنا ما أستطيع تجهيزه بعد.",
    confirm: "تأكيد",
    skip: "تخطَّ",
    filled: "تم ملء النموذج ولم يُرسل بعد. راجعه واضغط إرسال.",
    sent: "تم الإرسال.",
    sentNumber: "تم الإرسال: رقم {number}.",
    openAgain: "افتح النموذج",
    skipped: "تم التخطي.",
    stepFailed: "تعذّر تجهيز هذا النموذج. املأه بنفسك أو حاول مرة أخرى.",
    stepLimit: "استخدمت شركتك إجابات الذكاء الاصطناعي لهذا الشهر.",
    note: "لا يُرسل شيء حتى تضغط إرسال في كل نموذج. الوكيل لا يعتمد ولا يوقّع ولا يصرف.",
    left: "متبقٍ {count} إجابة هذا الشهر لشركتك.",
    again: "طلب جديد",
    you: "أنت",
    plan: "الخطة",
    progress: "تم {done} من {count}",
    send: "جهّز النماذج",
    request: "طلبك",
    forms: {
      "inspection-request": "طلب استلام",
      rfi: "استفسار فني (RFI)",
      ncr: "عدم مطابقة (NCR)",
      "daily-report": "التقرير اليومي",
    },
    failed: {
      declined: "تعذّر على الوكيل المساعدة في هذا الطلب.",
      "limit-reached": "استخدمت شركتك إجابات الذكاء الاصطناعي لهذا الشهر.",
      busy: "لم يرد الوكيل. حاول مرة أخرى بعد قليل.",
      disabled: "الذكاء الاصطناعي متوقف.",
      other: "تعذّر تجهيز الطلب. حاول مرة أخرى.",
    },
  },
} as const;

const ICONS: Record<Form, LucideIcon> = {
  "inspection-request": ClipboardCheckIcon,
  rfi: MessageCircleQuestionIcon,
  ncr: TriangleAlertIcon,
  "daily-report": NotebookPenIcon,
};

/** The Site page section each form opens at. */
export const AGENT_FORM_ANCHORS: Record<Form, string> = {
  "inspection-request": "site-inspection-request",
  rfi: "site-rfi-form",
  ncr: "site-ncr-workflow",
  "daily-report": "site-daily-progress-report",
};

/** A plan line's mark: filled is done, the next form to check is current, failed and skipped are crossed out. */
function planStatus(step: Step, state: StepState, isNext: boolean): PlanStepStatus {
  if (step.status !== "ready") return "error";
  if (state === "filled" || state === "sent") return "done";
  if (state === "skipped") return "skipped";
  return isNext ? "running" : "pending";
}

const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

type KeptPlan = {
  reply: string;
  steps: Step[];
  contractId: string;
  request: string;
  states: StepState[];
  labels: string[];
};

function isKeptPlan(value: unknown): value is KeptPlan {
  const plan = value as Partial<KeptPlan> | null;
  return (
    typeof plan?.reply === "string" &&
    typeof plan.contractId === "string" &&
    typeof plan.request === "string" &&
    Array.isArray(plan.steps) &&
    Array.isArray(plan.states) &&
    Array.isArray(plan.labels) &&
    plan.states.length === plan.steps.length
  );
}

export function SiteAgentButton({ locale }: { locale: DashboardLocale }) {
  const copy = siteAgentCopy[locale];
  const [places, setPlaces] = useState<AgentPlace[] | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    void fetch("/api/agent", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!live || data?.status !== "ready" || data.available !== true || !Array.isArray(data.contracts)) return;
        if (data.contracts.length === 0) return;
        setPlaces(data.contracts);
        setRemaining(Number.isSafeInteger(data.remainingThisMonth) ? data.remainingThisMonth : 0);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (!places || places.length === 0) return null;

  return (
    <>
      <Button
        aria-label={copy.title}
        className="gap-1.5"
        data-testid="site-agent-button"
        onClick={() => setOpen(true)}
        size="sm"
        type="button"
        variant="outline"
      >
        <SparklesIcon aria-hidden className="size-4" />
        <span className="hidden sm:inline">{copy.button}</span>
      </Button>
      <Sheet onOpenChange={setOpen} open={open}>
        <SheetContent
          className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
          data-testid="site-agent-panel"
          dir={locale === "ar" ? "rtl" : "ltr"}
          side={locale === "ar" ? "left" : "right"}
        >
          <SheetHeader className="border-b py-3 pr-12 pl-4">
            <div className="flex items-center gap-3">
              <AiMark />
              <div className="min-w-0">
                <SheetTitle>{copy.title}</SheetTitle>
                <SheetDescription>{copy.intro}</SheetDescription>
              </div>
            </div>
          </SheetHeader>
          <SiteAgentWorkspace
            locale={locale}
            onLeave={() => setOpen(false)}
            onRemaining={setRemaining}
            places={places}
            remaining={remaining}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}

/**
 * The agent itself: the contract, the request box, the plan and one confirmation per form. Drawn in the top-bar panel
 * and, full width, on the project's AI assistant page (owner request 16 Dec 2026).
 */
export function SiteAgentWorkspace({
  locale,
  places,
  remaining,
  onRemaining,
  onLeave,
  layout = "panel",
}: {
  locale: DashboardLocale;
  places: AgentPlace[];
  remaining: number;
  onRemaining: (remaining: number) => void;
  /** Called when a confirmed form opens on the Site page. */
  onLeave?: () => void;
  layout?: "panel" | "page";
}) {
  const copy = siteAgentCopy[locale];
  const page = layout === "page";
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const [contractId, setContractId] = useState("");
  const [request, setRequest] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [result, setResult] = useState<{
    reply: string;
    steps: Step[];
    contractId: string;
    photo: File | null;
    request: string;
  } | null>(null);
  const [stepStates, setStepStates] = useState<StepState[]>([]);
  const [sentLabels, setSentLabels] = useState<string[]>([]);
  const photoInput = useRef<HTMLInputElement>(null);

  // Owner request 20 Dec 2026: the last plan stays on this device (until "New request" or sign-out), so reopening the
  // agent shows what was prepared and what was really sent. The photo is not kept.
  const accountId = useViewerAccountId();
  const keptKey = accountId ? askKey(accountId, "site-agent") : null;
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    if (!keptKey || restored) return;
    setRestored(true);
    const [kept] = readKeptChat(keptKey, isKeptPlan);
    if (!kept || !places.some((item) => item.contractId === kept.contractId)) return;
    setResult({
      reply: kept.reply,
      steps: kept.steps,
      contractId: kept.contractId,
      photo: null,
      request: kept.request,
    });
    setStepStates(kept.states);
    setSentLabels(kept.labels);
  }, [keptKey, restored, places]);
  useEffect(() => {
    if (!keptKey || !restored) return;
    writeKeptChat(
      keptKey,
      result
        ? [
            {
              reply: result.reply,
              steps: result.steps,
              contractId: result.contractId,
              request: result.request,
              states: stepStates,
              labels: sentLabels,
            },
          ]
        : [],
    );
  }, [keptKey, restored, result, stepStates, sentLabels]);
  // A form on the Site page was really sent: the first filled step of that form on that contract becomes "Sent".
  useAgentSent((sent) => {
    if (!result || result.contractId !== sent.contractId) return;
    const index = result.steps.findIndex(
      (step, at) => step.form === sent.form && (stepStates[at] ?? "waiting") === "filled",
    );
    if (index < 0) return;
    setStepStates((states) => states.map((state, at) => (at === index ? "sent" : state)));
    setSentLabels((labels) => {
      const next = [...labels];
      next[index] = sent.label;
      return next;
    });
  });

  // The contract on screen, when the person may use the agent there; otherwise their first.
  const onScreen = search.get("contractId");
  useEffect(() => {
    if (!places) return;
    const here = places.find((place) => place.contractId === onScreen);
    setContractId(
      (current) => here?.contractId ?? (places.some((p) => p.contractId === current) ? current : places[0].contractId),
    );
  }, [places, onScreen]);

  const place = places.find((item) => item.contractId === contractId) ?? places[0];

  async function prepare() {
    const text = request.trim();
    if (!text || busy) return;
    setBusy(true);
    setProblem("");
    setResult(null);
    try {
      const body = new FormData();
      body.append("request", text.slice(0, 2000));
      body.append("locale", locale);
      if (photo) body.append("photo", photo, photo.name || "photo.jpg");
      const response = await fetch(`/api/contracts/${encodeURIComponent(place.contractId)}/agent/plans`, {
        method: "POST",
        cache: "no-store",
        headers: { "X-CSRF-Token": csrfToken() ?? "" },
        body,
      });
      const data = await response.json().catch(() => null);
      if (data?.status !== "ready" || !Array.isArray(data.steps)) {
        const key = data?.status as keyof typeof copy.failed;
        setProblem(copy.failed[key in copy.failed ? key : "other"]);
        return;
      }
      setResult({ reply: data.reply, steps: data.steps, contractId: place.contractId, photo, request: text });
      setStepStates(data.steps.map(() => "waiting"));
      setSentLabels([]);
      onRemaining(Number.isSafeInteger(data.remainingThisMonth) ? data.remainingThisMonth : 0);
    } catch {
      setProblem(copy.failed.other);
    } finally {
      setBusy(false);
    }
  }

  function openForm(step: Step, fill: boolean) {
    if (!result) return;
    const target = places?.find((item) => item.contractId === result.contractId);
    if (!target) return;
    if (fill && step.draft) {
      requestAgentFill({
        form: step.form,
        contractId: target.contractId,
        draft: step.draft,
        observations: step.observations,
        photo: result.photo,
      });
    }
    const anchor = AGENT_FORM_ANCHORS[step.form];
    onLeave?.();
    if (pathname === "/dashboard/site" && onScreen === target.contractId) {
      window.location.hash = anchor;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      return;
    }
    router.push(
      `/dashboard/site?projectId=${encodeURIComponent(target.projectId)}&contractId=${encodeURIComponent(target.contractId)}#${anchor}`,
    );
  }

  function confirm(index: number) {
    const step = result?.steps[index];
    if (!step || step.status !== "ready") return;
    setStepStates((states) => states.map((state, at) => (at === index ? "filled" : state)));
    openForm(step, true);
  }

  const nextWaiting = result
    ? result.steps.findIndex((step, index) => step.status === "ready" && (stepStates[index] ?? "waiting") === "waiting")
    : -1;

  function startAgain() {
    setResult(null);
    setStepStates([]);
    setSentLabels([]);
    setRequest("");
    setPhoto(null);
    setProblem("");
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className={cn("flex w-full flex-col gap-4 px-4 py-4", page && "mx-auto max-w-3xl py-6")}>
          {places.length > 1 ? (
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">{copy.contract}</span>
              <select
                className="bg-background h-9 rounded-md border px-2"
                disabled={busy}
                onChange={(event) => setContractId(event.target.value)}
                value={place.contractId}
              >
                {places.map((item) => (
                  <option key={item.contractId} value={item.contractId}>
                    {item.projectLabel || item.contractId.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-sm font-medium">
              <bdi>{place.projectLabel}</bdi>
            </p>
          )}
          {page ? <p className="text-sm">{copy.intro}</p> : null}
          <p className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
            {copy.canDo}
            {place.forms.map((form) => (
              <span className="bg-muted rounded-full px-2 py-0.5" key={form}>
                {copy.forms[form]}
              </span>
            ))}
          </p>

          {result || busy ? (
            <Message align="end">
              <MessageContent>
                <span className="sr-only">{copy.you}: </span>
                <Bubble align="end" variant="muted">
                  <BubbleContent className="whitespace-pre-line" dir="auto">
                    {result?.request ?? request}
                  </BubbleContent>
                </Bubble>
              </MessageContent>
            </Message>
          ) : null}

          {result ? (
            <Message data-testid="site-agent-result">
              <MessageContent className="gap-3">
                {result.reply || result.steps.length === 0 ? (
                  <p className="text-sm leading-relaxed" dir="auto">
                    {result.reply || copy.nothing}
                  </p>
                ) : null}
                {result.steps.length > 0 ? (
                  <Plan
                    progress={copy.progress
                      .replace("{done}", numbers.format(stepStates.filter((state) => state !== "waiting").length))
                      .replace("{count}", numbers.format(result.steps.length))}
                    steps={result.steps.map((step, index) => ({
                      key: `${index}-${step.form}`,
                      title: `${numbers.format(index + 1)}. ${copy.forms[step.form]}`,
                      status: planStatus(step, stepStates[index] ?? "waiting", index === nextWaiting),
                    }))}
                    title={copy.plan}
                  />
                ) : null}
                <ol className="flex flex-col gap-3">
                  {result.steps.map((step, index) => {
                    const Icon = ICONS[step.form];
                    const state = stepStates[index] ?? "waiting";
                    return (
                      <li
                        data-form={step.form}
                        data-testid="site-agent-step"
                        // biome-ignore lint/suspicious/noArrayIndexKey: a step's place in the plan is its identity.
                        key={index}
                      >
                        <Confirmation
                          state={
                            step.status !== "ready"
                              ? "failed"
                              : state === "filled" || state === "sent"
                                ? "accepted"
                                : state === "skipped"
                                  ? "rejected"
                                  : "waiting"
                          }
                        >
                          <ConfirmationHeader icon={<Icon />}>
                            <span className="text-muted-foreground text-xs tabular-nums">
                              {numbers.format(index + 1)}
                            </span>
                            <span>{copy.forms[step.form]}</span>
                          </ConfirmationHeader>
                          <ConfirmationBody>
                            <p>{step.request}</p>
                            {step.status === "ready" && step.reply ? (
                              <p className="text-muted-foreground text-xs">{step.reply}</p>
                            ) : null}
                          </ConfirmationBody>
                          {step.status !== "ready" ? (
                            <ConfirmationOutcome icon={<TriangleAlertIcon aria-hidden />} tone="error">
                              {step.status === "limit-reached" ? copy.stepLimit : copy.stepFailed}
                            </ConfirmationOutcome>
                          ) : state === "sent" ? (
                            <ConfirmationOutcome icon={<CheckIcon aria-hidden className="text-primary" />}>
                              <span>
                                {sentLabels[index]
                                  ? copy.sentNumber.replace("{number}", sentLabels[index] ?? "")
                                  : copy.sent}
                              </span>
                              <button
                                className="underline underline-offset-2"
                                onClick={() => openForm(step, false)}
                                type="button"
                              >
                                {copy.openAgain}
                              </button>
                            </ConfirmationOutcome>
                          ) : state === "filled" ? (
                            <ConfirmationOutcome icon={<TriangleAlertIcon aria-hidden />} tone="muted">
                              <span>{copy.filled}</span>
                              <button
                                className="underline underline-offset-2"
                                onClick={() => openForm(step, false)}
                                type="button"
                              >
                                {copy.openAgain}
                              </button>
                            </ConfirmationOutcome>
                          ) : state === "skipped" ? (
                            <ConfirmationOutcome icon={<CircleSlashIcon aria-hidden />} tone="muted">
                              {copy.skipped}
                            </ConfirmationOutcome>
                          ) : (
                            <ConfirmationActions>
                              <Button onClick={() => confirm(index)} size="sm" type="button">
                                <CheckIcon aria-hidden />
                                {copy.confirm}
                              </Button>
                              <Button
                                onClick={() =>
                                  setStepStates((states) =>
                                    states.map((value, at) => (at === index ? "skipped" : value)),
                                  )
                                }
                                size="sm"
                                type="button"
                                variant="ghost"
                              >
                                {copy.skip}
                              </Button>
                            </ConfirmationActions>
                          )}
                        </Confirmation>
                      </li>
                    );
                  })}
                </ol>
                <Button className="self-start" onClick={startAgain} size="sm" type="button" variant="outline">
                  {copy.again}
                </Button>
              </MessageContent>
            </Message>
          ) : busy ? (
            <Message>
              <MessageContent>
                <AiWorkingSteps active={busy} locale={locale} steps={copy.steps} title={copy.working} stepMs={2500} />
              </MessageContent>
            </Message>
          ) : null}
          {problem ? (
            <p className="text-destructive text-sm" role="alert">
              {problem}
            </p>
          ) : null}
        </div>
      </div>

      <div className="border-t">
        <div className={cn("flex w-full flex-col gap-2 px-4 py-3", page && "mx-auto max-w-3xl")}>
          {result || busy ? null : (
            <PromptInput
              attachments={
                photo ? (
                  <Attachment size="sm">
                    <AttachmentMedia>
                      <CameraIcon />
                    </AttachmentMedia>
                    <AttachmentContent>
                      <AttachmentTitle>
                        <bdi>{photo.name}</bdi>
                      </AttachmentTitle>
                    </AttachmentContent>
                    <AttachmentActions>
                      <AttachmentAction aria-label={copy.removePhoto} onClick={() => setPhoto(null)}>
                        <XIcon />
                      </AttachmentAction>
                    </AttachmentActions>
                  </Attachment>
                ) : undefined
              }
              className="[&_textarea]:min-h-28"
              label={copy.request}
              locale={locale}
              maxLength={2000}
              onSubmit={() => void prepare()}
              onValueChange={setRequest}
              placeholder={copy.placeholder}
              sendOn="mod-enter"
              submitLabel={copy.send}
              tools={
                photo ? null : (
                  <InputGroupButton onClick={() => photoInput.current?.click()} size="xs" variant="ghost">
                    <CameraIcon aria-hidden />
                    {copy.photo}
                  </InputGroupButton>
                )
              }
              value={request}
            />
          )}
          <input
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              event.target.value = "";
              if (file && PHOTO_TYPES.has(file.type) && file.size <= 5 * 1024 * 1024) setPhoto(file);
            }}
            ref={photoInput}
            type="file"
          />
          {result || busy ? null : (
            <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
              <MicIcon aria-hidden className="size-3.5 shrink-0" />
              {copy.note}
            </p>
          )}
          <AiAllowance>{copy.left.replace("{count}", numbers.format(remaining))}</AiAllowance>
        </div>
      </div>
    </>
  );
}
