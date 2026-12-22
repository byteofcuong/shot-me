import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

/**
 * Bump when a file under public/models or public/mediapipe changes: those names carry no content hash, so the
 * service worker keeps them cache-first under this versioned cache name (ADR 0006).
 */
const VISION_CACHE = "shotme-vision-v2";

/**
 * js-aruco2 is pre-module JavaScript: each file reads and writes its API on the top-level `this`
 * (`this.CV = CV`, `var AR = this.AR || require(...)`). Bundled as ES modules, `this` is undefined there, so
 * rewrite those lines to plain CommonJS exports/requires, which the bundler understands.
 */
export function arucoCommonJs(): Plugin {
  return {
    name: "shot-me:js-aruco2-commonjs",
    enforce: "pre",
    transform(code, id) {
      if (!/[\\/]js-aruco2[\\/]src[\\/]/.test(id)) return null;
      return {
        code: code
          .replace(/\bthis\.(AR|CV) \|\| /g, "")
          .replace(/^this\.(AR|CV) = /gm, "exports.$1 = "),
        map: null,
      };
    },
  };
}

export default defineConfig({
  plugins: [
    arucoCommonJs(),
    react(),
    VitePWA({
      // Never reload under a player mid-match: the app asks, and only outside a match (ui/UpdateBanner).
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icons/favicon-48.png", "icons/apple-touch-icon.png"],
      manifest: {
        id: "/",
        name: "Shot Me",
        short_name: "Shot Me",
        description: "Lên hình là lên đường. Bắn súng với bạn bè ngoài đời thật bằng camera điện thoại.",
        lang: "vi",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#b4b8c0",
        theme_color: "#b4b8c0",
        categories: ["games"],
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // App shell: hashed JS/CSS, woff2 fonts, the page and icons. The ~15 MB onnxruntime wasm (lab only) is
        // left to the network; it is over the size limit anyway.
        globPatterns: ["**/*.{js,css,html,woff2,svg}", "icons/*.png", "weapons/*.webp", "art/*.webp"],
        globIgnores: ["**/ort*.js", "mediapipe/**", "models/**"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/^\/socket\.io/, /^\/health/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // The players' 3D models (home screen), one per mask: hashed names, fetched when first picked.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith(".glb"),
            handler: "CacheFirst",
            options: {
              cacheName: "shotme-players",
              expiration: { maxEntries: 8, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // AI models and the MediaPipe wasm: big, unhashed, needed every match. Cache-first once fetched.
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && (url.pathname.startsWith("/models/") || url.pathname.startsWith("/mediapipe/")),
            handler: "CacheFirst",
            options: {
              cacheName: VISION_CACHE,
              expiration: { maxEntries: 20, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
              rangeRequests: true,
            },
          },
        ],
      },
    }),
  ],
  worker: { format: "es", plugins: () => [arucoCommonJs()] },
  // The dev server pre-bundles dependencies outside the plugin pipeline above: js-aruco2 needs its rewrite there too.
  optimizeDeps: { rolldownOptions: { plugins: [arucoCommonJs()] } },
  server: { port: 5173 },
});
