import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

// The integration manifest is the single source of truth for the version number.
const manifest = JSON.parse(
  readFileSync(resolve(__dirname, "../custom_components/skydark_calendar/manifest.json"), "utf8")
) as { version: string };

export default defineConfig({
  plugins: [react()],
  define: {
    __SKYDARK_VERSION__: JSON.stringify(manifest.version),
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
  base: "/skydark/",
  server: {
    proxy: {
      "/api": "http://127.0.0.1:4000",
    },
  },
  build: {
    outDir: resolve(__dirname, "../custom_components/skydark_calendar/www"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
      },
      output: {
        manualChunks(id: string) {
          if (!id.includes("node_modules")) return undefined;
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "vendor-react";
          if (/node_modules\/(react-router|react-router-dom|@remix-run)/.test(id)) return "vendor-router";
          if (id.includes("framer-motion")) return "vendor-motion";
          if (/node_modules\/(react-dnd|dnd-core|@react-dnd|react-dnd-touch-backend|react-dnd-html5-backend)/.test(id)) return "vendor-dnd";
          if (id.includes("home-assistant-js-websocket")) return "vendor-ha";
          return undefined;
        },
        entryFileNames: "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
});
