"use client";

import { useEffect } from "react";

import { OUTBOX_SEND_NOW, sendOutboxNow, startOutbox } from "@/lib/offline/client";

const ROUND_MS = 60 * 1000;

/**
 * Spec 347: sends site work kept on this phone whenever signal may be back: on page start, when the browser says it is
 * online again, when new work is saved, and once a minute while the page is open. Renders nothing.
 */
export function OutboxSender() {
  useEffect(() => {
    let stopped = false;
    const send = () => {
      if (!stopped && navigator.onLine) void sendOutboxNow();
    };
    void startOutbox().then(send);
    window.addEventListener("online", send);
    window.addEventListener(OUTBOX_SEND_NOW, send);
    const timer = window.setInterval(send, ROUND_MS);
    return () => {
      stopped = true;
      window.removeEventListener("online", send);
      window.removeEventListener(OUTBOX_SEND_NOW, send);
      window.clearInterval(timer);
    };
  }, []);
  return null;
}
