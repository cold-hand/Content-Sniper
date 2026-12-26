"""Pure domain policy, rule parser, and message formatters for Content Sniper PRAW bot."""

from __future__ import annotations

import math
import re
from typing import Any, Mapping, Sequence

from bot.domain.models import ContentRule, ModmailAlert, PostSubmission, RuleAction, RuleMatch

DEFAULT_RULE_SENSITIVITY = 70.0
MAX_TEXT_LENGTH = 40_000
REDDIT_ORIGIN = "https://www.reddit.com"
MAX_MODMAIL_SUBJECT_LENGTH = 100
VALID_ACTIONS: frozenset[str] = frozenset({"remove", "warn", "modmail"})

_TW_PATTERNS = (
    re.compile(r"\btrigger\s+warning\b", re.IGNORECASE),
    re.compile(r"\bcontent\s+warning\b", re.IGNORECASE),
    re.compile(r"[\[(]\s*(?:tw|cw)\s*[\])]", re.IGNORECASE),
    re.compile(r"(?:^|[\s(\[{-])(?:tw|cw)\s*[:/-]", re.IGNORECASE),
)


def extract_scannable_text(raw_body: str | None) -> str | None:
    if not raw_body:
        return None
    trimmed = raw_body.strip()
    if not trimmed:
        return None
    return trimmed[:MAX_TEXT_LENGTH] if len(trimmed) > MAX_TEXT_LENGTH else trimmed


def has_trigger_warning(title: str, body: str) -> bool:
    combined = f"{title}\n{body}"
    return any(p.search(combined) for p in _TW_PATTERNS)


def has_spoiler_or_tw(post: PostSubmission) -> bool:
    return post.is_spoiler or has_trigger_warning(post.title, post.body)


