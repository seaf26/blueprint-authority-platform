"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "cn";
import { ImagePlusIcon, MicIcon, RotateCcwIcon, SquareIcon } from "lucide-react";

import {
  AiAllowance,
  AiMark,
  AiStatus,
  AiVoiceBars,
  AiWorkingSteps,
  clock,
  useElapsed,
} from "@/components/ai/ai-parts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { VoiceTextarea } from "@/components/voice-textarea";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { dailyReportAssistantCopy } from "./site-assistant-copy";
import { type SpeechLike, shrinkPhoto, speechRecognition } from "./site-inspection-assistant";
import { MAX_VOICE_NOTE_SECONDS, type PendingVoiceNote, recorderType } from "./site-voice-notes";

type Cell = string | number | null;

/** The checked report the API returns (spec 350). Rate-library links are never part of it. */
export type DailyReportAssistantDraft = {
  reportDate: string | null;
  weather: string | null;
  labourCount: number | null;
  equipment: string[];
  completedActivities: string[];
  ongoingActivities: string[];
  issues: string[];
  delays: string[];
  sheet: {
    weatherCondition: "very-good" | "good" | "moderate" | "rainy" | "unworkable" | null;
    temperature: string | null;
    humidity: string | null;
    notes: string | null;
    activities: Record<string, Cell>[];
    materials: Record<string, Cell>[];
    staff: Record<string, Cell>[];
    workers: Record<string, Cell>[];
    equipment: Record<string, Cell>[];
  };
};

type Turn = { role: "engineer" | "assistant"; text: string };
type ErrorKey = keyof (typeof dailyReportAssistantCopy)["en"]["errors"];

/**
 * Spec 350 "Talk through the day": tap once to start, tap again when done. The words (and an optional photo) go to
 * the assistant together with the report as it stands; the whole report comes back through onDraft. The engineer
 * checks it and presses Issue, which uses the normal daily report command. Nothing is issued here.
 */
