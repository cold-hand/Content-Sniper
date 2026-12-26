"""Concrete PRAW moderation and Modmail adapters for Content Sniper."""

from __future__ import annotations

from typing import Any, Protocol

from bot.domain.models import ModmailAlert


class PrawCommentModLike(Protocol):
    def distinguish(self, how: str = "yes", sticky: bool = False) -> Any: ...


class PrawCommentLike(Protocol):
    id: str
    mod: PrawCommentModLike


class PrawSubmissionModLike(Protocol):
    def remove(self, spam: bool = False) -> Any: ...


class PrawSubmissionLike(Protocol):
    mod: PrawSubmissionModLike

    def reply(self, body: str) -> PrawCommentLike: ...


class PrawSubredditLike(Protocol):
    def message(self, subject: str, message: str) -> Any: ...


class PrawRedditLike(Protocol):
    def submission(self, id: str) -> PrawSubmissionLike: ...
    def subreddit(self, display_name: str) -> PrawSubredditLike: ...


class PrawModerationAdapter:
    def __init__(self, reddit: PrawRedditLike) -> None:
        self._reddit = reddit

    def remove_post(self, post_id: str) -> None:
        self._reddit.submission(id=post_id).mod.remove(spam=False)

    def leave_mod_comment(self, post_id: str, text: str) -> str:
        comment = self._reddit.submission(id=post_id).reply(text)
        comment.mod.distinguish(how="yes", sticky=True)
        return str(comment.id)


class PrawModmailAdapter:
    def __init__(self, reddit: PrawRedditLike) -> None:
        self._reddit = reddit

    def send_notification(self, subreddit_name: str, alert: ModmailAlert) -> str:
        self._reddit.subreddit(subreddit_name).message(alert.subject, alert.body_markdown)
        return f"modmail:r/{subreddit_name}"
