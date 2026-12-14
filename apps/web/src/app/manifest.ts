import type { MetadataRoute } from "next";
import { trustPayBrand } from "@repo/ui";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: trustPayBrand.name,
    short_name: trustPayBrand.shortName,
    description: trustPayBrand.description,
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: trustPayBrand.primaryHex,
    icons: [
      { src: "/favicon.ico", sizes: "any", type: "image/x-icon" },
      { src: "/icon.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
