import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// The web app and the API share one origin: in development Vite proxies /api to the local API
// (npm run dev:api), in production Vercel routes it to the function (scripts/vercel-output.mjs).
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { port: 5173, proxy: { "/api": "http://localhost:8799" } },
});
