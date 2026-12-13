import { defineAgent } from "eve";
export default defineAgent({
  model: "anthropic/claude-sonnet-5",
  // Pin the AI Gateway catalog's context window so agent compilation never
  // depends on a network fetch to /v1/models/catalog.
  modelContextWindowTokens: 1_000_000,
});
