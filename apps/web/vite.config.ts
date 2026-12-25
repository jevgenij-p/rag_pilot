import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development /api is proxied to the API (pnpm dev:api, port 8080).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://localhost:8080", changeOrigin: false } },
  },
  preview: {
    port: 4173,
    proxy: { "/api": { target: "http://localhost:8080", changeOrigin: false } },
  },
});
