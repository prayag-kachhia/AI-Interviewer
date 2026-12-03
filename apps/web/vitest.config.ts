import { coverageConfigDefaults, defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      setupFiles: ["./vitest.setup.ts"],
      ...(process.platform === "win32" ? { maxWorkers: 2 } : {}),
      coverage: {
        provider: "v8",
        reporter: ["text", "json-summary", "lcov"],
        reportsDirectory: "./coverage",
        include: ["src/**/*.{ts,tsx}"],
        exclude: [
          ...coverageConfigDefaults.exclude,
          "src/**/__tests__/**",
          "src/types/index.ts",
          "src/vitest-axe.d.ts",
          "src/lib/pcmCaptureWorklet.ts",
          "src/components/ui/orb.tsx",
        ],
      },
    },
  }),
);
