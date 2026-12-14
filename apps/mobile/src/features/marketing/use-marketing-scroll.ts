import { useCallback, useRef } from "react";
import type { LayoutChangeEvent, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function useMarketingScroll() {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const howItWorksOffset = useRef(0);

  // `onLayout` is relative to the padded content wrapper, so the scroll target
  // adds the top safe-area padding applied by the ScrollView content container.
  const scrollToHowItWorks = useCallback(() => {
    scrollRef.current?.scrollTo({
      y: Math.max(insets.top + howItWorksOffset.current - 12, 0),
      animated: true,
    });
  }, [insets.top]);

  const captureHowItWorksOffset = useCallback((event: LayoutChangeEvent) => {
    howItWorksOffset.current = event.nativeEvent.layout.y;
  }, []);

  return { insets, scrollRef, scrollToHowItWorks, captureHowItWorksOffset };
}
