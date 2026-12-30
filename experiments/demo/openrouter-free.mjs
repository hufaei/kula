// Preserve the original opt-in command. It never selects a paid model.
process.argv[3] = "openrouter";
await import("./measure.mjs");
