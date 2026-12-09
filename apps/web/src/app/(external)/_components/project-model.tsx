"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { LandingCopy } from "@/lib/i18n/landing-copy";

import styles from "../landing.module.css";
import { formatCount, interpolate, twoDigits } from "./format";
import { type ProjectModelState, startProjectModel } from "./project-model-engine";

/** Sample figures for the sample project, one row per stage: records, approvals, waiting on you. */
const SAMPLE_STATS = [
  [148, 41, 3],
  [236, 58, 1],
  [291, 77, 2],
  [1284, 312, 7],
  [1391, 340, 1],
] as const;
const STATUS_TONE = ["--success", "--info", "--success", "--info", "--warning"] as const;
const STAGE_COUNT = 5;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const prefersReducedMotion = () => window.matchMedia(REDUCED_MOTION).matches;
const assumeMotionOnServer = () => false;

/**
 * The moving project model. "hero" plays all five stages with a stage bar underneath;
 * "figure" shows one stage on a loop beside its text.
 */
export function ProjectModel({
  variant,
  stage = 3,
  locale,
  copy,
}: {
  variant: "hero" | "figure";
  stage?: number;
  locale: DashboardLocale;
  copy: LandingCopy["model"];
}) {
  const hero = variant === "hero";
  const rtl = locale === "ar";
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressRef = useRef<HTMLSpanElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const [heroScene, setHeroScene] = useState(3);
  // null means "follow the visitor's reduced-motion setting".
  const [userPaused, setUserPaused] = useState<boolean | null>(null);
  const reducedMotion = useSyncExternalStore(subscribeToReducedMotion, prefersReducedMotion, assumeMotionOnServer);

  const scene = hero ? heroScene : stage;
  const paused = userPaused ?? reducedMotion;
  const still = reducedMotion && userPaused === null;
  const stateRef = useRef<ProjectModelState>({ scene, paused, still });
  useEffect(() => {
    stateRef.current = { scene, paused, still };
  }, [scene, paused, still]);

  // On a phone the stage bar scrolls sideways; keep the current stage in view without moving the page.
  useEffect(() => {
    const bar = tabsRef.current;
    const tab = bar?.children[scene];
    if (!bar || !tab || bar.scrollWidth <= bar.clientWidth) return;
    const barBox = bar.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    bar.scrollBy({
      left: tabBox.left + tabBox.width / 2 - (barBox.left + barBox.width / 2),
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [scene, reducedMotion]);

  const labels = copy.flags;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const running: { model?: ReturnType<typeof startProjectModel> } = {};
    const start = () => {
      running.model = startProjectModel(canvas, {
        hero,
        rtl,
        labels,
        read: () => stateRef.current,
        overlays: { top: topRef.current, bottom: bottomRef.current },
        onStageEnd: () => setHeroScene((current) => (current + 1) % STAGE_COUNT),
        onProgress: (value) => {
          if (progressRef.current) progressRef.current.style.transform = `scaleX(${value.toFixed(4)})`;
        },
      });
    };
    // Build the model once the page has painted and the browser is free, so the headline and
    // buttons respond first (most noticeable on phones).
    const idle = typeof window.requestIdleCallback === "function";
    const handle = idle ? window.requestIdleCallback(start, { timeout: 700 }) : window.setTimeout(start, 120);
    return () => {
      if (idle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
      running.model?.destroy();
    };
  }, [hero, rtl, labels]);

  const stageName = copy.stages[scene];
  const figureLabel = hero
    ? copy.figure
    : interpolate(copy.stageFigure, { number: formatCount(scene + 1, locale), stage: stageName });
  const topLabel = hero
    ? interpolate(copy.stageOf, { number: twoDigits(scene + 1, locale), stage: stageName })
    : copy.project;

  return (
    <div className={`${styles.model} ${hero ? styles.modelHero : styles.modelFigure}`}>
      <canvas
        aria-label={hero ? copy.alt : copy.captions[scene]}
        className={styles.modelCanvas}
        ref={canvasRef}
        role="img"
      />
      <div className={styles.modelTop} ref={topRef}>
        <div className={styles.figure}>
          <span className={styles.label}>{figureLabel}</span>
          {hero ? <span className={`${styles.label} ${styles.muted}`}>{copy.figureSub}</span> : null}
        </div>
        <div className={`${styles.figure} ${styles.modelTopEnd}`}>
          <span className={styles.label}>{topLabel}</span>
          <span className={styles.label} style={{ color: `var(${STATUS_TONE[scene]})` }}>
            {copy.status[scene]}
          </span>
        </div>
      </div>

      {hero ? (
        <div className={styles.modelBottom} ref={bottomRef}>
          <div className={styles.modelCaptionRow}>
            {/* Announced only when the visitor has stopped the animation and is stepping through it. */}
            <p aria-live={paused ? "polite" : "off"} className={styles.modelCaption}>
              {copy.captions[scene]}
            </p>
            <span className={`${styles.label} ${styles.muted}`}>{copy.hint}</span>
          </div>
          <div className={styles.modelBar}>
            {copy.stats.map((label, index) => (
              <div className={styles.stat} key={label}>
                <span className={`${styles.label} ${styles.muted}`}>{label}</span>
                <span className={styles.statValue}>{formatCount(SAMPLE_STATS[scene][index], locale)}</span>
              </div>
            ))}
            {/* biome-ignore lint/a11y/useSemanticElements: a set of toggle buttons, not a form fieldset. */}
            <div aria-label={copy.stagesLabel} className={styles.tabs} ref={tabsRef} role="group">
              {copy.stages.map((name, index) => (
                <button
                  aria-pressed={index === scene}
                  className={styles.tab}
                  key={name}
                  onClick={() => setHeroScene(index)}
                  type="button"
                >
                  {index === scene ? (
                    <span aria-hidden="true" className={styles.tabProgress} ref={progressRef} />
                  ) : null}
                  <span className={styles.tabNumber}>{twoDigits(index + 1, locale)}</span>
                  <span className={styles.label}>{name}</span>
                </button>
              ))}
            </div>
            <button
              aria-label={copy.previous}
              className={styles.control}
              onClick={() => setHeroScene((current) => (current + STAGE_COUNT - 1) % STAGE_COUNT)}
              type="button"
            >
              <ChevronLeft aria-hidden="true" className="size-4 rtl:-scale-x-100" strokeWidth={1.75} />
            </button>
            <button
              aria-label={paused ? copy.play : copy.pause}
              className={styles.control}
              onClick={() => setUserPaused(!paused)}
              type="button"
            >
              {paused ? (
                <Play aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              ) : (
                <Pause aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              )}
            </button>
            <button
              aria-label={copy.next}
              className={styles.control}
              onClick={() => setHeroScene((current) => (current + 1) % STAGE_COUNT)}
              type="button"
            >
              <ChevronRight aria-hidden="true" className="size-4 rtl:-scale-x-100" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
