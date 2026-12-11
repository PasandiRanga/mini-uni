// Flat config for ESLint 10 — Next 16 removed `next lint`, and ESLint 10 no
// longer reads .eslintrc. Ports the old next/core-web-vitals setup.
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

// Reuse the plugin instances next already registered so our rule overrides
// resolve without redefining the plugins (a different instance would error).
const pickPlugin = (name) =>
  nextCoreWebVitals.find((c) => c?.plugins?.[name])?.plugins?.[name];

const config = [
  // Build output and stale Vite-era files are never linted.
  {
    ignores: [
      ".next/**",
      "dist/**",
      "node_modules/**",
      "src/App.tsx",
      "src/main.tsx",
      "vite.config.ts",
    ],
  },
  ...nextCoreWebVitals,
  {
    plugins: {
      react: pickPlugin("react"),
      "react-hooks": pickPlugin("react-hooks"),
    },
    rules: {
      "react/no-unescaped-entities": "off",
      // React Compiler-era rules new in eslint-config-next 16. They flag
      // long-standing patterns (e.g. seeding state from localStorage in an
      // effect), not regressions from the Next 16 upgrade. Keep them as
      // warnings so they stay visible without failing the build; revisit
      // these as a dedicated cleanup.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
];

export default config;
