/**
 * Recover a tab left open across a deploy. Chunk file names carry a content
 * hash, so after a deploy an old tab asks for chunks that no longer exist;
 * nginx answers 404 and Vite fires `vite:preloadError`. Reloading picks up the
 * new index.html and its new chunk names.
 *
 * Reload at most once a minute: if the chunk is still missing after a reload,
 * something else is wrong, and the error boundary should show instead of the
 * page reloading in a loop.
 */

const STORAGE_KEY = "finplan:chunk-reload-at";
const MIN_INTERVAL_MS = 60_000;

/** Reload unless one was already triggered in the last minute. Returns whether it reloaded. */
export function reloadOnceForStaleChunk(
  storage: Pick<Storage, "getItem" | "setItem"> = window.sessionStorage,
  reload: () => void = () => window.location.reload(),
  now: number = Date.now()
): boolean {
  const last = Number(storage.getItem(STORAGE_KEY) ?? 0);
  if (now - last < MIN_INTERVAL_MS) return false;
  storage.setItem(STORAGE_KEY, String(now));
  reload();
  return true;
}

/** Listen for Vite's chunk-load failures; returns the uninstaller. */
export function installChunkReload(): () => void {
  const onPreloadError = (event: Event) => {
    // Handled: stop Vite rethrowing it while the page reloads.
    if (reloadOnceForStaleChunk()) event.preventDefault();
  };
  window.addEventListener("vite:preloadError", onPreloadError);
  return () => window.removeEventListener("vite:preloadError", onPreloadError);
}
