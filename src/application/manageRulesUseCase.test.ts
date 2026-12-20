import { describe, expect, it } from "vitest";
import { ManageRulesUseCase } from "./manageRulesUseCase.js";
import type { RuleRepositoryPort } from "./ports.js";
import type { ContentRule } from "../domain/types.js";

function makeInMemoryRepo(initial: ContentRule[] = []): RuleRepositoryPort {
  let store = [...initial];
  return {
    async listRules() {
      return [...store];
    },
    async saveRules(rules) {
      store = [...rules];
    },
  };
}

describe("ManageRulesUseCase", () => {
  it("adds multiple rules, updates existing rules by slug ID, and deletes rules", async () => {
    const repo = makeInMemoryRepo();
    const manager = new ManageRulesUseCase(repo);

    const added1 = await manager.upsertRule({
      name: "Sensitive Content",
      instructions: "Contains sensitive topics?",
      trueCriteria: "Yes",
      falseCriteria: "No",
      sensitivity: 70,
      actions: ["warn", "modmail"],
      skipIfSpoilerOrTw: true,
    });
    expect(added1.updated).toBe(false);
    expect(added1.total).toBe(1);

    const added2 = await manager.upsertRule({
      name: "Self Promotion",
      instructions: "Is this self promotion?",
      trueCriteria: "Promotes own product",
      falseCriteria: "Organic discussion",
      sensitivity: 85,
      actions: ["remove"],
    });
    expect(added2.updated).toBe(false);
    expect(added2.total).toBe(2);

    const updated1 = await manager.upsertRule({
      name: "Sensitive Content",
      instructions: "Updated instructions",
      trueCriteria: "Yes",
      falseCriteria: "No",
      sensitivity: 60,
      actions: ["remove", "warn", "modmail"],
    });
    expect(updated1.updated).toBe(true);
    expect(updated1.total).toBe(2);
    expect(updated1.rule.sensitivity).toBe(60);

    const del = await manager.deleteRule("self_promotion");
    expect(del).toEqual({ deleted: true, remaining: 1 });
    expect((await manager.listRules()).map((r) => r.id)).toEqual(["sensitive_content"]);
  });
});
