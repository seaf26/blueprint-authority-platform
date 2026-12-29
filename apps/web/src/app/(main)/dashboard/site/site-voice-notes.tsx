"use client";

import { useEffect, useRef, useState } from "react";

import { MicIcon, SquareIcon, Trash2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Spec 302: voice notes recorded on site and kept with an inspection request or a daily report. */

export type SiteVoiceNoteRecordType = "inspection-request" | "daily-report";
export type PendingVoiceNote = { id: string; blob: Blob; url: string; seconds: number; fileVersionId?: string };

export const MAX_VOICE_NOTES = 3;
export const MAX_VOICE_NOTE_SECONDS = 120;
const MAX_SECONDS = MAX_VOICE_NOTE_SECONDS;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const siteVoiceNoteCopy = {
  en: {
    title: "Voice notes (optional)",
    help: "Record up to 3 short notes, 2 minutes each. They are kept with the record so reviewers can listen.",
    record: "Record a voice note",
    stop: "Stop recording",
    recording: "Recording {time} of 2:00",
    note: "Voice note {number}",
    remove: "Remove voice note {number}",
    limit: "You have added the most voice notes allowed (3).",
    blocked: "The microphone is blocked. Allow it in the browser settings to record.",
    unsupported: "This browser cannot record voice notes.",
    uploadFailed: "The voice notes could not be saved. Nothing was sent. Try again.",
    listTitle: "Voice notes",
    loading: "Loading voice notes…",
    loadFailed: "The voice notes could not be loaded.",
  },
  ar: {
    title: "ملاحظات صوتية (اختياري)",
    help: "سجّل حتى ٣ ملاحظات قصيرة، كل واحدة دقيقتين. تُحفظ مع السجل ليسمعها المراجعون.",
    record: "سجّل ملاحظة صوتية",
    stop: "إيقاف التسجيل",
    recording: "جارٍ التسجيل {time} من ٢:٠٠",
    note: "ملاحظة صوتية {number}",
    remove: "حذف الملاحظة الصوتية {number}",
    limit: "وصلت للحد الأقصى من الملاحظات الصوتية (٣).",
    blocked: "الميكروفون محظور. اسمح به من إعدادات المتصفح للتسجيل.",
    unsupported: "هذا المتصفح لا يدعم تسجيل الملاحظات الصوتية.",
    uploadFailed: "تعذّر حفظ الملاحظات الصوتية. لم يُرسل شيء. حاول مرة أخرى.",
    listTitle: "الملاحظات الصوتية",
    loading: "جارٍ تحميل الملاحظات الصوتية…",
    loadFailed: "تعذّر تحميل الملاحظات الصوتية.",
  },
} as const;

function number(locale: DashboardLocale, value: number) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(value);
}

function clock(locale: DashboardLocale, seconds: number) {
  const format = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { minimumIntegerDigits: 2 });
  return `${number(locale, Math.floor(seconds / 60))}:${format.format(seconds % 60)}`;
}

export function recorderType() {
  if (typeof MediaRecorder === "undefined") return null;
  return (
    ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((type) =>
      MediaRecorder.isTypeSupported(type),
    ) ?? ""
  );
}

