import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/coverage/**",
      "apps/web/public/models/**",
      "apps/web/public/mediapipe/**",
      "apps/web/public/ort/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  { files: ["apps/web/src/**"], languageOptions: { globals: globals.browser } },
  { files: ["**/scripts/**", "tools/**", "*.config.{js,ts}", "**/*.config.{js,ts}"], languageOptions: { globals: globals.node } },
);
