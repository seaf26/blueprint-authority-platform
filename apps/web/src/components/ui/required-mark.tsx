import { cn } from "cn";

/** The red star that marks a field the person must fill in. Decorative: screen readers get `aria-required` on the control. */
function RequiredMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-required-mark=""
      className={cn("ms-1 font-semibold text-destructive", className)}
    >
      *
    </span>
  );
}

export { RequiredMark };
