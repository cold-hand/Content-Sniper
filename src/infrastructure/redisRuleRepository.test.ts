import { describe, expect, it } from "vitest";
import { buildContentRule, DEFAULT_SENSITIVE_CONTENT_RULE } from "../domain/rulePolicy.js";
import { RedisRuleRepository, type RedisKvClient } from "./redisRuleRepository.js";

function makeFakeRedis(): RedisKvClient {
  const map = new Map<string, string>();
  return {
    async get(key) {
      return map.get(key);
    },
    async set(key, value) {
      map.set(key, value);
      return "OK";
    },
  };
}

describe("RedisRuleRepository", () => {
  it("seeds with DEFAULT_SENSITIVE_CONTENT_RULE when Redis has no saved key yet", async () => {
    const repo = new RedisRuleRepository(makeFakeRedis());
    expect(await repo.listRules()).toEqual([DEFAULT_SENSITIVE_CONTENT_RULE]);
  });

  it("persists and reloads custom rules and respects an explicitly saved empty list", async () => {
    const repo = new RedisRuleRepository(makeFakeRedis());
    const customRule = buildContentRule({
      name: "No Spoilers",
      instructions: "Contains spoilers?",
      trueCriteria: "Spoils plot",
      falseCriteria: "No spoilers",
      sensitivity: 75,
      actions: ["warn"],
    });

    await repo.saveRules([customRule]);
    expect(await repo.listRules()).toEqual([customRule]);

    await repo.saveRules([]);
    expect(await repo.listRules()).toEqual([]);
  });
});
