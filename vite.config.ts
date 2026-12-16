import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// Served from https://aidenfisherb.github.io/MoveMent/ on GitHub Pages.
export default defineConfig({
  base: "/MoveMent/",
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      // The Strava approval page must load as itself, not as the app shell.
      workbox: { navigateFallbackDenylist: [/strava\.html/] },
      includeAssets: ["icon-pulse.svg", "apple-touch-icon-pulse.png"],
      manifest: {
        name: "MoveMent",
        short_name: "MoveMent",
        description: "Personal calorie, macro and workout tracker",
        theme_color: "#000000",
        background_color: "#000000",
        display: "standalone",
        start_url: "/MoveMent/",
        scope: "/MoveMent/",
        icons: [
          { src: "icon-pulse-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-pulse-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-pulse-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
        ]
      }
    })
  ]
});
