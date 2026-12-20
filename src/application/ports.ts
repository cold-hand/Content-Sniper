import type {
  ContentRule,
  DecisionScores,
  ModmailAlert,
} from "../domain/types.js";

/**
 * Outbound port for evaluating post text against one or more rules in a single
 * decision-model pass (e.g. Ollama /v1/systemone with clef:27b-cloud).
 */
export interface DecisionModelPort {
  evaluate(text: string, rules: readonly ContentRule[]): Promise<DecisionScores>;
}

/**
 * Outbound port for persisting per-subreddit moderation rules.
 */
export interface RuleRepositoryPort {
  listRules(): Promise<ContentRule[]>;
  saveRules(rules: readonly ContentRule[]): Promise<void>;
}

/**
 * Outbound port for Reddit post moderation (removing post & leaving sticky mod comments).
 */
export interface ModerationPort {
  removePost(postId: string): Promise<void>;
  leaveModComment(postId: string, text: string): Promise<string>;
}

/**
 * Outbound port for sending subreddit Modmail notifications.
 */
export interface ModmailPort {
  sendNotification(subredditId: `t5_${string}`, alert: ModmailAlert): Promise<string>;
}

/**
 * Minimal logging port so use cases stay decoupled from runtime logging.
 */
export interface LoggerPort {
  info(message: string): void;
  warn(message: string): void;
  error(message: string, err?: unknown): void;
}