/** Records voice notes in the browser. Nothing leaves the phone until the form is sent. */
export function SiteVoiceNoteRecorder({
  locale,
  disabled,
  notes,
  onChange,
  max = MAX_VOICE_NOTES,
  title,
  help,
}: {
  locale: DashboardLocale;
  disabled?: boolean;
  notes: PendingVoiceNote[];
  onChange: (notes: PendingVoiceNote[]) => void;
  /** Fewer notes, and other words, for a record that is not sent to reviewers (spec 376). */
  max?: number;
  title?: string;
  help?: string;
}) {
  const copy = siteVoiceNoteCopy[locale];
  const [supported, setSupported] = useState(true);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [problem, setProblem] = useState<"" | "blocked">("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const notesRef = useRef(notes);
  notesRef.current = notes;

  useEffect(() => {
    setSupported(recorderType() !== null && Boolean(navigator.mediaDevices?.getUserMedia));
    return () => {
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    };
  }, []);

  useEffect(() => {
    if (seconds === null) return;
    if (seconds >= MAX_SECONDS) {
      recorderRef.current?.stop();
      return;
    }
    const timer = window.setTimeout(() => setSeconds((value) => (value === null ? null : value + 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  async function start() {
    setProblem("");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setProblem("blocked");
      return;
    }
    const type = recorderType() ?? "";
    const recorder = type
      ? new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 })
      : new MediaRecorder(stream);
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onstop = () => {
      for (const track of stream.getTracks()) track.stop();
      setSeconds(null);
      recorderRef.current = null;
      const recordedType = [recorder.mimeType, type].find((value) => value.length > 0) ?? "audio/webm";
      const blob = new Blob(chunks, { type: recordedType.split(";")[0] });
      if (!blob.size) return;
      const length = Math.min(MAX_SECONDS, Math.max(1, Math.round((Date.now() - startedAt) / 1000)));
      onChange([
        ...notesRef.current,
        { id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob), seconds: length },
      ]);
    };
    recorderRef.current = recorder;
    recorder.start();
    setSeconds(0);
  }

  function remove(id: string) {
    const note = notes.find((candidate) => candidate.id === id);
    if (note) URL.revokeObjectURL(note.url);
    onChange(notes.filter((candidate) => candidate.id !== id));
  }

  const recording = seconds !== null;
  const full = notes.length >= max;

  return (
    <fieldset className="grid gap-3 rounded-md border p-3">
      <legend className="px-1 text-sm font-medium">{title ?? copy.title}</legend>
      <p className="text-muted-foreground text-sm">{supported ? (help ?? copy.help) : copy.unsupported}</p>
      {notes.length ? (
        <ul className="grid list-none gap-2 p-0">
          {notes.map((note, index) => (
            <li key={note.id} className="flex items-center gap-2">
              {/* biome-ignore lint/a11y/useMediaCaption: a site voice note has no caption track. */}
              <audio
                controls
                preload="metadata"
                src={note.url}
                className="h-9 min-w-0 flex-1"
                aria-label={copy.note.replace("{number}", number(locale, index + 1))}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={disabled || recording}
                aria-label={copy.remove.replace("{number}", number(locale, index + 1))}
                title={copy.remove.replace("{number}", number(locale, index + 1))}
                onClick={() => remove(note.id)}
              >
                <Trash2Icon aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {supported && recording ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="destructive" onClick={() => recorderRef.current?.stop()}>
            <SquareIcon className="fill-current" aria-hidden />
            {copy.stop}
          </Button>
          <span role="status" className="animate-pulse text-sm">
            {copy.recording.replace("{time}", clock(locale, seconds))}
          </span>
        </div>
      ) : null}
      {supported && !recording && full && max === MAX_VOICE_NOTES ? <p className="text-muted-foreground text-sm">{copy.limit}</p> : null}
      {supported && !recording && !full ? (
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          disabled={disabled}
          onClick={() => void start()}
        >
          <MicIcon aria-hidden />
          {copy.record}
        </Button>
      ) : null}
      {problem ? (
        <p role="alert" className="text-destructive text-sm">
          {copy.blocked}
        </p>
      ) : null}
    </fieldset>
  );
}

/** Saves the recorded notes to the record before it is sent. Returns the notes with their saved ids, or null. */
export async function saveSiteVoiceNotes({
  contractId,
  recordType,
  recordId,
  notes,
  csrf,
}: {
  contractId: string;
  recordType: SiteVoiceNoteRecordType;
  recordId: string;
  notes: PendingVoiceNote[];
  csrf: string;
}): Promise<PendingVoiceNote[] | null> {
  const saved: PendingVoiceNote[] = [];
  for (const note of notes) {
    if (note.fileVersionId) {
      saved.push(note);
      continue;
    }
    const extension = ["mp4", "ogg"].includes(note.blob.type.split("/")[1] ?? "")
      ? note.blob.type.split("/")[1]
      : "webm";
    const body = new FormData();
    body.append("file", note.blob, `voice-note-${saved.length + 1}.${extension}`);
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-voice-notes/${recordType}/${encodeURIComponent(recordId)}`,
        { method: "POST", headers: { "X-CSRF-Token": csrf, "Idempotency-Key": note.id }, body },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok || !UUID.test(result?.fileVersionId ?? "")) return null;
      saved.push({ ...note, fileVersionId: result.fileVersionId });
    } catch {
      return null;
    }
  }
  return saved;
}

/** Lets anyone who may read a sent record listen to its voice notes. Shows nothing when there are none. */
export function SiteVoiceNotesPlayer({
  contractId,
  recordType,
  recordId,
  locale,
}: {
  contractId: string;
  recordType: SiteVoiceNoteRecordType;
  recordId: string;
  locale: DashboardLocale;
}) {
  const copy = siteVoiceNoteCopy[locale];
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    const base = `/api/contracts/${encodeURIComponent(contractId)}/site-voice-notes/${recordType}/${encodeURIComponent(recordId)}`;
    void (async () => {
      try {
        const list = await fetch(base, { cache: "no-store" });
        if (list.status === 404) {
          if (!cancelled) setState("ready");
          return;
        }
        const body = await list.json().catch(() => null);
        if (!list.ok || !Array.isArray(body?.notes)) throw new Error("list");
        // Fetched whole so every browser can seek in them (Safari needs ranges for streamed audio).
        for (const note of body.notes as { fileVersionId: string }[]) {
          if (!UUID.test(note.fileVersionId)) continue;
          const audio = await fetch(`${base}/${encodeURIComponent(note.fileVersionId)}`, { cache: "no-store" });
          if (!audio.ok) throw new Error("audio");
          created.push(URL.createObjectURL(await audio.blob()));
        }
        if (!cancelled) {
          setUrls([...created]);
          setState("ready");
        }
      } catch {
        if (!cancelled) setState("failed");
      }
    })();
    return () => {
      cancelled = true;
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [contractId, recordType, recordId]);

  if (state === "ready" && !urls.length) return null;

  return (
    <section className="grid gap-2" aria-label={copy.listTitle}>
      <p className="text-sm font-medium">{copy.listTitle}</p>
      {state === "loading" ? <p className="text-muted-foreground text-sm">{copy.loading}</p> : null}
      {state === "failed" ? <p className="text-muted-foreground text-sm">{copy.loadFailed}</p> : null}
      {urls.map((url, index) => (
        // biome-ignore lint/a11y/useMediaCaption: a site voice note has no caption track.
        <audio
          key={url}
          controls
          preload="metadata"
          src={url}
          className="h-9 w-full"
          aria-label={copy.note.replace("{number}", number(locale, index + 1))}
        />
      ))}
    </section>
  );
}
