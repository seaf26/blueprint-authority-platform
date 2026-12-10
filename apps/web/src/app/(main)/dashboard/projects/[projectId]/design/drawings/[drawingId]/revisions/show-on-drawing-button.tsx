"use client";

import { Button } from "@/components/ui/button";

import { COMMENT_PIN_EVENT } from "./comment-pins";

/** Selects this comment's pin in the drawing viewer above (or says to open the viewer first). */
export function ShowOnDrawingButton({ commentId, label }: { commentId: string; label: string }) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="h-auto px-1 py-0 text-xs"
      onClick={() => window.dispatchEvent(new CustomEvent(COMMENT_PIN_EVENT, { detail: { commentId } }))}
    >
      {label}
    </Button>
  );
}
