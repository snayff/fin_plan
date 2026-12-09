import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import pkg from "../../package.json";

const REACT_PACKAGES =
  /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run[\\/]router)[\\/]/;
const CHART_PACKAGES =
  /[\\/]node_modules[\\/](recharts|recharts-scale|react-smooth|victory-vendor|d3-(?!shape[\\/]|path[\\/])[a-z-]+|internmap|decimal\.js-light)[\\/]/;

export default defineConfig({
  plugins: [react()],
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@finplan/shared": path.resolve(__dirname, "../../packages/shared/src"),
    },
  },
  build: {
    // dist/.vite/manifest.json: scripts/route-size.ts reads each route's chunk graph from it.
    manifest: true,
    rollupOptions: {
      output: {
        // A distinct name for the entry chunk: shared chunks are often named
        // "index" too, and size-limit must measure the entry alone.
        entryFileNames: "assets/entry-[hash].js",
        // Rollup names a shared chunk after one of its modules, so the chunk
        // holding zod and the shared schemas changed name whenever a new
        // module joined it. Name it by what it holds so the size budget in
        // package.json always finds it; its contents are left to Rollup.
        chunkFileNames: (chunk) =>
          chunk.moduleIds.some((id) => id.includes("/node_modules/zod/"))
            ? "assets/schemas-[hash].js"
            : "assets/[name]-[hash].js",
        // Two long-lived vendor chunks, matched by package path:
        //  - react: the React runtime and router, needed by every page.
        //  - charts: recharts and the d3 modules it uses, needed only where a
        //    recharts chart is drawn (Forecast, the Overview item panel). No
        //    page's first load may import it; scripts/route-size.ts checks
        //    the login, Overview, tier and waterfall routes. d3-shape and
        //    d3-path are left out: the Overview doughnut uses them alone, and
        //    they are small.
        // Every other dependency is left to Rollup, so it lands with the lazy
        // page that uses it, or in a shared chunk when several pages do. The
        // object form of manualChunks also swept shared helpers (clsx) into
        // the charts chunk, which put it on every page's critical path;
        // onlyExplicitManualChunks stops Rollup moving a manual chunk's
        // dependencies into it (the default from Rollup 5).
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (REACT_PACKAGES.test(id)) return "react";
          if (CHART_PACKAGES.test(id)) return "charts";
          return undefined;
        },
      },
    },
  },
  server: {
    port: 3000,
    host: "0.0.0.0", // Listen on all interfaces for Docker
    watch: {
      // Polling required: inotify events do not propagate from Windows host
      // through Docker Desktop's filesystem layer into the Linux container.
      usePolling: true,
      interval: 300,
    },
    hmr: {
      host: "localhost",
      clientPort: 3000,
    },
    proxy: {
      "/api": {
        target: process.env.BACKEND_URL || "http://localhost:3001",
        changeOrigin: true,
      },
      "/ws": {
        target: (process.env.BACKEND_URL || "ws://localhost:3001").replace(/^http/, "ws"),
        ws: true,
      },
    },
  },
});
