/**
 * Core domain types for Content Sniper.
 * Zero external dependencies — framework and transport agnostic.
 */

export type RuleAction = "remove" | "warn" | "modmail";

export interface ContentRule {
  /** Unique slug key sent in the Ollama SystemOne `questions` map. */
  readonly id: string;
  /** Human-readable display name shown in moderator forms and alerts. */
  readonly name: string;
  /** Decision-model instructions (question prompt). */
  readonly instructions: string;
  /** Criteria describing when the rule should evaluate to true. */
  readonly trueCriteria: string;
  /** Criteria describing when the rule should evaluate to false. */
  readonly falseCriteria: string;
  /** Confidence threshold (1-100%). Probability * 100 >= sensitivity triggers the rule. */
  readonly sensitivity: number;
  /** One or more actions to perform when triggered: remove, warn, and/or modmail. */
  readonly actions: readonly RuleAction[];
  /** When true, skip this rule if the post already has a spoiler tag or trigger warning. */
  readonly skipIfSpoilerOrTw: boolean;
  /** Optional custom moderator message used for warn/remove comments. */
  readonly customMessage?: string;
}

export interface PostSubmission {
  readonly id: string;
  readonly subredditId: `t5_${string}`;
  readonly subredditName: string;
  readonly title: string;
  readonly body: string;
  readonly permalink: string;
  readonly authorName?: string;
  readonly isSpoiler: boolean;
}

/** Map of rule.id -> 0.0-1.0 noul probability returned by Ollama SystemOne. */
export type DecisionScores = Readonly<Record<string, number>>;

export interface RuleMatch {
  readonly rule: ContentRule;
  /** 0.0-1.0 probability from the decision model. */
  readonly probability: number;
  /** 0-100 percentage score. */
  readonly scorePercent: number;
}

export interface ModmailAlert {
  readonly subject: string;
  readonly bodyMarkdown: string;
}
