import { deployCommands } from "./deployCommands.js";

/** CLI entry point: `npm run deploy`. */
deployCommands().catch((error: unknown) => {
  console.error("Failed to register commands:", error);
  process.exit(1);
});
