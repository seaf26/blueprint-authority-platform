"use client";

import { type ComponentProps, type FormEvent, type ReactNode, useRef } from "react";

import { cn } from "cn";
import { ArrowUpIcon, MicIcon, SquareIcon } from "lucide-react";

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group";
import { useVoiceTyping, VoiceTypingNotes } from "@/components/voice-textarea";

/**
 * The AI Elements "Prompt Input" pattern (ui.shadcn.com/docs/ai-elements/base/prompt-input), owner request 16 Dec 2026:
 * an Input Group with the message box, a row of controls under it and a round send button. Our version keeps the
 * microphone (speak instead of typing, Arabic or English) and lets each box put its own controls in the row: a photo
 * button, the AI allowance. Attachments sit above the text.
 */
export function PromptInput({
  value,
  onValueChange,
  onSubmit,
  locale,
  label,
  submitLabel,
  busy = false,
  disabled = false,
  sendOn = "enter",
  attachments,
  tools,
  className,
  ...textarea
}: Omit<ComponentProps<"textarea">, "onSubmit" | "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
  onSubmit: () => void;
  locale: "en" | "ar";
  /** The box's name for screen readers. */
  label: string;
  submitLabel: string;
  busy?: boolean;
  /** "enter": Enter sends and Shift+Enter adds a line. "mod-enter": Ctrl/⌘+Enter sends (long requests). */
  sendOn?: "enter" | "mod-enter";
  /** Shown above the text, such as the attached photo. */
  attachments?: ReactNode;
  /** Shown at the start of the control row, such as a photo button or the allowance. */
  tools?: ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const voice = useVoiceTyping(textareaRef, locale, disabled || busy);
  const canSend = value.trim().length > 0 && !busy && !disabled;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSend) onSubmit();
  }

  return (
    <form
      className={cn("flex w-full flex-col gap-1.5", className)}
      data-slot="prompt-input"
      onSubmit={submit}
      ref={formRef}
    >
      <InputGroup className="bg-background rounded-xl shadow-xs">
        {attachments ? (
          <InputGroupAddon align="block-start" className="flex-wrap">
            {attachments}
          </InputGroupAddon>
        ) : null}
        <InputGroupTextarea
          aria-label={label}
          className="min-h-16 px-3 pt-3"
          dir="auto"
          disabled={disabled || busy}
          onChange={(event) => onValueChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            const send = sendOn === "enter" ? !event.shiftKey : event.ctrlKey || event.metaKey;
            if (!send) return;
            event.preventDefault();
            formRef.current?.requestSubmit();
          }}
          ref={textareaRef}
          value={value}
          {...textarea}
        />
        <InputGroupAddon align="block-end" className="gap-1.5">
          {tools}
          <span className="ms-auto flex items-center gap-1.5">
            {voice.supported ? (
              <InputGroupButton
                aria-label={voice.label}
                aria-pressed={voice.listening}
                className={cn(
                  "rounded-full",
                  voice.listening && "border-destructive bg-destructive animate-pulse text-white hover:bg-destructive",
                )}
                disabled={disabled || busy}
                onClick={voice.toggle}
                size="icon-sm"
                title={voice.label}
                variant="outline"
              >
                {voice.listening ? (
                  <SquareIcon aria-hidden className="size-3.5 fill-current" />
                ) : (
                  <MicIcon aria-hidden />
                )}
              </InputGroupButton>
            ) : null}
            <InputGroupButton
              aria-label={submitLabel}
              className="rounded-full"
              disabled={!canSend}
              size="icon-sm"
              title={submitLabel}
              type="submit"
              variant="default"
            >
              <ArrowUpIcon aria-hidden />
            </InputGroupButton>
          </span>
        </InputGroupAddon>
      </InputGroup>
      <VoiceTypingNotes voice={voice} />
    </form>
  );
}
