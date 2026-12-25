import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config.js";
import type { Citation } from "../types.js";
import { GROUNDED_SYSTEM_PROMPT } from "../rag/prompts.js";
import type { GenerateInput, GenerateResult, LlmProvider } from "./types.js";

/** Models that support the server-side fallback on refusal. */
const FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);

/**
 * Claude via the Messages API with the built-in Citations API:
 * each source is sent as a separate document block, and the model returns
 * citations with document_index — so a citation is bound to a specific chunk, not to marker text.
 */
export class AnthropicProvider implements LlmProvider {
  readonly name = "anthropic";
  // Key: ANTHROPIC_API_KEY from .env, or the `ant auth login` profile.
  private readonly client = new Anthropic(config.ANTHROPIC_API_KEY ? { apiKey: config.ANTHROPIC_API_KEY } : {});

  async generate(input: GenerateInput): Promise<GenerateResult> {
    const useFallback = FALLBACK_MODELS.has(config.LLM_MODEL);
    const stream = this.client.beta.messages.stream({
      model: config.LLM_MODEL,
      max_tokens: config.LLM_MAX_TOKENS,
      system: GROUNDED_SYSTEM_PROMPT,
      output_config: { effort: config.LLM_EFFORT },
      ...(useFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      messages: [
        ...input.history.map((t) => ({ role: t.role, content: t.content })),
        {
          role: "user" as const,
          content: [
            ...input.sources.map((s) => ({
              type: "document" as const,
              source: { type: "text" as const, media_type: "text/plain" as const, data: s.text },
              title: `[${s.n}] ${s.title}`,
              citations: { enabled: true },
            })),
            { type: "text" as const, text: `Question: ${input.question}` },
          ],
        },
      ],
    });

    let text = "";
    const citations: Citation[] = [];
    let blockCites: Set<number> | null = null;
    const out = (s: string) => {
      text += s;
      input.onText(s);
    };

    for await (const ev of stream) {
      if (ev.type === "content_block_start" && ev.content_block.type === "text") {
        blockCites = new Set();
      } else if (ev.type === "content_block_delta") {
        if (ev.delta.type === "text_delta") out(ev.delta.text);
        else if (ev.delta.type === "citations_delta") {
          const c = ev.delta.citation;
          if ("document_index" in c && typeof c.document_index === "number") {
            const n = c.document_index + 1;
            blockCites?.add(n);
            citations.push({ n, quote: c.cited_text });
          }
        }
      } else if (ev.type === "content_block_stop" && blockCites) {
        if (blockCites.size) out(` ${[...blockCites].sort((a, b) => a - b).map((n) => `[${n}]`).join("")}`);
        blockCites = null;
      }
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") throw new Error("The LLM refused to answer the request (refusal)");
    return { text, citations, model: final.model };
  }

  async complete(system: string, user: string): Promise<string> {
    const res = await this.client.messages.create({
      model: config.LLM_MODEL,
      max_tokens: 4000,
      system,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: user }],
    });
    return res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
  }
}
