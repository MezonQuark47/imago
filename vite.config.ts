import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages serves the site from a folder.
  base: command === "build" || isPreview ? "/imago/" : "/",
  plugins: [react()],
  build: { target: "es2023", chunkSizeWarningLimit: 900 },
  test: { include: ["test/**/*.test.ts"] },
}));
