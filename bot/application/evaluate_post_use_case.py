"""Application use case: evaluate a Reddit post against multiple Content Sniper rules."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Literal, Sequence

from bot.application.ports import DecisionModelPort, ModerationPort, ModmailPort
from bot.domain.models import ContentRule, PostSubmission, RuleMatch
from bot.domain.policy import (
    evaluate_rule_matches,
    extract_scannable_text,
    format_mod_comment,
    format_modmail_alert,
    select_applicable_rules,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class EvaluateOutcome:
    status: Literal["skipped_empty", "skipped_no_rules", "skipped_exempt", "no_matches", "acted"]
    matches: tuple[RuleMatch, ...] = ()
    removed: bool = False
    comment_id: str | None = None
    modmail_ref: str | None = None


class EvaluatePostUseCase:
    def __init__(
        self,
        rules: Sequence[ContentRule],
        decision_model: DecisionModelPort,
        moderation: ModerationPort,
        modmail: ModmailPort,
    ) -> None:
        self._rules = list(rules)
        self._decision_model = decision_model
        self._moderation = moderation
        self._modmail = modmail

    def execute(self, post: PostSubmission) -> EvaluateOutcome:
        text = extract_scannable_text(post.body)
        if text is None:
            return EvaluateOutcome(status="skipped_empty")
        if not self._rules:
            return EvaluateOutcome(status="skipped_no_rules")

        applicable = select_applicable_rules(self._rules, post)
        if not applicable:
            return EvaluateOutcome(status="skipped_exempt")

        scores = self._decision_model.evaluate(text, applicable)
        matches = evaluate_rule_matches(applicable, scores)
        if not matches:
            return EvaluateOutcome(status="no_matches")

        remove_matches = [m for m in matches if "remove" in m.rule.actions]
        warn_matches = [m for m in matches if "warn" in m.rule.actions]
        modmail_matches = [m for m in matches if "modmail" in m.rule.actions]

        removed = False
        comment_id: str | None = None
        modmail_ref: str | None = None

        if remove_matches:
            try:
                self._moderation.remove_post(post.id)
                removed = True
            except Exception:  # noqa: BLE001
                logger.exception("Failed to remove post %s", post.id)

        comment_targets: list[RuleMatch] = []
        seen: set[str] = set()
        for m in (remove_matches + warn_matches) if removed else warn_matches:
            if m.rule.id not in seen:
                seen.add(m.rule.id)
                comment_targets.append(m)

        if comment_targets:
            try:
                comment_text = format_mod_comment(post, comment_targets, removed)
                comment_id = self._moderation.leave_mod_comment(post.id, comment_text)
            except Exception:  # noqa: BLE001
                logger.exception("Failed to post mod comment on %s", post.id)

        if modmail_matches:
            try:
                alert = format_modmail_alert(
                    post,
                    modmail_matches,
                    removed=removed,
                    warned=comment_id is not None,
                )
                modmail_ref = self._modmail.send_notification(post.subreddit_name, alert)
            except Exception:  # noqa: BLE001
                logger.exception("Failed to send modmail for %s", post.id)

        return EvaluateOutcome(
            status="acted",
            matches=tuple(matches),
            removed=removed,
            comment_id=comment_id,
            modmail_ref=modmail_ref,
        )
