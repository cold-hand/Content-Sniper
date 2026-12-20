import { describe, expect, it } from "vitest";
import {
  buildContentRule,
  DEFAULT_RULE_SENSITIVITY,
  DEFAULT_SENSITIVE_CONTENT_RULE,
  evaluateRuleMatches,
  extractScannableText,
  hasSpoilerOrTriggerWarning,
  hasTriggerWarning,
  MAX_TEXT_LENGTH,
  normalizeRuleActions,
  selectApplicableRules,
  slugifyRuleId,
  validateSensitivity,
} from "./rulePolicy.js";

describe("extractScannableText & trigger warning detection", () => {
  it("handles empty/whitespace and truncates oversized text", () => {
    expect(extractScannableText("")).toBeNull();
    expect(extractScannableText("   \n\t")).toBeNull();
    expect(extractScannableText("  hello  ")).toBe("hello");
    expect(extractScannableText("x".repeat(MAX_TEXT_LENGTH + 50))).toHaveLength(MAX_TEXT_LENGTH);
  });

  it("detects trigger/content warnings and spoiler tags", () => {
    expect(hasTriggerWarning("[TW] Hard topic", "body")).toBe(true);
    expect(hasTriggerWarning("Post", "Content Warning: violence")).toBe(true);
    expect(hasTriggerWarning("TW: self-harm", "body")).toBe(true);
    expect(hasTriggerWarning("Normal title", "Normal body")).toBe(false);

    expect(hasSpoilerOrTriggerWarning({ title: "Hi", body: "Text", isSpoiler: true })).toBe(true);
    expect(hasSpoilerOrTriggerWarning({ title: "Hi", body: "Text", isSpoiler: false })).toBe(false);
  });
});

describe("buildContentRule & validators", () => {
  it("slugifies rule names into safe snake_case keys", () => {
    expect(slugifyRuleId("Sensitive Content Without Warning")).toBe("sensitive_content_without_warning");
    expect(slugifyRuleId("  No Self-Promotion!  ")).toBe("no_self_promotion");
    expect(slugifyRuleId("!!!")).toBe("custom_rule");
  });

  it("validates sensitivity between 1 and 100", () => {
    expect(DEFAULT_RULE_SENSITIVITY).toBe(70);
    expect(validateSensitivity(1)).toBeUndefined();
    expect(validateSensitivity(70)).toBeUndefined();
    expect(validateSensitivity(100)).toBeUndefined();
    expect(validateSensitivity(0)).toBeTypeOf("string");
    expect(validateSensitivity(101)).toBeTypeOf("string");
    expect(validateSensitivity(undefined)).toBeTypeOf("string");
  });

  it("normalizes and deduplicates actions", () => {
    expect(normalizeRuleActions(["remove", "warn", "modmail", "warn", "bogus"])).toEqual([
      "remove",
      "warn",
      "modmail",
    ]);
    expect(normalizeRuleActions("modmail")).toEqual(["modmail"]);
    expect(normalizeRuleActions([])).toEqual([]);
  });

  it("builds a valid ContentRule with default 70% sensitivity and rejects invalid inputs", () => {
    const rule = buildContentRule({
      name: "No Harassment",
      instructions: "Does the post harass another user?",
      trueCriteria: "Contains targeted harassment.",
      falseCriteria: "Does not contain harassment.",
      actions: ["remove", "warn", "modmail"],
      skipIfSpoilerOrTw: false,
      customMessage: "Please be civil.",
    });

    expect(rule).toEqual({
      id: "no_harassment",
      name: "No Harassment",
      instructions: "Does the post harass another user?",
      trueCriteria: "Contains targeted harassment.",
      falseCriteria: "Does not contain harassment.",
      sensitivity: 70,
      actions: ["remove", "warn", "modmail"],
      skipIfSpoilerOrTw: false,
      customMessage: "Please be civil.",
    });

    expect(() =>
      buildContentRule({
        name: "",
        instructions: "i",
        trueCriteria: "t",
        falseCriteria: "f",
        actions: ["warn"],
      }),
    ).toThrow(/Rule name/);

    expect(() =>
      buildContentRule({
        name: "Test",
        instructions: "i",
        trueCriteria: "t",
        falseCriteria: "f",
        actions: [],
      }),
    ).toThrow(/at least one action/);
  });
});

describe("selectApplicableRules & evaluateRuleMatches", () => {
  const alwaysRunRule = buildContentRule({
    name: "Spam Check",
    instructions: "Is this spam?",
    trueCriteria: "Spam",
    falseCriteria: "Not spam",
    sensitivity: 80,
    actions: ["remove"],
    skipIfSpoilerOrTw: false,
  });

  it("skips only rules with skipIfSpoilerOrTw=true when a post has spoiler or TW", () => {
    const rules = [DEFAULT_SENSITIVE_CONTENT_RULE, alwaysRunRule];
    const spoilerPost = { title: "Title", body: "Body", isSpoiler: true };
    expect(selectApplicableRules(rules, spoilerPost)).toEqual([alwaysRunRule]);

    const normalPost = { title: "Title", body: "Body", isSpoiler: false };
    expect(selectApplicableRules(rules, normalPost)).toEqual(rules);
  });

  it("matches rules whose scorePercent >= rule.sensitivity", () => {
    const rules = [DEFAULT_SENSITIVE_CONTENT_RULE, alwaysRunRule];
    const matches = evaluateRuleMatches(rules, {
      sensitive_content: 0.72,
      spam_check: 0.79,
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].rule.id).toBe("sensitive_content");
    expect(matches[0].scorePercent).toBeCloseTo(72);
  });
});
