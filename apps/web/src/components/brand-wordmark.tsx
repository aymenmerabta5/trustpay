import type * as React from "react";

export function BrandWordmark(): React.JSX.Element {
  return (
    <span
      dir="ltr"
      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[15px] font-semibold tracking-tight"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-brand"
      >
        <path
          d="M12 3l7 3v5c0 4.6-3 8.2-7 10-4-1.8-7-5.4-7-10V6l7-3z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M9 12.2l2 2 4-4.4"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="text-brand">Trust</span>
      <span className="text-secondary-foreground">Pay</span>
    </span>
  );
}
