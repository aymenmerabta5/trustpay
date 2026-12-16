import Image from "next/image";
import type * as React from "react";

export function BrandWordmark(): React.JSX.Element {
  return (
    <Image
      src="/brand/trustpay-logo-compact.png"
      alt="TrustPay"
      width={800}
      height={120}
      unoptimized
      className="h-5 w-auto shrink-0 dark:rounded-md dark:bg-white dark:p-1"
    />
  );
}
