"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { MessageCircleQuestionIcon, WandSparklesIcon } from "lucide-react";

import { AiMark } from "@/components/ai/ai-parts";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { type AgentPlace, SiteAgentWorkspace } from "../../../_components/header/site-agent-button";
import { ProjectAskBox, useAskAllowance } from "../project-ask-box";
import { aiAssistantCopy } from "./assistant-copy";

/**
 * Owner request 16 Dec 2026: one full-height AI assistant page per project, in place of the boxes on the Overview and
 * Site pages. Two tabs: Ask (spec 353, read-only questions, managers only) and Agent (spec 357, prepares site forms;
 * every form waits for the person's Confirm). A tab shows only to people who may use it; with neither, the page says so.
 */

type Tab = "ask" | "agent";

/** The agent's contracts in this project, or null while loading; an empty list when the agent is not for this person. */
function useAgentPlaces(projectId: string) {
  const [places, setPlaces] = useState<AgentPlace[] | null>(null);
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    let live = true;
    setPlaces(null);
    void fetch("/api/agent", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!live) return;
        const ready = data?.status === "ready" && data.available === true && Array.isArray(data.contracts);
        setPlaces(ready ? data.contracts.filter((place: AgentPlace) => place.projectId === projectId) : []);
        setRemaining(Number.isSafeInteger(data?.remainingThisMonth) ? data.remainingThisMonth : 0);
      })
      .catch(() => live && setPlaces([]));
    return () => {
      live = false;
    };
  }, [projectId]);
  return { places, remaining, setRemaining };
}

/** True once the person may use Ask or the agent on this project; the side menu shows the page link only then. */
export function useAiAssistantAvailable(projectId: string): boolean {
  const ask = useAskAllowance(projectId);
  const agent = useAgentPlaces(projectId);
  return typeof ask === "number" || (agent.places?.length ?? 0) > 0;
}

export function AiAssistant({
  projectId,
  projectLabel,
  locale,
}: {
  projectId: string;
  projectLabel: string;
  locale: DashboardLocale;
}) {
  const copy = aiAssistantCopy[locale];
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const askAllowance = useAskAllowance(projectId);
  const agent = useAgentPlaces(projectId);
  const root = useRef<HTMLDivElement>(null);

  // The page fills the window below whatever sits above it (the top bar, and any notice), so the question box stays
  // on screen and only the thread scrolls.
  useLayoutEffect(() => {
    const fit = () => {
      const element = root.current;
      if (!element) return;
      const top = element.getBoundingClientRect().top + window.scrollY;
      element.style.height = `${Math.max(512, window.innerHeight - top)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  const canAsk = typeof askAllowance === "number";
  const canAgent = (agent.places?.length ?? 0) > 0;
  const loading = askAllowance === undefined || agent.places === null;
  const wanted: Tab = search.get("tab") === "agent" ? "agent" : "ask";
  const tab: Tab = wanted === "agent" ? (canAgent ? "agent" : "ask") : canAsk ? "ask" : "agent";

  function choose(next: string) {
    const query = new URLSearchParams(search.toString());
    if (next === "agent") query.set("tab", "agent");
    else query.delete("tab");
    const text = query.toString();
    router.replace(`${pathname}${text ? `?${text}` : ""}`, { scroll: false });
  }

  return (
    <div
      className="flex h-[calc(100dvh-var(--dashboard-header-height))] min-h-[32rem] flex-col"
      ref={root}
      data-content-padding="false"
      data-testid="ai-assistant"
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
    >
      <header className="border-b">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <AiMark />
            <div className="min-w-0">
              <h1 className="text-lg leading-tight font-semibold">{copy.title}</h1>
              <p className="text-muted-foreground truncate text-xs">
                <bdi dir="auto">{projectLabel}</bdi>
              </p>
            </div>
          </div>
          {canAsk && canAgent ? (
            <Tabs onValueChange={choose} value={tab}>
              <TabsList>
                <TabsTrigger value="ask">
                  <MessageCircleQuestionIcon aria-hidden />
                  {copy.ask}
                </TabsTrigger>
                <TabsTrigger value="agent">
                  <WandSparklesIcon aria-hidden />
                  {copy.agent}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : null}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col">
        {tab === "ask" && canAsk ? (
          <ProjectAskBox locale={locale} projectId={projectId} />
        ) : tab === "agent" && canAgent && agent.places ? (
          <SiteAgentWorkspace
            layout="page"
            locale={locale}
            onRemaining={agent.setRemaining}
            places={agent.places}
            remaining={agent.remaining}
          />
        ) : loading ? (
          <p className="text-muted-foreground m-auto flex items-center gap-2 text-sm" role="status">
            <Spinner />
            {copy.checking}
          </p>
        ) : (
          <div className="m-auto flex max-w-md flex-col gap-2 px-4 text-center" data-testid="ai-assistant-none">
            <p className="font-medium">{copy.none}</p>
            <p className="text-muted-foreground text-sm">{copy.noneHelp}</p>
          </div>
        )}
      </div>
    </div>
  );
}
