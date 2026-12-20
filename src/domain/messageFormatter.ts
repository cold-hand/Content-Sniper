import type { ModmailAlert, PostSubmission, RuleMatch } from "./types.js";

const REDDIT_ORIGIN = "https://www.reddit.com";
const MAX_MODMAIL_SUBJECT_LENGTH = 100;

export function buildPostUrl(permalink: string): string {
  const trimmed = permalink.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${REDDIT_ORIGIN}${normalizedPath}`;
}

function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

/**
 * Builds the moderator comment left on a post when one or more rules trigger "warn" or "remove".
 */
export function formatModComment(
  post: PostSubmission,
  matches: readonly RuleMatch[],
  wasRemoved: boolean,
): string {
  const customMessages = matches
    .map((m) => m.rule.customMessage?.trim())
    .filter((msg): msg is string => Boolean(msg));

  if (customMessages.length > 0) {
    return customMessages.join("\n\n---\n\n");
  }

  const ruleNames = matches.map((m) => `**${m.rule.name}**`).join(", ");

  if (wasRemoved) {
    return [
      `Hi there — your post in **r/${post.subredditName}** has been **removed** by Content Sniper after matching moderator rule(s): ${ruleNames}.`,
      "",
      "If your post contains sensitive topics, please consider reposting with a clear trigger warning (e.g. `[TW]` or `Trigger Warning:`) or a **Spoiler** tag, or contact the moderators via Modmail if you believe this was in error.",
    ].join("\n");
  }

  return [
    `**Moderator Notice (r/${post.subredditName}):** This post was flagged by Content Sniper under rule(s): ${ruleNames}.`,
    "",
    "Please make sure your post follows community guidelines (such as adding a **Spoiler** tag or **Trigger Warning** if discussing sensitive topics).",
  ].join("\n");
}

/**
 * Builds the Modmail notification sent when one or more rules trigger the "modmail" action.
 */
export function formatModmailAlert(
  post: PostSubmission,
  matches: readonly RuleMatch[],
  actionsTaken: { removed: boolean; warned: boolean },
): ModmailAlert {
  const topScore = Math.max(...matches.map((m) => m.scorePercent));
  const rawSubject = `Content Sniper Alert: ${matches.length} rule${matches.length === 1 ? "" : "s"} matched (${formatPercent(topScore)})`;
  const subject =
    rawSubject.length > MAX_MODMAIL_SUBJECT_LENGTH
      ? rawSubject.slice(0, MAX_MODMAIL_SUBJECT_LENGTH)
      : rawSubject;

  const postUrl = buildPostUrl(post.permalink);
  const lines: string[] = [
    `Content Sniper flagged a new post in **r/${post.subredditName}**.`,
    "",
    `**Post:** ${post.title || "(untitled)"}`,
    `**URL:** ${postUrl}`,
  ];

  if (post.authorName) {
    lines.push(`**Author:** u/${post.authorName}`);
  }

  const takenLabels: string[] = [];
  if (actionsTaken.removed) takenLabels.push("Post removed");
  if (actionsTaken.warned) takenLabels.push("Warning comment posted");
  if (takenLabels.length > 0) {
    lines.push(`**Actions Taken:** ${takenLabels.join(", ")}`);
  }

  lines.push("", "### Matched Rules");
  for (const match of matches) {
    lines.push(
      `- **${match.rule.name}** (\`${match.rule.id}\`): **${formatPercent(match.scorePercent)}** (threshold: ${formatPercent(match.rule.sensitivity)})`,
    );
  }

  return {
    subject,
    bodyMarkdown: lines.join("\n"),
  };
}