export function SiteDailyReportAssistant({
  contractId,
  locale,
  csrf,
  photo,
  disabled,
  currentReport,
  onPhoto,
  onDraft,
  onAvailability,
  onFallback,
  onRecording,
}: {
  contractId: string;
  locale: DashboardLocale;
  csrf: string;
  photo: File | null;
  disabled: boolean;
  /** The report as it stands, so hand-typed changes are kept when the assistant updates it. */
  currentReport: () => unknown;
  onPhoto: (file: File) => void;
  onDraft: (draft: DailyReportAssistantDraft, observations: string[]) => void;
  onAvailability: (available: boolean) => void;
  onFallback: () => void;
  /** The recording is kept as one of the report's voice notes; a new one replaces the last assistant recording. */
  onRecording: (note: PendingVoiceNote, replaces: string | null) => void;
}) {
  const copy = dailyReportAssistantCopy[locale];
  const [available, setAvailable] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [speech, setSpeech] = useState(false);
  const [talking, setTalking] = useState(false);
  const [heard, setHeard] = useState("");
  const [notHeard, setNotHeard] = useState(false);
  const [preview, setPreview] = useState("");
  // The recording's own microphone, so the sound bars follow the real voice level.
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const talked = useElapsed(talking);
  const fileInput = useRef<HTMLInputElement>(null);
  const recognition = useRef<SpeechLike | null>(null);
  const listeningEnded = useRef<Promise<void> | null>(null);
  const committed = useRef("");
  // Restarts after a pause are fine; a refused microphone or a dead service must not restart forever.
  const restarts = useRef(0);
  const speechBlocked = useRef(false);
  const transcript = useRef("");
  const talkingNow = useRef(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const recorded = useRef<Promise<PendingVoiceNote | null> | null>(null);
  const lastRecording = useRef<string | null>(null);
  const stopTimer = useRef<number | null>(null);
  const shrunk = useRef<{ source: File; result: File } | null>(null);

  useEffect(() => {
    let alive = true;
    void fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-daily-report-assistant`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (!alive) return;
        const on = body?.available === true;
        setAvailable(on);
        onAvailability(on);
        setRemaining(Number.isSafeInteger(body?.remainingThisMonth) ? body.remainingThisMonth : null);
      })
      .catch(() => alive && onAvailability(false));
    return () => {
      alive = false;
    };
  }, [contractId, onAvailability]);

  useEffect(() => {
    setSpeech(speechRecognition() !== null);
    return () => {
      talkingNow.current = false;
      recognition.current?.abort();
      if (recorder.current?.state === "recording") recorder.current.stop();
      if (stopTimer.current !== null) window.clearTimeout(stopTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!photo) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  if (!available) return null;

  /** Phones end recognition after a pause; while the engineer is still talking, start it again and keep the words. */
  function listen() {
    const Recognition = speechRecognition();
    if (!Recognition) return;
    const listener = new Recognition();
    listener.lang = locale === "ar" ? "ar-EG" : "en-GB";
    listener.continuous = true;
    listener.interimResults = true;
    listener.onresult = (event) => {
      let finals = "";
      let interim = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (!result) continue;
        if (result.isFinal) finals += `${result[0].transcript} `;
        else interim += `${result[0].transcript} `;
      }
      transcript.current = `${committed.current} ${finals}`.trim();
      setHeard(`${committed.current} ${finals}${interim}`.trim());
    };
    listener.onerror = (event) => {
      if (
        ["not-allowed", "service-not-allowed", "audio-capture", "network", "language-not-supported"].includes(
          event.error,
        )
      )
        speechBlocked.current = true;
    };
    listeningEnded.current = new Promise((resolve) => {
      listener.onend = () => {
        committed.current = transcript.current;
        if (talkingNow.current && recognition.current === listener && !speechBlocked.current && restarts.current < 30) {
          restarts.current += 1;
          listen();
          return;
        }
        resolve();
      };
    });
    recognition.current = listener;
    try {
      listener.start();
    } catch {
      recognition.current = null;
      listeningEnded.current = null;
    }
  }

  async function stopListening() {
    const listener = recognition.current;
    if (!listener) return;
    const ended = listeningEnded.current;
    listener.stop();
    // Final words arrive just after stop; give the browser a moment, but never hang the button.
    await Promise.race([ended, new Promise((resolve) => setTimeout(resolve, 2500))]);
    recognition.current = null;
  }

  /** Records the voice while talking, as a voice note for the report (max 2 minutes). */
  function startRecording() {
    const type = recorderType();
    if (type === null || !navigator.mediaDevices?.getUserMedia) {
      recorded.current = null;
      return;
    }
    recorded.current = (async () => {
      let microphone: MediaStream;
      try {
        microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        return null;
      }
      const media = type
        ? new MediaRecorder(microphone, { mimeType: type, audioBitsPerSecond: 32000 })
        : new MediaRecorder(microphone);
      setMicStream(microphone);
      const chunks: Blob[] = [];
      const startedAt = Date.now();
      const done = new Promise<PendingVoiceNote | null>((resolve) => {
        media.ondataavailable = (event) => {
          if (event.data.size) chunks.push(event.data);
        };
        media.onstop = () => {
          for (const track of microphone.getTracks()) track.stop();
          setMicStream(null);
          recorder.current = null;
          const recordedType = [media.mimeType, type].find((value) => value.length > 0) ?? "audio/webm";
          const blob = new Blob(chunks, { type: recordedType.split(";")[0] });
          if (!blob.size) return resolve(null);
          const seconds = Math.min(MAX_VOICE_NOTE_SECONDS, Math.max(1, Math.round((Date.now() - startedAt) / 1000)));
          resolve({ id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob), seconds });
        };
      });
      recorder.current = media;
      media.start();
      if (!talkingNow.current) media.stop();
      return done;
    })();
  }

  async function stopRecording() {
    if (recorder.current?.state === "recording") recorder.current.stop();
    const note = await (recorded.current ?? Promise.resolve(null));
    recorded.current = null;
    if (!note) return;
    onRecording(note, lastRecording.current);
    lastRecording.current = note.id;
  }

  function startTalk() {
    if (busy || disabled || talkingNow.current) return;
    talkingNow.current = true;
    setTalking(true);
    setError(null);
    setNotHeard(false);
    setHeard("");
    committed.current = "";
    transcript.current = "";
    restarts.current = 0;
    speechBlocked.current = false;
    listen();
    startRecording();
    // A voice note is at most 2 minutes, so the talk stops there too.
    stopTimer.current = window.setTimeout(() => void endTalk(), MAX_VOICE_NOTE_SECONDS * 1000);
  }

  async function endTalk() {
    if (!talkingNow.current) return;
    talkingNow.current = false;
    setTalking(false);
    if (stopTimer.current !== null) window.clearTimeout(stopTimer.current);
    stopTimer.current = null;
    await Promise.all([stopListening(), stopRecording()]);
    const said = transcript.current.trim();
    if (!said) {
      setNotHeard(true);
      return;
    }
    await ask(said);
  }

  async function ask(text: string) {
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("message", text.slice(0, 4000));
      body.append("history", JSON.stringify(turns.slice(-12)));
      body.append("current", JSON.stringify(currentReport()));
      body.append("locale", locale);
      if (photo) {
        if (shrunk.current?.source !== photo) {
          try {
            shrunk.current = { source: photo, result: await shrinkPhoto(photo) };
          } catch {
            setError("photo");
            return;
          }
        }
        body.append("photo", shrunk.current.result, shrunk.current.result.name);
      }
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-daily-report-assistant/drafts`,
        { method: "POST", headers: { "X-CSRF-Token": csrf }, body },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.status !== "ready") {
        const status = result?.status as string | undefined;
        const key: ErrorKey =
          status === "declined" || status === "limit-reached" || status === "busy" || status === "disabled"
            ? status
            : "other";
        setError(key);
        if (status === "limit-reached") setRemaining(0);
        // When the assistant cannot help at all, open the full form so the engineer can carry on by hand.
        if (key === "declined" || key === "limit-reached" || key === "disabled") onFallback();
        return;
      }
      setTurns((previous) => [
        ...previous,
        { role: "engineer", text: text.slice(0, 4000) },
        { role: "assistant", text: result.reply },
      ]);
      setRemaining(result.remainingThisMonth);
      setMessage("");
      setHeard("");
      setNotHeard(false);
      onDraft(result.draft as DailyReportAssistantDraft, Array.isArray(result.observations) ? result.observations : []);
    } catch {
      setError("other");
    } finally {
      setBusy(false);
    }
  }

  function startAgain() {
    setTurns([]);
    setHeard("");
    setMessage("");
    setNotHeard(false);
    setError(null);
  }

  const drafted = turns.length > 0;
  const lastReply = [...turns].reverse().find((turn) => turn.role === "assistant");
  const showTyping = !speech || notHeard || drafted;
  let talkLabel: string = copy.start;
  if (talking) talkLabel = copy.stop;
  if (busy) talkLabel = copy.asking;

  return (
    <section
      aria-labelledby="site-daily-assistant-title"
      className="bg-card flex flex-col gap-3 rounded-xl border p-3 shadow-xs"
      data-testid="site-daily-report-assistant"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <AiMark />
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3 id="site-daily-assistant-title" className="font-medium">
              {copy.title}
            </h3>
            {!drafted ? <p className="text-muted-foreground text-sm">{copy.description}</p> : null}
          </div>
        </div>
        <AiStatus busy={busy || talking} label={busy || talking ? copy.working : copy.ready} />
      </div>

      {speech ? (
        <button
          type="button"
          disabled={busy || disabled}
          aria-pressed={talking}
          onClick={() => (talkingNow.current ? void endTalk() : startTalk())}
          className={cn(
            "bg-primary text-primary-foreground focus-visible:ring-ring/50 flex min-h-16 items-center justify-center gap-3 rounded-full px-6 text-base font-semibold shadow-sm select-none focus-visible:ring-3 focus-visible:outline-none disabled:opacity-60",
            talking && "bg-destructive text-white",
          )}
        >
          {talking ? (
            <SquareIcon className="size-5" aria-hidden />
          ) : (
            <MicIcon className={cn("size-6", busy && "animate-pulse")} aria-hidden />
          )}
          {talkLabel}
        </button>
      ) : (
        <p role="status" className="text-sm">
          {copy.noSpeech}
        </p>
      )}
      {talking || (heard && busy) ? (
        <div className="bg-muted/40 flex flex-col gap-2 rounded-lg border px-3 py-2">
          {talking ? (
            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span aria-hidden className="bg-destructive size-2 animate-pulse rounded-full" />
                {copy.listening}
              </span>
              <AiVoiceBars active={talking} className="text-primary h-6 flex-1 justify-end" stream={micStream} />
              <bdi className="text-muted-foreground tabular-nums">{clock(talked, locale)}</bdi>
            </div>
          ) : null}
          <p role="status" dir="auto" className="text-sm">
            {heard || (talking ? "" : copy.listening)}
          </p>
        </div>
      ) : null}

      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onPhoto(file);
          event.target.value = "";
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {preview ? (
          // biome-ignore lint/performance/noImgElement: a local object URL of the engineer's own photo
          <img src={preview} alt={copy.photoAlt} className="size-14 rounded-md border object-cover" />
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy || talking || disabled}
          onClick={() => fileInput.current?.click()}
        >
          <ImagePlusIcon aria-hidden />
          {photo ? copy.changePhoto : copy.addPhoto}
        </Button>
        {drafted ? (
          <Button type="button" variant="ghost" size="sm" disabled={busy || talking} onClick={startAgain}>
            <RotateCcwIcon aria-hidden />
            {copy.startAgain}
          </Button>
        ) : null}
      </div>
      {photo ? <p className="text-muted-foreground text-xs">{copy.photoAdded}</p> : null}

      {busy ? <AiWorkingSteps active={busy} locale={locale} steps={copy.steps} title={copy.asking} /> : null}
      {lastReply ? (
        <div className="bg-muted/40 flex gap-2.5 rounded-lg border px-3 py-2 text-sm" aria-live="polite">
          <AiMark className="size-6 rounded-md [&_svg]:size-3" />
          <p dir="auto" className="min-w-0">
            <span className="text-muted-foreground block text-xs">{copy.assistant}</span>
            {lastReply.text}
          </p>
        </div>
      ) : null}
      {notHeard ? (
        <p role="status" className="text-sm">
          {copy.notHeard}
        </p>
      ) : null}

      {showTyping ? (
        <>
          <Label>
            {drafted ? copy.correction : copy.message}
            <VoiceTextarea
              locale={locale}
              dir="auto"
              rows={drafted ? 2 : 4}
              value={message}
              maxLength={4000}
              placeholder={drafted ? copy.correctionPlaceholder : copy.messagePlaceholder}
              disabled={busy || talking || disabled}
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  void ask(message.trim());
                }
              }}
            />
          </Label>
          <Button
            type="button"
            variant="secondary"
            disabled={busy || talking || disabled || !message.trim()}
            onClick={() => void ask(message.trim())}
          >
            {busy ? copy.asking : copy.ask}
          </Button>
        </>
      ) : null}

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {copy.errors[error]}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {remaining !== null ? (
          <AiAllowance>
            {copy.remaining.replace(
              "{count}",
              new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(remaining),
            )}
          </AiAllowance>
        ) : null}
        <p className="text-muted-foreground text-xs">{copy.disclaimer}</p>
      </div>
    </section>
  );
}
