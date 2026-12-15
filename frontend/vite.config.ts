import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // The launcher owns selection; Vite must never silently pick a different URL.
  server: {
    host: process.env.SYNCVOICE_DEV_BIND_HOST || process.env.TAURI_DEV_HOST || "127.0.0.1",
    port: Number(process.env.SYNCVOICE_DEV_PORT || 1420),
    strictPort: true,
    proxy: process.env.SYNCVOICE_DEV_BROKER_URL ? {
      "/api": { target: process.env.SYNCVOICE_DEV_BROKER_URL, changeOrigin: true },
      "/ws": { target: process.env.SYNCVOICE_DEV_BROKER_URL, changeOrigin: true, ws: true },
    } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  plugins: [solid(), tailwindcss(), {
    name: "syncvoice-development-identity",
    configureServer(server) {
      server.middlewares.use("/__syncvoice_dev_runtime", (_request, response) => {
        response.setHeader("Content-Type", "application/json"); response.setHeader("Cache-Control", "no-store");
        response.end(JSON.stringify({ service: "syncvoice-dev", instanceId: process.env.SYNCVOICE_DEV_INSTANCE_ID || null }));
      });
    },
  }],
  worker: {
    format: "es",
  },
  test: {
    environment: "jsdom",
    // Avoid launching a jsdom process per suite and starving the hashing latency check.
    maxWorkers: 2,
    globals: true,
    passWithNoTests: true,
  },
});
