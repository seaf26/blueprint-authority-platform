"use client";

import { useEffect, useRef } from "react";

import { ASK_PREFIX } from "@/lib/ai/ask-history";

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
 * Owner request 20 Dec 2026: the agent's last plan is kept on this device (key ba-ask:{account}:site-agent, cleared with
 * the other kept chats on sign-out). It is written at once, not after a render, because the panel closes as soon as a
 * step opens its form. A site form that is really sent marks its step "Sent" (with the record's number) in that kept
 * plan, so the agent shows it the next time it opens.
 */
export type AgentSent = { form: AgentFillForm; contractId: string; label: string };
export const AGENT_SENT_EVENT = "ba-agent-sent";
const KEPT_SUFFIX = ":site-agent";

type KeptAgentPlan = { contractId: string; steps: { form?: unknown }[]; states: string[]; labels: string[] };

export function markAgentFormSent(sent: AgentSent) {
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (!key?.startsWith(ASK_PREFIX) || !key.endsWith(KEPT_SUFFIX)) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const kept = JSON.parse(raw) as { savedAt?: number; turns?: KeptAgentPlan[] };
      const plan = kept.turns?.[0];
      if (!plan || plan.contractId !== sent.contractId || !Array.isArray(plan.steps)) continue;
      const at = plan.steps.findIndex((step, i) => step.form === sent.form && plan.states[i] === "filled");
      if (at < 0) continue;
      plan.states[at] = "sent";
      plan.labels[at] = sent.label;
      window.localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), turns: [plan] }));
    }
  } catch {
    // Blocked storage: the record is still sent, the agent just does not show it.
  }
  window.dispatchEvent(new Event(AGENT_SENT_EVENT));
}
