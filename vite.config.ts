import { copyFileSync, mkdirSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// The engine's .js file loads the .wasm beside it by name, so both are served
// untouched from public/ instead of going through the bundler.
mkdirSync("public/engine", { recursive: true });
for (const ext of ["js", "wasm"]) {
  copyFileSync(`node_modules/stockfish/bin/stockfish-19-lite-single.${ext}`, `public/engine/stockfish.${ext}`);
}

/** Answers /api/ with the Worker during development, using a local copy of the database. */
const api: Plugin = {
  name: "api",
  apply: "serve",
  async configureServer(server) {
    if (process.env.VITEST) return;
    const { getPlatformProxy } = await import("wrangler");
    const { env, dispose } = await getPlatformProxy();
    server.httpServer?.on("close", () => void dispose());
    server.middlewares.use(async (req, res, next) => {
      if (!req.url?.startsWith("/api/")) return next();
      try {
        const chunks: Uint8Array[] = [];
        for await (const chunk of req) chunks.push(chunk as Uint8Array);
        const request = new Request(`http://${req.headers.host}${req.url}`, {
          method: req.method,
          headers: Object.entries(req.headers).map(([k, v]) => [k, String(v)] as [string, string]),
          body: chunks.length ? Buffer.concat(chunks) : undefined,
        });
        const worker = await server.ssrLoadModule("/worker/index.ts");
        const response: Response = await worker.default.fetch(request, env);
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));
      } catch (error) {
        next(error);
      }
    });
  },
};

export default defineConfig({
  plugins: [react(), api],
  build: { chunkSizeWarningLimit: 6000 },
});
