/**
 * `--watch` mode for the isolated test runner (scripts/isolated-test-runner.ts).
 * Re-runs the test files affected by each save, in fresh `bun test` processes,
 * so per-file isolation still holds.
 */

import chokidar from "chokidar";
import { filterTestFiles, mapSourceToTestFiles } from "./isolated-test-runner";

interface WatchOptions {
  testFiles: string[];
  filterPattern: string | undefined;
  watchGlobs: string[];
  runFiles: (files: string[]) => Promise<number>;
}

const DEBOUNCE_MS = 150;

export async function startWatchMode({
  testFiles,
  filterPattern,
  watchGlobs,
  runFiles,
}: WatchOptions): Promise<void> {
  console.log(
    `\n👀  watching ${watchGlobs.join(", ")}${filterPattern ? ` (filter: ${filterPattern})` : ""} — press Ctrl+C to exit\n`
  );

  // Initial run.
  await runFiles(filterTestFiles(testFiles, filterPattern));

  const pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;

  const schedule = (changedPath: string) => {
    pending.add(changedPath);
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      if (running) return;
      running = true;
      const batch = Array.from(pending);
      pending.clear();

      const affected = new Set<string>();
      for (const p of batch) {
        for (const t of mapSourceToTestFiles(p, testFiles, filterPattern)) {
          affected.add(t);
        }
      }

      if (affected.size === 0) {
        console.log(`\n(no matching tests for: ${batch.join(", ")})\n`);
      } else {
        console.log(`\n— rerun (${Array.from(affected).join(", ")}) —\n`);
        await runFiles(Array.from(affected).sort());
      }
      running = false;
      console.log(`\n👀  watching… (Ctrl+C to exit)\n`);
    }, DEBOUNCE_MS);
  };

  const watcher = chokidar.watch(watchGlobs, {
    ignored: ["**/node_modules/**", "**/*.d.ts"],
    ignoreInitial: true,
  });

  watcher.on("change", schedule);
  watcher.on("add", schedule);

  // Keep process alive until interrupted.
  await new Promise<void>((resolve) => {
    process.on("SIGINT", () => {
      watcher.close().then(() => {
        console.log("\nwatch mode stopped.");
        resolve();
      });
    });
  });
}
