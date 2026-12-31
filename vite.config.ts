import { copyFileSync, mkdirSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The engine's .js file loads the .wasm beside it by name, so both are served
// untouched from public/ instead of going through the bundler.
mkdirSync("public/engine", { recursive: true });
for (const ext of ["js", "wasm"]) {
  copyFileSync(`node_modules/stockfish/bin/stockfish-19-lite-single.${ext}`, `public/engine/stockfish.${ext}`);
}

export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { chunkSizeWarningLimit: 6000 },
});
