import type { ComponentProps } from "react";

/** Blueprint Authority mark: a simple floor-plan outline. Uses currentColor so it follows the theme. */
export function BrandMark({ className, ...props }: ComponentProps<"svg">) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      focusable="false"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.75}
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <rect height="18" rx="2.5" width="18" x="3" y="3" />
      <path d="M10 3v7.5H3" />
      <path d="M10 14.5V21" />
      <path d="M14 10.5h7" />
      <rect fill="currentColor" height="3.5" rx="0.75" stroke="none" width="3.5" x="14.5" y="14.5" />
    </svg>
  );
}
