import type { Citation } from "../types.js";

export interface LlmSource {
  n: number;
  title: string;
  text: string;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface GenerateInput {
  question: string;
  history: ChatTurn[];
  sources: LlmSource[];
  onText: (delta: string) => void;
}

export interface GenerateResult {
  text: string;
  citations: Citation[];
  model: string;
}

/** Адаптер внешней LLM. Реализации: Anthropic Claude, OpenAI-совместимый API. */
export interface LlmProvider {
  readonly name: string;
  generate(input: GenerateInput): Promise<GenerateResult>;
  complete(system: string, user: string): Promise<string>;
}
