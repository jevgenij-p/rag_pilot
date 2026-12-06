import { config } from "../config.js";
import { AnthropicProvider } from "./anthropic.js";
import { OpenAICompatibleProvider } from "./openai.js";
import type { LlmProvider } from "./types.js";

let provider: LlmProvider | null = null;

/** Выбор провайдера через LLM_PROVIDER в .env. */
export function getLlm(): LlmProvider {
  if (!provider) provider = config.LLM_PROVIDER === "openai" ? new OpenAICompatibleProvider() : new AnthropicProvider();
  return provider;
}
