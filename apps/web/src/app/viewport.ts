import type { Viewport } from "next";
import { trustPayBrand } from "@repo/ui";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: trustPayBrand.primaryHex },
    { media: "(prefers-color-scheme: dark)", color: "#0b2027" },
  ],
  colorScheme: "light dark",
};
