import type { RuleRepositoryPort } from "../application/ports.js";
import { DEFAULT_SENSITIVE_CONTENT_RULE } from "../domain/rulePolicy.js";
import type { ContentRule } from "../domain/types.js";

export const RULES_REDIS_KEY = "content-sniper:rules:v1";

/**
 * Minimal subset of Devvit's context.redis client needed by this repository.
 */
export interface RedisKvClient {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<string>;
}

/**
 * Infrastructure adapter persisting Content Sniper rules in Devvit Redis.
 * Seeds with the default sensitive-content rule when no rules have ever been saved.
 */
export class RedisRuleRepository implements RuleRepositoryPort {
  private readonly redis: RedisKvClient;
  private readonly key: string;

  constructor(redis: RedisKvClient, key: string = RULES_REDIS_KEY) {
    this.redis = redis;
    this.key = key;
  }

  async listRules(): Promise<ContentRule[]> {
    const raw = await this.redis.get(this.key);
    if (raw === undefined) {
      return [DEFAULT_SENSITIVE_CONTENT_RULE];
    }
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ContentRule[]) : [DEFAULT_SENSITIVE_CONTENT_RULE];
    } catch {
      return [DEFAULT_SENSITIVE_CONTENT_RULE];
    }
  }

  async saveRules(rules: readonly ContentRule[]): Promise<void> {
    await this.redis.set(this.key, JSON.stringify(rules));
  }
}
