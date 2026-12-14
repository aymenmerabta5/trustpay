"use client";
import { View } from "react-native";
import { Link } from "expo-router";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

export function SignInRequired({
  title,
  action,
}: {
  title: string;
  action: string;
}): React.JSX.Element {
  return (
    <View className="flex-1 items-center justify-center gap-3 bg-background p-6">
      <Text accessibilityRole="header" className="text-center text-2xl font-bold">
        {title}
      </Text>
      <Link href="/auth/sign-in" asChild>
        <Button>
          <Text>{action}</Text>
        </Button>
      </Link>
    </View>
  );
}
