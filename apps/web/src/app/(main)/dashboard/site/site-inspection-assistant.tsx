"use client";

import { useEffect, useId, useRef, useState } from "react";

import { cn } from "cn";
import { CameraIcon, ImagePlusIcon, MicIcon, RotateCcwIcon } from "lucide-react";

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

import { siteAssistantCopy } from "./site-assistant-copy";
import { MAX_VOICE_NOTE_SECONDS, type PendingVoiceNote, recorderType } from "./site-voice-notes";

export type SiteAssistantDraft = {
  workItem: { workItemId: string; discipline: string } | null;
  drawing: { id: string; businessVersion: number } | null;
  locationGrid: string | null;
  activity: string | null;
  inspectionType: "standard" | "complex" | null;
  inspectionWindow: { startDate: string; endDate: string } | null;
};

export type SiteAssistantNotes = { observations: string[] };

type Turn = { role: "engineer" | "assistant"; text: string };
type ErrorKey = keyof (typeof siteAssistantCopy)["en"]["errors"];
/** Words for one Snap and speak panel; the RFI and NCR forms bring their own (spec 351). */
export type SiteAssistantWords = (typeof siteAssistantCopy)["en"];
type CameraState = "idle" | "starting" | "live" | "blocked";

type SpeechResultLike = { isFinal: boolean; 0: { transcript: string } };
export type SpeechLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<SpeechResultLike> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

const MAX_EDGE = 1568;

export function speechRecognition(): (new () => SpeechLike) | null {
  if (typeof window === "undefined") return null;
  const candidate = window as unknown as {
    SpeechRecognition?: new () => SpeechLike;
    webkitSpeechRecognition?: new () => SpeechLike;
  };
  return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null;
}

function canvasToFile(canvas: HTMLCanvasElement): Promise<File | null> {
  return new Promise((resolve) =>
    canvas.toBlob(
      (blob) => resolve(blob ? new File([blob], "site-photo.jpg", { type: "image/jpeg" }) : null),
      "image/jpeg",
      0.85,
    ),
  );
}

/** Shrinks a phone photo before it is sent, so it uploads fast on site and costs fewer tokens. */
export async function shrinkPhoto(file: File): Promise<File> {
  if (typeof createImageBitmap !== "function") return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= 1_500_000) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return (await canvasToFile(canvas)) ?? file;
}

