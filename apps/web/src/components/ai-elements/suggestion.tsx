import type { ComponentProps } from "react";

import { cn } from "cn";

import { Button } from "@/components/ui/button";

/** The AI Elements "Suggestion" pattern: short prompts the person can send in one click. */
export function Suggestions({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-wrap gap-2", className)} data-slot="suggestions" {...props} />;
}

export function Suggestion({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      className={cn("h-auto rounded-full px-3 py-1.5 font-normal whitespace-normal", className)}
      data-slot="suggestion"
      size="sm"
      type="button"
      variant="outline"
      {...props}
    />
  );
}
