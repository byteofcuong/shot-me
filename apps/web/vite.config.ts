import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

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
  plugins: [arucoCommonJs(), react()],
  worker: { format: "es", plugins: () => [arucoCommonJs()] },
  server: { port: 5173 },
});
