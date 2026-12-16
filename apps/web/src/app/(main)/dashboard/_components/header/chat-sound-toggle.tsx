"use client";

import { useEffect, useState } from "react";

import { Volume2Icon, VolumeOffIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  chatSoundEnabled,
  onChatSoundChange,
  playChatChime,
  setChatSoundEnabled,
} from "@/lib/notifications/chat-chime";

export const CHAT_SOUND_COPY = {
  en: {
    on: "Chat sound is on. Turn it off",
    off: "Chat sound is off. Turn it on",
    onShort: "Sound on",
    offShort: "Sound off",
  },
  ar: {
    on: "صوت المحادثة يعمل. إيقافه",
    off: "صوت المحادثة متوقف. تشغيله",
    onShort: "الصوت يعمل",
    offShort: "الصوت متوقف",
  },
} as const;

/**
 * Switches the new team chat message chime on or off on this device (owner request 16 Dec 2026).
 * Turning it on plays the chime once, so the person hears what to expect.
 */
export function ChatSoundToggle({ locale, showLabel = false }: { locale: DashboardLocale; showLabel?: boolean }) {
  const copy = CHAT_SOUND_COPY[locale];
  // Shown as on until the page knows the saved choice (the server cannot see it).
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    setEnabled(chatSoundEnabled());
    return onChatSoundChange(() => setEnabled(chatSoundEnabled()));
  }, []);

  const Icon = enabled ? Volume2Icon : VolumeOffIcon;
  return (
    <Button
      aria-label={enabled ? copy.on : copy.off}
      aria-pressed={enabled}
      data-testid="chat-sound-toggle"
      onClick={() => {
        const next = !enabled;
        setChatSoundEnabled(next);
        if (next) playChatChime(true);
      }}
      size={showLabel ? "xs" : "icon-xs"}
      title={enabled ? copy.on : copy.off}
      type="button"
      variant="ghost"
    >
      <Icon aria-hidden />
      {showLabel ? <span>{enabled ? copy.onShort : copy.offShort}</span> : null}
    </Button>
  );
}
