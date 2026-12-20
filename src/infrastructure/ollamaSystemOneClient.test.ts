import { describe, expect, it, vi } from "vitest";
import { buildContentRule, DEFAULT_SENSITIVE_CONTENT_RULE } from "../domain/rulePolicy.js";
import {
  DEFAULT_OLLAMA_ENDPOINT,
  DEFAULT_OLLAMA_MODEL,
  OllamaSystemOneClient,
  type FetchLike,
} from "./ollamaSystemOneClient.js";

describe("OllamaSystemOneClient", () => {
  it("validates required options", () => {
    expect(() => new OllamaSystemOneClient({ apiKey: "" })).toThrow(/apiKey/);
    expect(() => new OllamaSystemOneClient({ apiKey: "k", endpointUrl: " " })).toThrow(/endpointUrl/);
    expect(() => new OllamaSystemOneClient({ apiKey: "k", model: " " })).toThrow(/model/);
  });

  it("sends multiple rules in a single /v1/systemone request with Bearer auth and parses noul scores", async () => {
    const secondRule = buildContentRule({
      name: "Spam",
      instructions: "Is this spam?",
      trueCriteria: "Spam",
      falseCriteria: "Not spam",
      sensitivity: 80,
      actions: ["remove"],
    });

    const fetchFn: FetchLike = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        model: "clef:27b-cloud",
        answers: {
          sensitive_content: { type: "noul", noul: 0.91 },
          spam: { type: "noul", noul: 0.04 },
        },
      }),
      text: async () => "",
    });

    const client = new OllamaSystemOneClient({ apiKey: "my-ollama-key", fetchFn });
    const scores = await client.evaluate("Post body text", [
      DEFAULT_SENSITIVE_CONTENT_RULE,
      secondRule,
    ]);

    expect(scores).toEqual({
      sensitive_content: 0.91,
      spam: 0.04,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(fetchFn).mock.calls[0];
    expect(url).toBe(DEFAULT_OLLAMA_ENDPOINT);
    expect(init?.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer my-ollama-key",
    });

    const body = JSON.parse(init?.body ?? "{}");
    expect(body.model).toBe(DEFAULT_OLLAMA_MODEL);
    expect(body.state).toBe("Post body text");
    expect(Object.keys(body.questions)).toEqual(["sensitive_content", "spam"]);
    expect(body.questions.sensitive_content.type).toBe("noul");
    expect(body.questions.spam.criteria).toEqual({ true: "Spam", false: "Not spam" });
  });

  it("returns empty scores without calling fetch when rules list is empty", async () => {
    const fetchFn: FetchLike = vi.fn();
    const client = new OllamaSystemOneClient({ apiKey: "k", fetchFn });
    expect(await client.evaluate("hello", [])).toEqual({});
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("throws on non-OK HTTP responses", async () => {
    const fetchFn: FetchLike = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({}),
      text: async () => "unauthorized",
    });
    const client = new OllamaSystemOneClient({ apiKey: "bad", fetchFn });
    await expect(client.evaluate("hello", [DEFAULT_SENSITIVE_CONTENT_RULE])).rejects.toThrow(
      /HTTP 401: unauthorized/,
    );
  });
});
