import type { ContentRule, DecisionScores, PostSubmission, RuleAction, RuleMatch } from "./types.js";

export const DEFAULT_RULE_SENSITIVITY = 70;
export const MIN_SENSITIVITY = 1;
export const MAX_SENSITIVITY = 100;
export const MAX_TEXT_LENGTH = 40_000;

const VALID_ACTIONS = new Set<RuleAction>(["remove", "warn", "modmail"]);

const TRIGGER_WARNING_PATTERNS: readonly RegExp[] = [
  /\btrigger\s+warning\b/i,
  /\bcontent\s+warning\b/i,
  /[\[(]\s*(?:tw|cw)\s*[\])]/i,
  /(?:^|[\s([{-])(?:tw|cw)\s*[:/-]/i,
];

export const DEFAULT_SENSITIVE_CONTENT_RULE: ContentRule = {
  id: "sensitive_content",
  name: "Sensitive Content Without Warning",
  instructions:
    "Does the post contain sensitive topics such as abuse, suicide, self-harm, violence, or graphic content?",
  trueCriteria:
    "The post contains sensitive topics such as abuse, suicide, self-harm, violence, or graphic content.",
  falseCriteria:
    "The post does not contain sensitive topics such as abuse, suicide, self-harm, violence, or graphic content.",
  sensitivity: DEFAULT_RULE_SENSITIVITY,
  actions: ["warn", "modmail"],
  skipIfSpoilerOrTw: true,
};

/**
 * Extracts and trims post text for decision-model evaluation.
 * Returns null if the body is empty/whitespace.
 */
export function extractScannableText(rawBody: string | null | undefined): string | null {
  if (!rawBody) return null;
  const trimmed = rawBody.trim();
  if (trimmed.length === 0) return null;
  return trimmed.length > MAX_TEXT_LENGTH ? trimmed.slice(0, MAX_TEXT_LENGTH) : trimmed;
}

/**
 * Checks whether a post's title or body contains an explicit trigger/content warning.
 */
export function hasTriggerWarning(title: string, body: string): boolean {
  const combined = `${title}\n${body}`;
  return TRIGGER_WARNING_PATTERNS.some((pattern) => pattern.test(combined));
}

/**
 * Returns true if the post is marked as Spoiler or includes a trigger/content warning.
 */
export function hasSpoilerOrTriggerWarning(
  post: Pick<PostSubmission, "title" | "body" | "isSpoiler">,
): boolean {
  return post.isSpoiler || hasTriggerWarning(post.title, post.body);
}

/**
 * Converts a human-readable rule name into a safe Ollama question key (snake_case).
 */
export function slugifyRuleId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug || "custom_rule";
}

/**
 * Validates sensitivity percentage (1-100). Returns an error string if invalid, else undefined.
 */
export function validateSensitivity(value: number | undefined): string | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return `Sensitivity must be a number between ${MIN_SENSITIVITY} and ${MAX_SENSITIVITY}.`;
  }
  if (value < MIN_SENSITIVITY || value > MAX_SENSITIVITY) {
    return `Sensitivity must be between ${MIN_SENSITIVITY}% and ${MAX_SENSITIVITY}%.`;
  }
  return undefined;
}

/**
 * Normalizes and deduplicates rule actions.
 */
export function normalizeRuleActions(value: unknown): RuleAction[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  const actions: RuleAction[] = [];
  for (const item of raw) {
    if (typeof item === "string" && VALID_ACTIONS.has(item as RuleAction)) {
      const action = item as RuleAction;
      if (!actions.includes(action)) actions.push(action);
    }
  }
  return actions;
}

export interface NewRuleInput {
  readonly name: string;
  readonly instructions: string;
  readonly trueCriteria: string;
  readonly falseCriteria: string;
  readonly sensitivity?: number;
  readonly actions: unknown;
  readonly skipIfSpoilerOrTw?: boolean;
  readonly customMessage?: string;
}

/**
 * Validates and constructs a clean ContentRule value object from user/form input.
 * Throws an Error with a user-facing message if required fields are invalid.
 */
export function buildContentRule(input: NewRuleInput): ContentRule {
  const name = input.name.trim();
  if (!name) throw new Error("Rule name is required.");

  const instructions = input.instructions.trim();
  if (!instructions) throw new Error("Rule instructions are required.");

  const trueCriteria = input.trueCriteria.trim();
  if (!trueCriteria) throw new Error("True criteria is required.");

  const falseCriteria = input.falseCriteria.trim();
  if (!falseCriteria) throw new Error("False criteria is required.");

  const sensitivity = input.sensitivity ?? DEFAULT_RULE_SENSITIVITY;
  const sensitivityError = validateSensitivity(sensitivity);
  if (sensitivityError) throw new Error(sensitivityError);

  const actions = normalizeRuleActions(input.actions);
  if (actions.length === 0) {
    throw new Error("Select at least one action: remove, warn, or modmail.");
  }

  const customMessage = input.customMessage?.trim() || undefined;

  return {
    id: slugifyRuleId(name),
    name,
    instructions,
    trueCriteria,
    falseCriteria,
    sensitivity,
    actions,
    skipIfSpoilerOrTw: input.skipIfSpoilerOrTw === true,
    ...(customMessage ? { customMessage } : {}),
  };
}

/**
 * Filters rules that should actually be sent to the decision model for a given post
 * (skipping rules with skipIfSpoilerOrTw=true when the post already has a spoiler or TW).
 */
export function selectApplicableRules(
  rules: readonly ContentRule[],
  post: Pick<PostSubmission, "title" | "body" | "isSpoiler">,
): ContentRule[] {
  const tagged = hasSpoilerOrTriggerWarning(post);
  return rules.filter((rule) => !(rule.skipIfSpoilerOrTw && tagged));
}

/**
 * Evaluates decision-model scores against each applicable rule's sensitivity threshold.
 */
export function evaluateRuleMatches(
  rules: readonly ContentRule[],
  scores: DecisionScores,
): RuleMatch[] {
  const matches: RuleMatch[] = [];
  for (const rule of rules) {
    const probability = scores[rule.id];
    if (typeof probability !== "number" || !Number.isFinite(probability)) continue;
    const scorePercent = probability * 100;
    if (scorePercent >= rule.sensitivity) {
      matches.push({ rule, probability, scorePercent });
    }
  }
  return matches;
}
