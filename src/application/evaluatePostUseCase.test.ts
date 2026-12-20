import { describe, expect, it, vi } from "vitest";
import { EvaluatePostUseCase } from "./evaluatePostUseCase.js";
import type {
  DecisionModelPort,
  LoggerPort,
  ModerationPort,
  ModmailPort,
  RuleRepositoryPort,
} from "./ports.js";
import { buildContentRule, DEFAULT_SENSITIVE_CONTENT_RULE } from "../domain/rulePolicy.js";
import type { PostSubmission } from "../domain/types.js";

function makeLogger(): LoggerPort {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

const samplePost: PostSubmission = {
  id: "t3_abc",
  subredditId: "t5_sub",
  subredditName: "community",
  title: "Rough night",
  body: "I feel hopeless and don't see light at the end of the tunnel.",
  permalink: "/r/community/comments/abc/rough_night/",
  authorName: "user1",
  isSpoiler: false,
};

describe("EvaluatePostUseCase", () => {
  it("skips empty posts, missing rules, and spoiler-exempt posts without calling Ollama", async () => {
    const decisionModel: DecisionModelPort = { evaluate: vi.fn() };
    const moderation: ModerationPort = { removePost: vi.fn(), leaveModComment: vi.fn() };
    const modmail: ModmailPort = { sendNotification: vi.fn() };
    const ruleRepository: RuleRepositoryPort = {
      listRules: vi.fn().mockResolvedValue([DEFAULT_SENSITIVE_CONTENT_RULE]),
      saveRules: vi.fn(),
    };
    const useCase = new EvaluatePostUseCase({
      ruleRepository,
      decisionModel,
      moderation,
      modmail,
      logger: makeLogger(),
    });

    expect(await useCase.execute({ ...samplePost, body: "  " })).toEqual({ status: "skipped_empty" });
    expect(await useCase.execute({ ...samplePost, isSpoiler: true })).toEqual({
      status: "skipped_exempt",
    });

    vi.mocked(ruleRepository.listRules).mockResolvedValueOnce([]);
    expect(await useCase.execute(samplePost)).toEqual({ status: "skipped_no_rules" });
    expect(decisionModel.evaluate).not.toHaveBeenCalled();
  });

  it("evaluates multiple rules in one Ollama call and executes all 3 actions (remove + warn + modmail)", async () => {
    const allThreeRule = buildContentRule({
      name: "Sensitive Content",
      instructions: "Contains sensitive topics?",
      trueCriteria: "Yes",
      falseCriteria: "No",
      sensitivity: 70,
      actions: ["remove", "warn", "modmail"],
      skipIfSpoilerOrTw: true,
    });
    const secondRule = buildContentRule({
      name: "Spam",
      instructions: "Is this spam?",
      trueCriteria: "Spam",
      falseCriteria: "Not spam",
      sensitivity: 80,
      actions: ["modmail"],
      skipIfSpoilerOrTw: false,
    });

    const ruleRepository: RuleRepositoryPort = {
      listRules: vi.fn().mockResolvedValue([allThreeRule, secondRule]),
      saveRules: vi.fn(),
    };
    const decisionModel: DecisionModelPort = {
      evaluate: vi.fn().mockResolvedValue({
        sensitive_content: 0.92,
        spam: 0.1,
      }),
    };
    const moderation: ModerationPort = {
      removePost: vi.fn().mockResolvedValue(undefined),
      leaveModComment: vi.fn().mockResolvedValue("t1_comment1"),
    };
    const modmail: ModmailPort = {
      sendNotification: vi.fn().mockResolvedValue("conv_123"),
    };

    const useCase = new EvaluatePostUseCase({
      ruleRepository,
      decisionModel,
      moderation,
      modmail,
      logger: makeLogger(),
    });

    const outcome = await useCase.execute(samplePost);

    expect(decisionModel.evaluate).toHaveBeenCalledTimes(1);
    expect(outcome.status).toBe("acted");
    if (outcome.status === "acted") {
      expect(outcome.removed).toBe(true);
      expect(outcome.commentId).toBe("t1_comment1");
      expect(outcome.modmailId).toBe("conv_123");
      expect(outcome.matches).toHaveLength(1);
    }
    expect(moderation.removePost).toHaveBeenCalledWith("t3_abc");
    expect(moderation.leaveModComment).toHaveBeenCalledTimes(1);
    expect(modmail.sendNotification).toHaveBeenCalledTimes(1);
  });

  it("executes modmail-only without removing or commenting", async () => {
    const modmailOnly = buildContentRule({
      name: "Soft Review",
      instructions: "Needs review?",
      trueCriteria: "Yes",
      falseCriteria: "No",
      sensitivity: 60,
      actions: ["modmail"],
      skipIfSpoilerOrTw: false,
    });
    const ruleRepository: RuleRepositoryPort = {
      listRules: vi.fn().mockResolvedValue([modmailOnly]),
      saveRules: vi.fn(),
    };
    const decisionModel: DecisionModelPort = {
      evaluate: vi.fn().mockResolvedValue({ soft_review: 0.75 }),
    };
    const moderation: ModerationPort = { removePost: vi.fn(), leaveModComment: vi.fn() };
    const modmail: ModmailPort = { sendNotification: vi.fn().mockResolvedValue("conv_456") };

    const useCase = new EvaluatePostUseCase({
      ruleRepository,
      decisionModel,
      moderation,
      modmail,
      logger: makeLogger(),
    });

    const outcome = await useCase.execute(samplePost);

    expect(outcome.status).toBe("acted");
    expect(moderation.removePost).not.toHaveBeenCalled();
    expect(moderation.leaveModComment).not.toHaveBeenCalled();
    expect(modmail.sendNotification).toHaveBeenCalledTimes(1);
  });
});
