import { describe, expect, it } from "vitest";
import { buildPostUrl, formatModComment, formatModmailAlert } from "./messageFormatter.js";
import { DEFAULT_SENSITIVE_CONTENT_RULE } from "./rulePolicy.js";
import type { PostSubmission, RuleMatch } from "./types.js";

const post: PostSubmission = {
  id: "t3_123",
  subredditId: "t5_sub",
  subredditName: "mysub",
  title: "Late night post",
  body: "Body text",
  permalink: "/r/mysub/comments/123/late_night_post/",
  authorName: "poster1",
  isSpoiler: false,
};

const match: RuleMatch = {
  rule: DEFAULT_SENSITIVE_CONTENT_RULE,
  probability: 0.88,
  scorePercent: 88,
};

describe("messageFormatter", () => {
  it("resolves relative and absolute Reddit URLs", () => {
    expect(buildPostUrl("/r/mysub/comments/123/")).toBe("https://www.reddit.com/r/mysub/comments/123/");
    expect(buildPostUrl("https://www.reddit.com/r/mysub/comments/123/")).toBe(
      "https://www.reddit.com/r/mysub/comments/123/",
    );
  });

  it("formats default removal and warning comments, and prefers customMessage when provided", () => {
    const removed = formatModComment(post, [match], true);
    expect(removed).toContain("removed");
    expect(removed).toContain("Sensitive Content Without Warning");

    const warned = formatModComment(post, [match], false);
    expect(warned).toContain("Moderator Notice");

    const custom = formatModComment(
      post,
      [{ ...match, rule: { ...match.rule, customMessage: "Custom mod explanation." } }],
      true,
    );
    expect(custom).toBe("Custom mod explanation.");
  });

  it("formats Modmail alerts with post URL, matched rules, scores, and actions taken", () => {
    const alert = formatModmailAlert(post, [match], { removed: true, warned: true });
    expect(alert.subject.length).toBeLessThanOrEqual(100);
    expect(alert.subject).toContain("88.0%");
    expect(alert.bodyMarkdown).toContain("https://www.reddit.com/r/mysub/comments/123/late_night_post/");
    expect(alert.bodyMarkdown).toContain("Post removed, Warning comment posted");
    expect(alert.bodyMarkdown).toContain("Sensitive Content Without Warning");
    expect(alert.bodyMarkdown).toContain("88.0%");
    expect(alert.bodyMarkdown).toContain("70.0%");
  });
});
