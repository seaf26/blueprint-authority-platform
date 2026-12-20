"use client";

import { useEffect, useRef } from "react";

/**
 * Spec 357: hands an agent draft to the site form that should take it. The agent panel leaves one fill waiting and opens
 * the form; the form takes it when it is on screen (now or after the page opens), fills itself in and shows its own review
 * card. Nothing is sent: the person checks the form and presses its Send button.
 */
export type AgentFillForm = "inspection-request" | "rfi" | "ncr" | "daily-report";
export type AgentFill = {
  form: AgentFillForm;
  contractId: string;
  draft: Record<string, unknown>;
  observations: string[];
  photo: File | null;
};

const EVENT = "ba-agent-fill";
let waiting: AgentFill | null = null;

export function requestAgentFill(fill: AgentFill) {
  waiting = fill;
  window.dispatchEvent(new Event(EVENT));
}

/**
 * Called by a site form: takes a waiting fill meant for it on this contract, once the form is ready (its lists loaded and
 * its assistant on), so every choice in the draft can be matched against the form's own options.
 */
export function useAgentFill(
  form: AgentFillForm,
  contractId: string | null,
  ready: boolean,
  apply: (fill: AgentFill) => void,
) {
  const latest = useRef(apply);
  latest.current = apply;
  useEffect(() => {
    if (!ready) return;
    const take = () => {
      if (!waiting || waiting.form !== form || !contractId || waiting.contractId !== contractId) return;
      const fill = waiting;
      waiting = null;
      latest.current(fill);
    };
    take();
    window.addEventListener(EVENT, take);
    return () => window.removeEventListener(EVENT, take);
  }, [form, contractId, ready]);
}

/**
 * Owner request 20 Dec 2026: a site form tells the agent when the person really sent it, so the agent's plan can say
 * "Sent" (with the record's number) instead of only "Filled in". The panel may be closed then: the notice waits here
 * until the panel opens again.
 */
export type AgentSent = { form: AgentFillForm; contractId: string; label: string };
const SENT_EVENT = "ba-agent-sent";
const sentWaiting: AgentSent[] = [];

export function markAgentFormSent(sent: AgentSent) {
  sentWaiting.push(sent);
  window.dispatchEvent(new Event(SENT_EVENT));
}

/** Called by the agent panel: takes every waiting "sent" notice, now and whenever one arrives while it is open. */
export function useAgentSent(take: (sent: AgentSent) => void) {
  const latest = useRef(take);
  latest.current = take;
  useEffect(() => {
    const drain = () => {
      while (sentWaiting.length > 0) {
        const next = sentWaiting.shift();
        if (next) latest.current(next);
      }
    };
    drain();
    window.addEventListener(SENT_EVENT, drain);
    return () => window.removeEventListener(SENT_EVENT, drain);
  }, []);
}
