import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { queryClient } from "@/lib/queryClient";
import App from "./App";
import { preloadRoute } from "./pageModules";
import { installChunkReload } from "./lib/chunkReload";
import "./index.css";

// A tab open across a deploy asks for chunks that are gone: reload once.
installChunkReload();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      {/* Reduced motion: Framer Motion drops movement and scale, keeps opacity (UI-008). */}
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </QueryClientProvider>
  </React.StrictMode>
);

// Fetch this URL's page chunk alongside the auth refresh App starts, rather
// than once auth resolves and the router mounts. Two frames in, so the first
// paint (the start-up screen) isn't sharing bandwidth with it.
if (!(import.meta.env.DEV && window.location.pathname === "/design-renew")) {
  requestAnimationFrame(() => requestAnimationFrame(() => preloadRoute(window.location.pathname)));
}
