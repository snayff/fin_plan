// Types for importing tailwind.config.js from TypeScript (tests read the
// theme to check the token lists that other modules keep in step with it).
import type { Config } from "tailwindcss";

declare const config: Config;
export default config;
