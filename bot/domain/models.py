"""Core domain models for the Content Sniper PRAW bot (zero external dependencies)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

RuleAction = Literal["remove", "warn", "modmail"]


@dataclass(frozen=True)
class ContentRule:
    id: str
    name: str
    instructions: str
    true_criteria: str
    false_criteria: str
    sensitivity: float
    actions: tuple[RuleAction, ...]
    skip_if_spoiler_or_tw: bool = False
    custom_message: str | None = None


@dataclass(frozen=True)
class PostSubmission:
    id: str
    subreddit_name: str
    title: str
    body: str
    permalink: str
    is_spoiler: bool = False
    author_name: str | None = None


@dataclass(frozen=True)
class RuleMatch:
    rule: ContentRule
    probability: float
    score_percent: float


@dataclass(frozen=True)
class ModmailAlert:
    subject: str
    body_markdown: str
