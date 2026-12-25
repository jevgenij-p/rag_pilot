import { config } from "../config.js";
import { AnthropicProvider } from "./anthropic.js";
import { OpenAICompatibleProvider } from "./openai.js";
import type { LlmProvider } from "./types.js";

let provider: LlmProvider | null = null;

/** Provider selection via LLM_PROVIDER in .env. */
export function getLlm(): LlmProvider {
  if (!provider) provider = config.LLM_PROVIDER === "openai" ? new OpenAICompatibleProvider() : new AnthropicProvider();
  return provider;
}
