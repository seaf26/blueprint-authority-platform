"use client";

import { useEffect, useRef, useState } from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import {
  CameraIcon,
  CheckIcon,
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
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { VoiceTextarea } from "@/components/voice-textarea";
import { type AgentFillForm, requestAgentFill } from "@/lib/agent-fill";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

/**
 * Spec 357 (owner decision 15 Dec 2026): the site agent. An "Agent" button in the top bar on every page opens a side
 * panel. The person writes or says one request (and may add a photo); the agent splits it into site-form steps and drafts
 * each. Every step waits for the person: Confirm fills that form on the Site page, where they check it and press Send.
 * The button is not drawn while the AI is off or the person may fill no site form.
 */
type Form = AgentFillForm;
type Place = { projectId: string; contractId: string; projectLabel: string; forms: Form[] };
type Step = {
  form: Form;
  request: string;
  status: "ready" | "failed" | "limit-reached";
  reply: string;
  draft: Record<string, unknown> | null;
  observations: string[];
};
type StepState = "waiting" | "filled" | "skipped";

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
    filled: "Filled in. Check it and press Send in the form.",
    openAgain: "Open the form",
    skipped: "Skipped.",
    stepFailed: "This form could not be prepared. Fill it in yourself or try again.",
    stepLimit: "Your company has used this month's AI answers.",
    note: "Nothing is sent until you press Send in each form. The agent never approves, signs or pays.",
    left: "{count} AI answers left this month for your company.",
    again: "New request",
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
    filled: "تم ملء النموذج. راجعه واضغط إرسال في النموذج.",
    openAgain: "افتح النموذج",
    skipped: "تم التخطي.",
    stepFailed: "تعذّر تجهيز هذا النموذج. املأه بنفسك أو حاول مرة أخرى.",
    stepLimit: "استخدمت شركتك إجابات الذكاء الاصطناعي لهذا الشهر.",
    note: "لا يُرسل شيء حتى تضغط إرسال في كل نموذج. الوكيل لا يعتمد ولا يوقّع ولا يصرف.",
    left: "متبقٍ {count} إجابة هذا الشهر لشركتك.",
    again: "طلب جديد",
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

const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function SiteAgentButton({ locale }: { locale: DashboardLocale }) {
  const copy = siteAgentCopy[locale];
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [open, setOpen] = useState(false);
  const [contractId, setContractId] = useState("");
  const [request, setRequest] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [result, setResult] = useState<{ reply: string; steps: Step[]; contractId: string; photo: File | null } | null>(
    null,
  );
  const [stepStates, setStepStates] = useState<StepState[]>([]);
  const photoInput = useRef<HTMLInputElement>(null);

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

  // The contract on screen, when the person may use the agent there; otherwise their first.
  const onScreen = search.get("contractId");
  useEffect(() => {
    if (!places) return;
    const here = places.find((place) => place.contractId === onScreen);
    setContractId(
      (current) => here?.contractId ?? (places.some((p) => p.contractId === current) ? current : places[0].contractId),
    );
  }, [places, onScreen]);

  if (!places || places.length === 0) return null;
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
      setResult({ reply: data.reply, steps: data.steps, contractId: place.contractId, photo });
      setStepStates(data.steps.map(() => "waiting"));
      setRemaining(Number.isSafeInteger(data.remainingThisMonth) ? data.remainingThisMonth : 0);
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
    setOpen(false);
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

  function startAgain() {
    setResult(null);
    setStepStates([]);
    setRequest("");
    setPhoto(null);
    setProblem("");
  }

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

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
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
            <p className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
              {copy.canDo}
              {place.forms.map((form) => (
                <span className="bg-muted rounded-full px-2 py-0.5" key={form}>
                  {copy.forms[form]}
                </span>
              ))}
            </p>

            {result ? (
              <section className="flex flex-col gap-3" data-testid="site-agent-result">
                <p className="text-sm" dir="auto">
                  {result.reply || (result.steps.length === 0 ? copy.nothing : "")}
                </p>
                <ol className="flex flex-col gap-3">
                  {result.steps.map((step, index) => {
                    const Icon = ICONS[step.form];
                    const state = stepStates[index] ?? "waiting";
                    return (
                      <li
                        className="bg-card flex flex-col gap-2 rounded-xl border p-3 shadow-xs"
                        data-form={step.form}
                        data-testid="site-agent-step"
                        // biome-ignore lint/suspicious/noArrayIndexKey: a step's place in the plan is its identity.
                        key={index}
                      >
                        <div className="flex items-center gap-2">
                          <span className="bg-primary/10 text-primary grid size-7 place-items-center rounded-md">
                            <Icon aria-hidden className="size-4" />
                          </span>
                          <span className="text-muted-foreground text-xs tabular-nums">
                            {numbers.format(index + 1)}
                          </span>
                          <span className="font-medium">{copy.forms[step.form]}</span>
                        </div>
                        <p className="text-sm" dir="auto">
                          {step.request}
                        </p>
                        {step.status === "ready" && step.reply ? (
                          <p className="text-muted-foreground text-xs" dir="auto">
                            {step.reply}
                          </p>
                        ) : null}
                        {step.status !== "ready" ? (
                          <p className="text-destructive text-xs">
                            {step.status === "limit-reached" ? copy.stepLimit : copy.stepFailed}
                          </p>
                        ) : state === "filled" ? (
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <CheckIcon aria-hidden className="text-primary size-4" />
                            <span>{copy.filled}</span>
                            <button
                              className="underline underline-offset-2"
                              onClick={() => openForm(step, false)}
                              type="button"
                            >
                              {copy.openAgain}
                            </button>
                          </div>
                        ) : state === "skipped" ? (
                          <p className="text-muted-foreground text-xs">{copy.skipped}</p>
                        ) : (
                          <div className="flex gap-2">
                            <Button onClick={() => confirm(index)} size="sm" type="button">
                              {copy.confirm}
                            </Button>
                            <Button
                              onClick={() =>
                                setStepStates((states) => states.map((value, at) => (at === index ? "skipped" : value)))
                              }
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              {copy.skip}
                            </Button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
                <Button className="self-start" onClick={startAgain} size="sm" type="button" variant="outline">
                  {copy.again}
                </Button>
              </section>
            ) : busy ? (
              <AiWorkingSteps active={busy} locale={locale} steps={copy.steps} title={copy.working} stepMs={2500} />
            ) : (
              <div className="flex flex-col gap-2">
                <VoiceTextarea
                  className="min-h-28"
                  dir="auto"
                  disabled={busy}
                  locale={locale}
                  maxLength={2000}
                  onChange={(event) => setRequest(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void prepare();
                  }}
                  placeholder={copy.placeholder}
                  value={request}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button disabled={!request.trim()} onClick={() => void prepare()} type="button">
                    <SparklesIcon aria-hidden className="size-4" />
                    {copy.prepare}
                  </Button>
                  {photo ? (
                    <span className="bg-muted inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs">
                      <CameraIcon aria-hidden className="size-3.5" />
                      <bdi className="max-w-36 truncate">{photo.name}</bdi>
                      <button aria-label={copy.removePhoto} onClick={() => setPhoto(null)} type="button">
                        <XIcon aria-hidden className="size-3.5" />
                      </button>
                    </span>
                  ) : (
                    <Button onClick={() => photoInput.current?.click()} size="sm" type="button" variant="ghost">
                      <CameraIcon aria-hidden className="size-4" />
                      {copy.photo}
                    </Button>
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
                </div>
                <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  <MicIcon aria-hidden className="size-3.5" />
                  {copy.note}
                </p>
              </div>
            )}
            {problem ? (
              <p className="text-destructive text-sm" role="alert">
                {problem}
              </p>
            ) : null}
          </div>

          <div className="border-t px-4 py-3">
            <AiAllowance>{copy.left.replace("{count}", numbers.format(remaining))}</AiAllowance>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
