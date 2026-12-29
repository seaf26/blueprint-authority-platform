"use client";

import { type ReactNode, useEffect, useState } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { PaymentHistoryHashResolver } from "./payment-history-hash-resolver";

type Tab = "todo" | "history" | "variations" | "completion";
type Labels = { label: string; todo: string; history: string; variations: string; completion: string };

/** Notice links point at history cards; open the tab that holds the card before it is focused. */
function tabForHash(hash: string): Tab | null {
  if (/^#ipc-(?:claim|owner-dispute|payment)-/i.test(hash)) return "history";
  if (/^#variation-(?:order|payment)-/i.test(hash)) return "variations";
  return null;
}

export function PaymentWorkspaceTabs({
  labels,
  todo,
  history,
  variations,
  completion,
}: { labels: Labels } & Record<Tab, ReactNode>) {
  const [tab, setTab] = useState<Tab>("todo");
  const [hash, setHash] = useState<string | null>(null);

  useEffect(() => {
    const follow = () => {
      const target = tabForHash(window.location.hash);
      if (target) setTab(target);
      setHash(window.location.hash);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  // Every panel stays mounted so unsaved drafts and their leave-page guards survive a tab switch.
  const panel = "flex flex-col gap-6 data-[state=inactive]:hidden";
  return (
    <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)} className="gap-6">
      {hash === null ? null : <PaymentHistoryHashResolver key={hash} />}
      <TabsList aria-label={labels.label} className="w-full sm:w-fit">
        <TabsTrigger value="todo" className="px-3">{labels.todo}</TabsTrigger>
        <TabsTrigger value="history" className="px-3">{labels.history}</TabsTrigger>
        <TabsTrigger value="variations" className="px-3">{labels.variations}</TabsTrigger>
        <TabsTrigger value="completion" className="px-3">{labels.completion}</TabsTrigger>
      </TabsList>
      <TabsContent value="todo" forceMount className={panel}>{todo}</TabsContent>
      <TabsContent value="history" forceMount className={panel}>{history}</TabsContent>
      <TabsContent value="variations" forceMount className={panel}>{variations}</TabsContent>
      <TabsContent value="completion" forceMount className={panel}>{completion}</TabsContent>
    </Tabs>
  );
}
