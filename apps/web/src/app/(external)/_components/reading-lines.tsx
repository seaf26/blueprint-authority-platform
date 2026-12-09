"use client";

import { useEffect, useState } from "react";

import styles from "../landing.module.css";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
/** The highlight starts when the text's top reaches this share of the screen height. */
const START = 0.8;
/** It has run through every line by the time the text's middle reaches this share. */
const END = 0.45;

const splitWords = (text: string) => text.split(/\s+/).filter(Boolean);

function Words({ text, offset }: { text: string; offset: number }) {
  return splitWords(text).map((word, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the words of a fixed sentence never reorder.
    <span className={styles.readWord} data-word key={`${offset + index}-${word}`}>
      {word}{" "}
    </span>
  ));
}

/**
 * Two-tone text that lights up line by line while the visitor scrolls: the line being read is lit
 * and the lines still to come stay dim. Without scripts, or with reduced motion, the text is simply
 * shown in its two tones.
 */
export function ReadingLines({
  as: Tag,
  className,
  id,
  lead,
  rest,
  restClassName,
}: {
  as: "h2" | "p";
  className: string;
  id?: string;
  lead: string;
  rest: string;
  restClassName: string;
}) {
  const [element, setElement] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!element) return;
    const media = window.matchMedia(REDUCED_MOTION);
    let frame = 0;

    const apply = () => {
      frame = 0;
      // Looked up each time: switching language replaces the words without reloading the page.
      const words = Array.from(element.querySelectorAll<HTMLElement>("[data-word]"));
      if (media.matches) {
        for (const word of words) word.removeAttribute("data-state");
        return;
      }
      // Read every position first, then write, so the browser lays the text out only once.
      const box = element.getBoundingClientRect();
      const screen = window.innerHeight;
      // Far above or below the screen nothing is visible: skip measuring every word. The block
      // is brought up to date as soon as it comes within two screens.
      if (box.bottom < -screen || box.top > screen * 2) return;
      const lineOf: number[] = [];
      let line = -1;
      let lineTop = Number.NEGATIVE_INFINITY;
      for (const word of words) {
        const top = word.getBoundingClientRect().top;
        if (top > lineTop + 4) {
          line += 1;
          lineTop = top;
        }
        lineOf.push(line);
      }
      const lineCount = line + 1;
      const travel = screen * (START - END) + box.height / 2;
      const progress = Math.min(1, Math.max(0, (screen * START - box.top) / travel));
      // -1 before the first line is reached, lineCount once the last one has been read.
      const current = Math.floor(progress * (lineCount + 1)) - 1;
      for (const [index, word] of words.entries()) {
        let state = "read";
        if (lineOf[index] === current) state = "current";
        else if (lineOf[index] > current) state = "ahead";
        if (word.dataset.state !== state) word.dataset.state = state;
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };

    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    media.addEventListener("change", schedule);
    // The Arabic font arrives late and moves the line breaks.
    void document.fonts.ready.then(schedule);
    // A language switch swaps the words in place; restyle them straight away.
    const swapObserver = new MutationObserver(schedule);
    swapObserver.observe(element, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      swapObserver.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      media.removeEventListener("change", schedule);
    };
  }, [element]);

  const leadCount = splitWords(lead).length;
  return (
    <Tag className={className} id={id} ref={setElement}>
      <Words offset={0} text={lead} />
      <span className={restClassName}>
        <Words offset={leadCount} text={rest} />
      </span>
    </Tag>
  );
}
