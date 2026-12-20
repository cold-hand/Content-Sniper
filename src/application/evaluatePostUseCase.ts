import { formatModComment, formatModmailAlert } from "../domain/messageFormatter.js";
import {
  evaluateRuleMatches,
  extractScannableText,
  selectApplicableRules,
} from "../domain/rulePolicy.js";
import type { PostSubmission, RuleMatch } from "../domain/types.js";
import type {
  DecisionModelPort,
  LoggerPort,
  ModerationPort,
  ModmailPort,
  RuleRepositoryPort,
} from "./ports.js";

export type EvaluatePostOutcome =
  | { readonly status: "skipped_empty" }
  | { readonly status: "skipped_no_rules" }
  | { readonly status: "skipped_exempt" }
  | { readonly status: "no_matches" }
  | {
      readonly status: "acted";
      readonly matches: readonly RuleMatch[];
      readonly removed: boolean;
      readonly commentId: string | null;
      readonly modmailId: string | null;
    };

export interface EvaluatePostUseCaseDeps {
  readonly ruleRepository: RuleRepositoryPort;
  readonly decisionModel: DecisionModelPort;
  readonly moderation: ModerationPort;
  readonly modmail: ModmailPort;
  readonly logger: LoggerPort;
}

/**
 * Application use case: evaluates an incoming Reddit post against all configured
 * rules in a single Ollama SystemOne pass and executes remove / warn / modmail
 * actions for every matched rule.
 */
export class EvaluatePostUseCase {
  private readonly ruleRepository: RuleRepositoryPort;
  private readonly decisionModel: DecisionModelPort;
  private readonly moderation: ModerationPort;
  private readonly modmail: ModmailPort;
  private readonly logger: LoggerPort;

  constructor(deps: EvaluatePostUseCaseDeps) {
    this.ruleRepository = deps.ruleRepository;
    this.decisionModel = deps.decisionModel;
    this.moderation = deps.moderation;
    this.modmail = deps.modmail;
    this.logger = deps.logger;
  }

  async execute(post: PostSubmission): Promise<EvaluatePostOutcome> {
    const text = extractScannableText(post.body);
    if (text === null) {
      this.logger.info(`Skipping post ${post.id}: empty text body.`);
      return { status: "skipped_empty" };
    }

    const rules = await this.ruleRepository.listRules();
    if (rules.length === 0) {
      this.logger.info(`Skipping post ${post.id}: no Content Sniper rules configured.`);
      return { status: "skipped_no_rules" };
    }

    const applicableRules = selectApplicableRules(rules, post);
    if (applicableRules.length === 0) {
      this.logger.info(`Skipping post ${post.id}: all rules exempted by spoiler/trigger warning.`);
      return { status: "skipped_exempt" };
    }

    const scores = await this.decisionModel.evaluate(text, applicableRules);
    const matches = evaluateRuleMatches(applicableRules, scores);

    if (matches.length === 0) {
      this.logger.info(`Post ${post.id} did not trigger any rules.`);
      return { status: "no_matches" };
    }

    const removeMatches = matches.filter((m) => m.rule.actions.includes("remove"));
    const warnMatches = matches.filter((m) => m.rule.actions.includes("warn"));
    const modmailMatches = matches.filter((m) => m.rule.actions.includes("modmail"));

    let removed = false;
    let commentId: string | null = null;
    let modmailId: string | null = null;

    if (removeMatches.length > 0) {
      try {
        await this.moderation.removePost(post.id);
        removed = true;
        this.logger.info(`Removed post ${post.id} (matched: ${removeMatches.map((m) => m.rule.id).join(", ")}).`);
      } catch (err) {
        this.logger.error(`Failed to remove post ${post.id}`, err);
      }
    }

    // Leave a distinguished mod comment whenever "warn" OR "remove" triggered.
    const commentMatches = removed
      ? [...new Map([...removeMatches, ...warnMatches].map((m) => [m.rule.id, m])).values()]
      : warnMatches;

    if (commentMatches.length > 0) {
      try {
        const commentText = formatModComment(post, commentMatches, removed);
        commentId = await this.moderation.leaveModComment(post.id, commentText);
        this.logger.info(`Posted mod comment ${commentId} on post ${post.id}.`);
      } catch (err) {
        this.logger.error(`Failed to post mod comment on post ${post.id}`, err);
      }
    }

    if (modmailMatches.length > 0) {
      try {
        const alert = formatModmailAlert(post, modmailMatches, {
          removed,
          warned: commentId !== null,
        });
        modmailId = await this.modmail.sendNotification(post.subredditId, alert);
        this.logger.info(`Sent Modmail ${modmailId} for post ${post.id}.`);
      } catch (err) {
        this.logger.error(`Failed to send Modmail for post ${post.id}`, err);
      }
    }

    return {
      status: "acted",
      matches,
      removed,
      commentId,
      modmailId,
    };
  }
}