/** Takes one still from the live camera, already at the size the assistant needs. */
function snapFrame(video: HTMLVideoElement | null): Promise<File | null> {
  if (!video?.videoWidth || !video.videoHeight) return Promise.resolve(null);
  const scale = Math.min(1, MAX_EDGE / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvasToFile(canvas);
}

/**
 * Spec 301, design C "Snap and speak": one held button takes the photo and listens; on release the
 * photo and words go to the assistant, which only fills in the inspection request form through onDraft.
 * The engineer checks the review card and presses Send, which uses the normal request command.
 *
 * Spec 351 reuses the same panel on the RFI and NCR forms: they pass their own endpoint, words and the form as it
 * stands (currentForm), and have no voice notes.
 */
export function SiteInspectionAssistant<D = SiteAssistantDraft>({
  contractId,
  locale,
  csrf,
  photo,
  onPhoto,
  onDraft,
  onAvailability,
  onFallback,
  onRecording,
  endpoint = "site-inspection-assistant",
  words,
  currentForm,
  testId = "site-inspection-assistant",
}: {
  contractId: string;
  locale: DashboardLocale;
  csrf: string;
  photo: File | null;
  onPhoto: (file: File) => void;
  onDraft: (draft: D, notes: SiteAssistantNotes) => void;
  onAvailability: (available: boolean) => void;
  onFallback: () => void;
  /** Owner 8 Dec 2026: the held recording is kept as one of the request's voice notes; a new hold replaces the last one. */
  onRecording?: (note: PendingVoiceNote, replaces: string | null) => void;
  /** Path under /api/contracts/{contractId}/ for availability; drafts go to {endpoint}/drafts. */
  endpoint?: string;
  words?: SiteAssistantWords;
  /** The form as it stands, sent with each request so hand edits are kept (spec 351). */
  currentForm?: () => unknown;
  testId?: string;
}) {
  const copy = words ?? siteAssistantCopy[locale];
  const ids = useId();
  const titleId = `${ids}-title`;
  const photoId = `${ids}-photo`;
  const messageId = `${ids}-message`;
  const [available, setAvailable] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [hasCamera, setHasCamera] = useState(false);
  const [speech, setSpeech] = useState(false);
  const [camera, setCamera] = useState<CameraState>("idle");
  const [holding, setHolding] = useState(false);
  const [heard, setHeard] = useState("");
  const [notHeard, setNotHeard] = useState(false);
  const [preview, setPreview] = useState("");
  // The recording's own microphone, so the sound bars follow the real voice level.
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const listened = useElapsed(holding);
  const shrunk = useRef<{ source: File; result: File } | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recognition = useRef<SpeechLike | null>(null);
  const transcript = useRef("");
  const holdingNow = useRef(false);
  const snapped = useRef<Promise<File | null> | null>(null);
  const listeningEnded = useRef<Promise<void> | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const recorded = useRef<Promise<PendingVoiceNote | null> | null>(null);
  const lastRecording = useRef<string | null>(null);
  const cameraOpening = useRef<Promise<void> | null>(null);

  useEffect(() => {
    let alive = true;
    void fetch(`/api/contracts/${encodeURIComponent(contractId)}/${endpoint}`, { cache: "no-store" })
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
  }, [contractId, endpoint, onAvailability]);

  useEffect(() => {
    setSpeech(speechRecognition() !== null);
    if (!navigator.mediaDevices?.getUserMedia || !navigator.mediaDevices.enumerateDevices) return;
    void navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => setHasCamera(devices.some((device) => device.kind === "videoinput")))
      .catch(() => setHasCamera(false));
    return () => {
      for (const track of stream.current?.getTracks() ?? []) track.stop();
      recognition.current?.abort();
      if (recorder.current?.state === "recording") recorder.current.stop();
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

  function stopCamera() {
    for (const track of stream.current?.getTracks() ?? []) track.stop();
    stream.current = null;
    setCamera((current) => (current === "blocked" ? current : "idle"));
  }

  function openCamera(): Promise<void> {
    if (stream.current) return Promise.resolve();
    if (cameraOpening.current !== null) return cameraOpening.current;
    cameraOpening.current = startCamera().finally(() => {
      cameraOpening.current = null;
    });
    return cameraOpening.current;
  }

  async function startCamera() {
    setCamera("starting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      if (video.current) {
        video.current.srcObject = stream.current;
        await video.current.play().catch(() => undefined);
        // Wait for the first frame, so a hold that opened the camera still takes its photo on release.
        const element = video.current;
        if (!element.videoWidth)
          await new Promise<void>((resolve) => {
            const done = () => resolve();
            element.addEventListener("loadeddata", done, { once: true });
            window.setTimeout(done, 3000);
          });
      }
      setCamera("live");
    } catch {
      stream.current = null;
      setCamera("blocked");
    }
  }

  function startListening() {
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
      transcript.current = finals.trim();
      setHeard(`${finals}${interim}`.trim());
    };
    listener.onerror = () => undefined;
    listeningEnded.current = new Promise((resolve) => {
      listener.onend = () => resolve();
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
    listener.stop();
    // Final words arrive just after stop; give the browser a moment, but never hang the button.
    await Promise.race([listeningEnded.current, new Promise((resolve) => setTimeout(resolve, 2500))]);
    recognition.current = null;
  }

  /** Records the voice while the button is held, as a voice note for the request (max 2 minutes). */
  function startRecording() {
    const type = recorderType();
    // Owner report 20 Dec 2026: on Android the recording takes the microphone and speech-to-text then hears
    // nothing, so there the words win and no voice note is kept from the hold.
    const micIsShared = speech && /Android/i.test(navigator.userAgent);
    if (!onRecording || type === null || !navigator.mediaDevices?.getUserMedia || micIsShared) {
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
      // The hold may already be over by the time the microphone opened.
      if (!holdingNow.current) media.stop();
      window.setTimeout(() => {
        if (media.state === "recording") media.stop();
      }, MAX_VOICE_NOTE_SECONDS * 1000);
      return done;
    })();
  }

  async function stopRecording() {
    if (recorder.current?.state === "recording") recorder.current.stop();
    const note = await (recorded.current ?? Promise.resolve(null));
    recorded.current = null;
    if (!note || !onRecording) return;
    onRecording(note, lastRecording.current);
    lastRecording.current = note.id;
  }

  function startHold() {
    if (busy || holdingNow.current) return;
    holdingNow.current = true;
    setHolding(true);
    setError(null);
    setNotHeard(false);
    setHeard("");
    transcript.current = "";
    if (camera === "live") snapped.current = snapFrame(video.current);
    else {
      snapped.current = null;
      void openCamera();
    }
    if (speech) startListening();
    startRecording();
  }

  async function endHold() {
    if (!holdingNow.current) return;
    holdingNow.current = false;
    setHolding(false);
    const [taken] = await Promise.all([
      snapped.current ??
        (cameraOpening.current ?? Promise.resolve()).then(() =>
          stream.current ? snapFrame(video.current) : Promise.resolve(null),
        ),
      stopListening(),
      stopRecording(),
    ]);
    snapped.current = null;
    if (taken) {
      onPhoto(taken);
      shrunk.current = { source: taken, result: taken };
      stopCamera();
    }
    const said = transcript.current.trim();
    if (!said) {
      setNotHeard(speech);
      return;
    }
    await ask(said, taken ?? photo);
  }

  async function ask(text: string, photoToSend: File | null) {
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("message", text);
      body.append("history", JSON.stringify(turns.slice(-12)));
      body.append("locale", locale);
      if (currentForm) body.append("current", JSON.stringify(currentForm() ?? {}));
      if (photoToSend) {
        if (shrunk.current?.source !== photoToSend) {
          try {
            shrunk.current = { source: photoToSend, result: await shrinkPhoto(photoToSend) };
          } catch {
            setError("photo");
            return;
          }
        }
        body.append("photo", shrunk.current.result, shrunk.current.result.name);
      }
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/${endpoint}/drafts`, {
        method: "POST",
        headers: { "X-CSRF-Token": csrf },
        body,
      });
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
      setTurns((previous) => [...previous, { role: "engineer", text }, { role: "assistant", text: result.reply }]);
      setRemaining(result.remainingThisMonth);
      setMessage("");
      setNotHeard(false);
      onDraft(result.draft as D, {
        observations: Array.isArray(result.observations) ? result.observations : [],
      });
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
    if (hasCamera) void openCamera();
  }

  const drafted = turns.length > 0;
  let holdLabel: string = speech ? copy.hold : copy.holdNoSpeech;
  if (holding) holdLabel = copy.listening;
  if (busy) holdLabel = copy.asking;
  const lastReply = [...turns].reverse().find((turn) => turn.role === "assistant");

  return (
    <section
      aria-labelledby={titleId}
      className="bg-card flex flex-col gap-3 rounded-xl border p-3 shadow-xs"
      data-testid={testId}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <AiMark />
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3 id={titleId} className="font-medium">
              {copy.title}
            </h3>
            {!drafted ? <p className="text-muted-foreground text-sm">{copy.description}</p> : null}
          </div>
        </div>
        <AiStatus busy={busy || holding} label={busy || holding ? copy.working : copy.ready} />
      </div>

      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-md border bg-black/90 text-white">
        <video
          ref={video}
          muted
          playsInline
          aria-hidden
          className={cn("absolute inset-0 size-full object-cover", camera !== "live" && "hidden")}
        />
        {camera !== "live" && preview ? (
          // biome-ignore lint/performance/noImgElement: a local object URL of the engineer's own photo
          <img src={preview} alt={copy.photoAlt} className="absolute inset-0 size-full object-cover" />
        ) : null}
        {camera !== "live" && !preview && hasCamera && camera !== "blocked" ? (
          <button
            type="button"
            onClick={() => void openCamera()}
            className="focus-visible:ring-ring/50 absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm focus-visible:ring-3 focus-visible:outline-none"
          >
            <CameraIcon className="size-8" aria-hidden />
            {camera === "starting" ? copy.cameraStarting : copy.openCamera}
          </button>
        ) : null}
        {camera !== "live" && !preview && (!hasCamera || camera === "blocked") ? (
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="focus-visible:ring-ring/50 absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm focus-visible:ring-3 focus-visible:outline-none"
          >
            <ImagePlusIcon className="size-8" aria-hidden />
            {copy.addPhoto}
          </button>
        ) : null}
        {holding || (heard && !drafted) ? (
          <div className="absolute inset-x-2 bottom-2 flex flex-col gap-1.5 rounded-lg bg-black/70 px-3 py-2 backdrop-blur-sm">
            {holding ? (
              <div className="flex items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span aria-hidden className="bg-destructive size-2 animate-pulse rounded-full" />
                  {copy.listening}
                </span>
                <AiVoiceBars active={holding} className="h-5 flex-1 justify-end text-white/90" stream={micStream} />
                <bdi className="tabular-nums">{clock(listened, locale)}</bdi>
              </div>
            ) : null}
            <p role="status" dir="auto" className="text-sm">
              {heard || (holding ? "" : copy.listening)}
            </p>
          </div>
        ) : null}
      </div>
      {photo && !holding ? <p className="text-muted-foreground text-xs">{copy.photoTaken}</p> : null}

      <input
        ref={fileInput}
        id={photoId}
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

      {hasCamera && camera !== "blocked" && !drafted ? (
        <button
          type="button"
          disabled={busy}
          aria-pressed={holding}
          onPointerDown={(event) => {
            try {
              event.currentTarget.setPointerCapture(event.pointerId);
            } catch {
              // Release outside the button still ends the hold through pointercancel.
            }
            startHold();
          }}
          onPointerUp={() => void endHold()}
          onPointerCancel={() => void endHold()}
          onKeyDown={(event) => {
            if ((event.key === " " || event.key === "Enter") && !event.repeat) {
              event.preventDefault();
              startHold();
            }
          }}
          onKeyUp={(event) => {
            if (event.key === " " || event.key === "Enter") {
              event.preventDefault();
              void endHold();
            }
          }}
          onContextMenu={(event) => event.preventDefault()}
          className={cn(
            "bg-background hover:bg-muted focus-visible:ring-ring/50 flex min-h-14 touch-none border items-center justify-center gap-3 rounded-full px-6 text-base font-semibold shadow-sm transition-transform select-none [-webkit-touch-callout:none] focus-visible:ring-3 focus-visible:outline-none disabled:opacity-60",
            holding && "bg-destructive scale-[0.98] text-white",
          )}
        >
          {speech ? <MicIcon className={cn("size-6", holding && "animate-pulse")} aria-hidden /> : null}
          {!speech ? <CameraIcon className="size-6" aria-hidden /> : null}
          {holdLabel}
        </button>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {photo ? (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => fileInput.current?.click()}>
            <ImagePlusIcon aria-hidden />
            {copy.changePhoto}
          </Button>
        ) : null}
        {drafted ? (
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={startAgain}>
            <RotateCcwIcon aria-hidden />
            {copy.startAgain}
          </Button>
        ) : null}
      </div>

      {busy ? (
        <AiWorkingSteps
          active={busy}
          locale={locale}
          steps={photo ? copy.steps : copy.steps.slice(1)}
          title={copy.asking}
        />
      ) : null}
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
      {camera === "blocked" ? (
        <p role="alert" className="text-sm">
          {copy.cameraBlocked}
        </p>
      ) : null}

      {/* Owner 20 Dec 2026: speaking is a choice, not the main way; the box to type in is always there. */}
      <Label>
        {drafted ? copy.correction : copy.message}
        <VoiceTextarea
          locale={locale}
          id={messageId}
          dir="auto"
          rows={2}
          value={message}
          maxLength={2000}
          placeholder={drafted ? copy.correctionPlaceholder : copy.messagePlaceholder}
          disabled={busy}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void ask(message.trim(), photo);
            }
          }}
        />
      </Label>
      {!drafted ? <p className="text-muted-foreground text-xs">{copy.voiceTip}</p> : null}
      <Button
        type="button"
        variant="secondary"
        disabled={busy || !message.trim()}
        onClick={() => void ask(message.trim(), photo)}
      >
        {busy ? copy.asking : copy.ask}
      </Button>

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
