import { buildContentRule, type NewRuleInput } from "../domain/rulePolicy.js";
import type { ContentRule } from "../domain/types.js";
import type { RuleRepositoryPort } from "./ports.js";

/**
 * Application use case for listing, adding/updating, and deleting
 * per-subreddit Content Sniper rules.
 */
export class ManageRulesUseCase {
  private readonly ruleRepository: RuleRepositoryPort;

  constructor(ruleRepository: RuleRepositoryPort) {
    this.ruleRepository = ruleRepository;
  }

  async listRules(): Promise<ContentRule[]> {
    return this.ruleRepository.listRules();
  }

  async upsertRule(input: NewRuleInput): Promise<{ rule: ContentRule; updated: boolean; total: number }> {
    const rule = buildContentRule(input);
    const existing = await this.ruleRepository.listRules();
    const index = existing.findIndex((r) => r.id === rule.id);

    const next = [...existing];
    const updated = index >= 0;
    if (updated) {
      next[index] = rule;
    } else {
      next.push(rule);
    }

    await this.ruleRepository.saveRules(next);
    return { rule, updated, total: next.length };
  }

  async deleteRule(ruleId: string): Promise<{ deleted: boolean; remaining: number }> {
    const existing = await this.ruleRepository.listRules();
    const next = existing.filter((r) => r.id !== ruleId);
    const deleted = next.length !== existing.length;
    if (deleted) {
      await this.ruleRepository.saveRules(next);
    }
    return { deleted, remaining: next.length };
  }
}
