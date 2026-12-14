import type * as React from "react";
import { Suspense } from "react";
import { MarketingClosingCta } from "@/components/marketing/closing-cta";
import { MarketingFeatures } from "@/components/marketing/features";
import { MarketingFooter } from "@/components/marketing/footer";
import { MarketingHero } from "@/components/marketing/hero";
import { MarketingHowItWorks } from "@/components/marketing/how-it-works";
import { MarketingTrustStrip } from "@/components/marketing/trust-strip";

function MarketingSectionFallback(): React.JSX.Element {
  return (
    <div
      className="h-40 w-full rounded-xl bg-muted/40 motion-safe:animate-pulse"
      aria-hidden="true"
    />
  );
}

export default function HomePage(): React.JSX.Element {
  return (
    <main className="min-h-[100dvh] bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-5 sm:px-8 lg:px-10">
        <Suspense fallback={<MarketingSectionFallback />}>
          <MarketingHero />
        </Suspense>
        <Suspense fallback={<MarketingSectionFallback />}>
          <MarketingTrustStrip />
        </Suspense>
        <Suspense fallback={<MarketingSectionFallback />}>
          <MarketingFeatures />
        </Suspense>
        <Suspense fallback={<MarketingSectionFallback />}>
          <MarketingHowItWorks />
        </Suspense>
        <Suspense fallback={<MarketingSectionFallback />}>
          <MarketingClosingCta />
        </Suspense>
        <Suspense fallback={<MarketingSectionFallback />}>
          <MarketingFooter />
        </Suspense>
      </div>
    </main>
  );
}
