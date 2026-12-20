import type { DecisionModelPort } from "../application/ports.js";
import type { ContentRule, DecisionScores } from "../domain/types.js";

export const DEFAULT_OLLAMA_ENDPOINT = "https://ollama.com/v1/systemone";
export const DEFAULT_OLLAMA_MODEL = "clef:27b-cloud";

export type FetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}>;

export interface OllamaSystemOneClientOptions {
  readonly apiKey: string;
  readonly endpointUrl?: string;
  readonly model?: string;
  readonly fetchFn?: FetchLike;
}

interface RawSystemOneResponse {
  answers?: Record<string, { type?: unknown; noul?: unknown }>;
}

/**
 * Infrastructure adapter calling Ollama Cloud's /v1/systemone decision-model API.
 * Evaluates all applicable ContentRules in a single forward pass.
 */
export class OllamaSystemOneClient implements DecisionModelPort {
  private readonly apiKey: string;
  private readonly endpointUrl: string;
  private readonly model: string;
  private readonly fetchFn: FetchLike;

  constructor(options: OllamaSystemOneClientOptions) {
    if (!options.apiKey.trim()) {
      throw new Error("OllamaSystemOneClient requires a non-empty apiKey");
    }
    const endpoint = (options.endpointUrl ?? DEFAULT_OLLAMA_ENDPOINT).trim();
    if (!endpoint) {
      throw new Error("OllamaSystemOneClient requires a non-empty endpointUrl");
    }
    const model = (options.model ?? DEFAULT_OLLAMA_MODEL).trim();
    if (!model) {
      throw new Error("OllamaSystemOneClient requires a non-empty model");
    }
    this.apiKey = options.apiKey.trim();
    this.endpointUrl = endpoint;
    this.model = model;
    this.fetchFn = options.fetchFn ?? (globalThis.fetch as FetchLike);
  }

  async evaluate(text: string, rules: readonly ContentRule[]): Promise<DecisionScores> {
    if (rules.length === 0) {
      return {};
    }

    const questions: Record<
      string,
      {
        type: "noul";
        instructions: string;
        criteria: { true: string; false: string };
      }
    > = {};

    for (const rule of rules) {
      questions[rule.id] = {
        type: "noul",
        instructions: rule.instructions,
        criteria: {
          true: rule.trueCriteria,
          false: rule.falseCriteria,
        },
      };
    }

    const response = await this.fetchFn(this.endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        state: text,
        questions,
      }),
    });

    if (!response.ok) {
      let detail = "";
      try {
        detail = await response.text();
      } catch {
        // ignore body read errors
      }
      throw new Error(
        `Ollama SystemOne request failed with HTTP ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
      );
    }

    const payload = (await response.json()) as RawSystemOneResponse;
    const answers = payload?.answers;
    if (!answers || typeof answers !== "object") {
      throw new Error("Ollama SystemOne response missing answers object");
    }

    const scores: Record<string, number> = {};
    for (const rule of rules) {
      const probability = answers[rule.id]?.noul;
      if (typeof probability === "number" && Number.isFinite(probability)) {
        scores[rule.id] = probability;
      }
    }

    return scores;
  }
}
