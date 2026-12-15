"use client";

import type { ComponentProps, RefObject } from "react";
import { useEffect, useRef, useState } from "react";

import { cn } from "cn";
import { MicIcon, SquareIcon } from "lucide-react";

import { Textarea } from "@/components/ui/textarea";

type Locale = "en" | "ar";

const copy = {
  en: {
    speak: "Speak instead of typing",
    stop: "Stop listening",
    listening: "Listening… speak now, then tap stop.",
    blocked: "The microphone is blocked. Allow it in the browser settings to speak.",
    failed: "Voice typing stopped. Tap the microphone to try again.",
  },
  ar: {
    speak: "تكلّم بدل الكتابة",
    stop: "إيقاف الاستماع",
    listening: "جارٍ الاستماع… تكلّم الآن ثم اضغط إيقاف.",
    blocked: "الميكروفون محظور. اسمح به من إعدادات المتصفح لتتكلّم.",
    failed: "توقفت الكتابة بالصوت. اضغط الميكروفون للمحاولة مرة أخرى.",
  },
} as const;

type SpeechRecognitionResultLike = { isFinal: boolean; 0: { transcript: string } };
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function speechRecognition(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const candidate = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null;
}

/** Writes text into a React-controlled textarea so its own onChange (and the form's) run as if typed. */
function appendText(textarea: HTMLTextAreaElement, text: string) {
  const current = textarea.value;
  const joiner = current && !/\s$/.test(current) ? " " : "";
  const next = `${current}${joiner}${text.trim()}`;
  const maxLength = textarea.maxLength > 0 ? textarea.maxLength : Number.POSITIVE_INFINITY;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  setter?.call(textarea, next.slice(0, maxLength));
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Speech-to-text into a textarea: the person speaks in Arabic or English and the words are typed into the box, where
 * they can check and fix them. Speech is handled by the browser's own speech service. Shared by VoiceTextarea and the
 * AI prompt boxes (components/ai-elements/prompt-input.tsx).
 */
export function useVoiceTyping(
  textareaRef: RefObject<HTMLTextAreaElement | null>,
  locale: Locale,
  disabled: boolean | undefined,
) {
  const text = copy[locale];
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<"" | "blocked" | "failed">("");

  useEffect(() => {
    setSupported(speechRecognition() !== null);
    return () => recognitionRef.current?.abort();
  }, []);

  useEffect(() => {
    if (disabled) recognitionRef.current?.stop();
  }, [disabled]);

  function toggle() {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const Recognition = speechRecognition();
    if (!Recognition || !textareaRef.current) return;
    const recognition = new Recognition();
    recognition.lang = locale === "ar" ? "ar-EG" : "en-GB";
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result?.isFinal && result[0].transcript.trim() && textareaRef.current) {
          appendText(textareaRef.current, result[0].transcript);
        }
      }
    };
    recognition.onerror = (event) => {
      if (event.error === "no-speech" || event.error === "aborted") return;
      setProblem(event.error === "not-allowed" || event.error === "service-not-allowed" ? "blocked" : "failed");
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    setProblem("");
    try {
      recognition.start();
      setListening(true);
    } catch {
      setProblem("failed");
    }
  }

  return {
    supported,
    listening,
    toggle,
    label: listening ? text.stop : text.speak,
    status: listening ? text.listening : "",
    problem: problem === "blocked" ? text.blocked : problem === "failed" ? text.failed : "",
  };
}

/** The listening line and any microphone problem, under a voice box. */
export function VoiceTypingNotes({ voice }: { voice: ReturnType<typeof useVoiceTyping> }) {
  return (
    <>
      {voice.status ? (
        <p role="status" className="text-muted-foreground text-xs font-normal">
          {voice.status}
        </p>
      ) : null}
      {voice.problem ? (
        <p role="alert" className="text-destructive text-xs font-normal">
          {voice.problem}
        </p>
      ) : null}
    </>
  );
}

/**
 * A textarea with a microphone button: the person speaks in Arabic or English and the words
 * are typed into the box, where they can check and fix them. The button is hidden in browsers
 * without speech recognition. Speech is handled by the browser's own speech service.
 */
export function VoiceTextarea({
  locale,
  className,
  disabled,
  ...props
}: ComponentProps<typeof Textarea> & { locale: Locale }) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const voice = useVoiceTyping(textareaRef, locale, disabled);
  const { supported, listening } = voice;

  return (
    <div data-slot="voice-field" className="grid gap-1.5">
      <div className="relative">
        <Textarea ref={textareaRef} disabled={disabled} className={cn(supported && "pe-11", className)} {...props} />
        {supported ? (
          <button
            type="button"
            onClick={voice.toggle}
            disabled={disabled}
            aria-pressed={listening}
            aria-label={voice.label}
            title={voice.label}
            className={cn(
              "absolute end-2 bottom-2 inline-flex size-8 items-center justify-center rounded-full border bg-background text-foreground transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
              listening && "animate-pulse border-destructive bg-destructive text-white hover:bg-destructive",
            )}
          >
            {listening ? (
              <SquareIcon className="size-3.5 fill-current" aria-hidden />
            ) : (
              <MicIcon className="size-4" aria-hidden />
            )}
          </button>
        ) : null}
      </div>
      <VoiceTypingNotes voice={voice} />
    </div>
  );
}
