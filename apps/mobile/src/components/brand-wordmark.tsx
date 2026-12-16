import type * as React from "react";
import { Image, View } from "react-native";
import logo from "../../assets/trustpay-logo-compact.png";

const LOGO_HEIGHT = 16;
const LOGO_ASPECT_RATIO = 800 / 120;

export function BrandWordmark(): React.JSX.Element {
  return (
    <View className="shrink-0 rounded-md dark:bg-white dark:p-1">
      <Image
        accessibilityLabel="TrustPay"
        source={logo}
        resizeMode="contain"
        style={{ height: LOGO_HEIGHT, width: LOGO_HEIGHT * LOGO_ASPECT_RATIO }}
      />
    </View>
  );
}
