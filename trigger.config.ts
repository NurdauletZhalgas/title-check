import { defineConfig } from "@trigger.dev/sdk";

export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF ?? "proj_wryrqjfxublrfcovroah", // not a secret
  dirs: ["./trigger"],
  maxDuration: 60,
});
