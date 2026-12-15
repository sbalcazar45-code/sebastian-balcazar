import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["dist/", "node_modules/", "public/", ".wrangler/", "test-results/", "playwright-report/"] },
  js.configs.recommended,
  {
    files: ["src/**/*.js"],
    languageOptions: { globals: { ...globals.browser, YT: "readonly" } },
  },
  {
    files: ["api/**", "lib/**", "scripts/**", "tests/**", "e2e/**", "*.config.js", "*.config.mjs"],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Cloudflare Workers: APIs web estándar, caches y process (modo de compatibilidad con Node)
    files: ["worker/**"],
    languageOptions: { globals: { ...globals.serviceworker, process: "readonly" } },
  },
  {
    rules: {
      "no-unused-vars": ["warn", { args: "none", caughtErrors: "none" }],
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
];