def slugify_rule_id(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", name.strip().lower()).strip("_")
    return slug or "custom_rule"


def parse_rules(raw_items: Sequence[Mapping[str, Any]]) -> list[ContentRule]:
    rules: list[ContentRule] = []
    seen_ids: set[str] = set()
    for item in raw_items:
        name = str(item.get("name", "")).strip()
        if not name:
            raise ValueError("Each rule must have a non-empty 'name'.")
        rule_id = str(item.get("id", "")).strip() or slugify_rule_id(name)
        if rule_id in seen_ids:
            raise ValueError(f"Duplicate rule id: {rule_id}")
        seen_ids.add(rule_id)

        instructions = str(item.get("instructions", "")).strip()
        true_criteria = str(item.get("trueCriteria", item.get("true_criteria", ""))).strip()
        false_criteria = str(item.get("falseCriteria", item.get("false_criteria", ""))).strip()
        if not instructions or not true_criteria or not false_criteria:
            raise ValueError(f"Rule '{name}' requires instructions, trueCriteria, and falseCriteria.")

        raw_sens = item.get("sensitivity", DEFAULT_RULE_SENSITIVITY)
        if not isinstance(raw_sens, (int, float)) or not math.isfinite(raw_sens) or not (1 <= raw_sens <= 100):
            raise ValueError(f"Rule '{name}' sensitivity must be between 1 and 100.")

        raw_actions = item.get("actions", [])
        if isinstance(raw_actions, str):
            raw_actions = [raw_actions]
        actions: list[RuleAction] = []
        for a in raw_actions:
            if isinstance(a, str) and a in VALID_ACTIONS and a not in actions:
                actions.append(a)  # type: ignore[arg-type]
        if not actions:
            raise ValueError(f"Rule '{name}' must have at least one valid action (remove, warn, modmail).")

        custom_msg = item.get("customMessage", item.get("custom_message"))
        cleaned_msg = str(custom_msg).strip() if isinstance(custom_msg, str) and custom_msg.strip() else None

        rules.append(
            ContentRule(
                id=rule_id,
                name=name,
                instructions=instructions,
                true_criteria=true_criteria,
                false_criteria=false_criteria,
                sensitivity=float(raw_sens),
                actions=tuple(actions),
                skip_if_spoiler_or_tw=bool(
                    item.get("skipIfSpoilerOrTw", item.get("skip_if_spoiler_or_tw", False))
                ),
                custom_message=cleaned_msg,
            )
        )
    return rules


def select_applicable_rules(rules: Sequence[ContentRule], post: PostSubmission) -> list[ContentRule]:
    tagged = has_spoiler_or_tw(post)
    return [r for r in rules if not (r.skip_if_spoiler_or_tw and tagged)]


def evaluate_rule_matches(
    rules: Sequence[ContentRule],
    scores: Mapping[str, float],
) -> list[RuleMatch]:
    matches: list[RuleMatch] = []
    for rule in rules:
        prob = scores.get(rule.id)
        if not isinstance(prob, (int, float)) or not math.isfinite(prob):
            continue
        pct = float(prob) * 100.0
        if pct >= rule.sensitivity:
            matches.append(RuleMatch(rule=rule, probability=float(prob), score_percent=pct))
    return matches


def build_post_url(permalink: str) -> str:
    trimmed = permalink.strip()
    if trimmed.lower().startswith(("http://", "https://")):
        return trimmed
    path = trimmed if trimmed.startswith("/") else f"/{trimmed}"
    return f"{REDDIT_ORIGIN}{path}"


def format_mod_comment(
    post: PostSubmission,
    matches: Sequence[RuleMatch],
    was_removed: bool,
) -> str:
    customs = [m.rule.custom_message for m in matches if m.rule.custom_message]
    if customs:
        return "\n\n---\n\n".join(customs)

    names = ", ".join(f"**{m.rule.name}**" for m in matches)
    if was_removed:
        return "\n".join(
            [
                f"Hi there — your post in **r/{post.subreddit_name}** has been **removed** by Content Sniper after matching moderator rule(s): {names}.",
                "",
                "If your post contains sensitive topics, please consider reposting with a clear trigger warning (e.g. `[TW]` or `Trigger Warning:`) or a **Spoiler** tag, or contact the moderators via Modmail if you believe this was in error.",
            ]
        )
    return "\n".join(
        [
            f"**Moderator Notice (r/{post.subreddit_name}):** This post was flagged by Content Sniper under rule(s): {names}.",
            "",
            "Please make sure your post follows community guidelines (such as adding a **Spoiler** tag or **Trigger Warning** if discussing sensitive topics).",
        ]
    )


def format_modmail_alert(
    post: PostSubmission,
    matches: Sequence[RuleMatch],
    *,
    removed: bool,
    warned: bool,
) -> ModmailAlert:
    top_score = max(m.score_percent for m in matches)
    plural = "" if len(matches) == 1 else "s"
    subject = f"Content Sniper Alert: {len(matches)} rule{plural} matched ({top_score:.1f}%)"[:MAX_MODMAIL_SUBJECT_LENGTH]
    post_url = build_post_url(post.permalink)

    lines = [
        f"Content Sniper flagged a new post in **r/{post.subreddit_name}**.",
        "",
        f"**Post:** {post.title or '(untitled)'}",
        f"**URL:** {post_url}",
    ]
    if post.author_name:
        lines.append(f"**Author:** u/{post.author_name}")

    taken: list[str] = []
    if removed:
        taken.append("Post removed")
    if warned:
        taken.append("Warning comment posted")
    if taken:
        lines.append(f"**Actions Taken:** {', '.join(taken)}")

    lines.extend(["", "### Matched Rules"])
    for m in matches:
        lines.append(
            f"- **{m.rule.name}** (`{m.rule.id}`): **{m.score_percent:.1f}%** (threshold: {m.rule.sensitivity:.1f}%)"
        )
    return ModmailAlert(subject=subject, body_markdown="\n".join(lines))
