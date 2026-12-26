"""Application ports (interfaces) for the Content Sniper PRAW bot."""

from __future__ import annotations

from typing import Protocol, Sequence

from bot.domain.models import ContentRule, ModmailAlert


class DecisionModelPort(Protocol):
    def evaluate(self, text: str, rules: Sequence[ContentRule]) -> dict[str, float]: ...


class ModerationPort(Protocol):
    def remove_post(self, post_id: str) -> None: ...
    def leave_mod_comment(self, post_id: str, text: str) -> str: ...


class ModmailPort(Protocol):
    def send_notification(self, subreddit_name: str, alert: ModmailAlert) -> str: ...
