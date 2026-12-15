"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { cn } from "cn";
import { CircleCheckIcon, CircleDotIcon, CircleIcon, GaugeIcon, LoaderCircleIcon, SparklesIcon } from "lucide-react";

import { TRACE_CONTENT_RTL } from "@/components/ai-elements/plan";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";

/**
 * Shared look for the app's AI boxes (owner 11 Dec 2026, after the React Bits "AI & Agents" previews): a small AI mark,
 * live working steps, a voice level bar and the monthly allowance. Our own parts on the app's theme tokens, so they
 * follow every colour theme and Arabic right-to-left. Nothing here talks to the server.
 */

/** Seconds since `active` turned true, updated ten times a second; 0 while inactive. */
export function useElapsed(active: boolean): number {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!active) {
      setElapsed(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed((Date.now() - started) / 1000), 100);
    return () => window.clearInterval(timer);
  }, [active]);
  return elapsed;
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** The square AI mark used in every AI box header. */
export function AiMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-primary text-primary-foreground grid size-8 shrink-0 place-items-center rounded-lg shadow-xs",
        className,
      )}
    >
      <SparklesIcon className="size-4" />
    </span>
  );
}

/** "Ready" / "Working" status with a dot, as on the header of an AI box. */
export function AiStatus({ busy, label }: { busy: boolean; label: string }) {
  return (
    <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs" role="status">
      {busy ? (
        <LoaderCircleIcon aria-hidden className="size-3.5 animate-spin" />
      ) : (
        <span aria-hidden className="bg-primary/70 size-2 rounded-full" />
      )}
      {label}
    </span>
  );
}

/** The company's AI allowance left this month, as a small pill. */
export function AiAllowance({ children }: { children: ReactNode }) {
  return (
    <span className="text-muted-foreground bg-muted/60 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs">
      <GaugeIcon aria-hidden className="size-3.5" />
      {children}
    </span>
  );
}

/**
 * The steps the assistant goes through, ticked off while it works. Earlier steps tick on a short timer (the server does
 * them in this order but does not report each one); the last step keeps turning until the answer arrives. The time shown
 * is the real time waited.
 */
export function AiWorkingSteps({
  steps,
  active,
  locale,
  title,
  stepMs = 1200,
}: {
  steps: readonly string[];
  active: boolean;
  locale: "en" | "ar";
  title: string;
  stepMs?: number;
}) {
  const elapsed = useElapsed(active);
  const seconds = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    style: "unit",
    unit: "second",
    unitDisplay: "narrow",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(elapsed);
  const current = Math.min(steps.length - 1, Math.floor((elapsed * 1000) / stepMs));
  // The AI Elements "Task" pattern (owner request 16 Dec 2026): the steps as Trace lines under one running title.
  return (
    <Trace className="bg-muted/30 rounded-lg border px-3 py-2.5" data-slot="ai-working-steps">
      <TraceCollapsible defaultOpen>
        <TraceCollapsibleTrigger>
          <TraceLine status="running">
            <TraceIcon>
              <LoaderCircleIcon className="animate-spin" />
            </TraceIcon>
            <TraceTitle>{title}</TraceTitle>
            <TraceDescription>
              <bdi className="tabular-nums">{seconds}</bdi>
            </TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className={TRACE_CONTENT_RTL}>
          <Trace className="gap-1.5">
            {steps.map((step, index) => {
              const done = index < current;
              const now = index === current;
              return (
                <TraceLine className="text-xs" key={step} status={now ? "running" : done ? undefined : "pending"}>
                  <TraceIcon className={cn(!done && !now && "opacity-60")}>
                    {done ? <CircleCheckIcon /> : now ? <CircleDotIcon /> : <CircleIcon />}
                  </TraceIcon>
                  <TraceTitle className="whitespace-normal">{step}</TraceTitle>
                </TraceLine>
              );
            })}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}

const BAR_COUNT = 28;

/**
 * Moving sound bars while the microphone is on. With the recording's own microphone stream the bars follow the real
 * voice level; without one (speech-to-text only) they move gently so the person sees it is listening.
 */
export function AiVoiceBars({
  active,
  stream,
  className,
}: {
  active: boolean;
  stream?: MediaStream | null;
  className?: string;
}) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    if (!active) return;
    const still = reducedMotion();
    let frame = 0;
    let context: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let levels: Uint8Array<ArrayBuffer> | null = null;
    if (stream && typeof AudioContext !== "undefined") {
      try {
        context = new AudioContext();
        analyser = context.createAnalyser();
        analyser.fftSize = 64;
        context.createMediaStreamSource(stream).connect(analyser);
        levels = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      } catch {
        analyser = null;
      }
    }
    const draw = (time: number) => {
      if (analyser && levels) analyser.getByteFrequencyData(levels);
      bars.current.forEach((bar, index) => {
        if (!bar) return;
        let level: number;
        if (analyser && levels) level = (levels[index % levels.length] ?? 0) / 255;
        else if (still) level = 0.35;
        else
          level = 0.25 + 0.35 * Math.abs(Math.sin(time / 260 + index * 0.55)) * Math.abs(Math.sin(time / 610 + index));
        bar.style.transform = `scaleY(${Math.max(0.12, Math.min(1, level))})`;
      });
      if (!still || analyser) frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(frame);
      void context?.close();
    };
  }, [active, stream]);

  return (
    <div aria-hidden className={cn("flex h-8 items-center justify-center gap-[3px]", className)}>
      {Array.from({ length: BAR_COUNT }, (_, index) => (
        <span
          // A fixed row of bars: the position is the identity.
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length decorative bars
          key={index}
          ref={(element) => {
            bars.current[index] = element;
          }}
          className={cn(
            "h-full w-[3px] origin-center scale-y-[0.12] rounded-full bg-current transition-transform duration-75",
            !active && "opacity-40",
          )}
        />
      ))}
    </div>
  );
}

/** mm:ss, for the listening timer. */
export function clock(seconds: number, locale: "en" | "ar"): string {
  const whole = Math.floor(seconds);
  const format = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { minimumIntegerDigits: 2 });
  return `${format.format(Math.floor(whole / 60))}:${format.format(whole % 60)}`;
}
