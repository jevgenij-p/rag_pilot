import OpenAI from "openai";
import { config } from "../config.js";
import { CITATION_MARKERS_RULE, GROUNDED_SYSTEM_PROMPT } from "../rag/prompts.js";
import { extractMarkers } from "../rag/citations.js";
import type { GenerateInput, GenerateResult, LlmProvider } from "./types.js";

/**
 * Любой OpenAI-совместимый Chat Completions API (OpenAI, OpenRouter, Mistral, vLLM и т. п.).
 * Ссылки — маркеры [n] в тексте, проверяемые на сервере.
 */
export class OpenAICompatibleProvider implements LlmProvider {
  readonly name = "openai";
  private readonly client = new OpenAI({
    apiKey: config.OPENAI_API_KEY,
    ...(config.OPENAI_BASE_URL ? { baseURL: config.OPENAI_BASE_URL } : {}),
  });

  async generate(input: GenerateInput): Promise<GenerateResult> {
    const context = input.sources.map((s) => `[${s.n}] (${s.title})\n${s.text}`).join("\n\n");
    const stream = await this.client.chat.completions.create({
      model: config.LLM_MODEL,
      stream: true,
      temperature: 0, // некоторые reasoning-модели не принимают temperature — уберите при ошибке 400
      max_completion_tokens: config.LLM_MAX_TOKENS,
      messages: [
        { role: "system", content: GROUNDED_SYSTEM_PROMPT + CITATION_MARKERS_RULE },
        ...input.history.map((t) => ({ role: t.role, content: t.content })),
        { role: "user", content: `<sources>\n${context}\n</sources>\n\nQuestion: ${input.question}` },
      ],
    });
    let text = "";
    let model = config.LLM_MODEL;
    for await (const part of stream) {
      model = part.model || model;
      const d = part.choices[0]?.delta?.content;
      if (d) {
        text += d;
        input.onText(d);
      }
    }
    return { text, citations: extractMarkers(text).map((n) => ({ n })), model };
  }

  async complete(system: string, user: string): Promise<string> {
    const res = await this.client.chat.completions.create({
      model: config.LLM_MODEL,
      temperature: 0,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    });
    return (res.choices[0]?.message?.content ?? "").trim();
  }
}
