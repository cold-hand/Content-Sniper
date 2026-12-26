"""Unit tests for the Content Sniper PRAW bot (domain, application, and infrastructure)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from unittest.mock import MagicMock

import pytest

from bot.application.evaluate_post_use_case import EvaluatePostUseCase
from bot.domain.models import ModmailAlert, PostSubmission
from bot.domain.policy import (
    evaluate_rule_matches,
    format_mod_comment,
    format_modmail_alert,
    has_trigger_warning,
    parse_rules,
    select_applicable_rules,
)
from bot.infrastructure.ollama_client import OllamaSystemOneClient
from bot.infrastructure.praw_adapters import PrawModerationAdapter, PrawModmailAdapter


@dataclass
class _FakeResponse:
    status_code: int
    payload: Any = None
    text: str = ""

    def json(self) -> Any:
        return self.payload


SAMPLE_RULES = parse_rules(
    [
        {
            "id": "suicide_or_self_harm",
            "name": "Suicide or Self-Harm",
            "instructions": "Does the post mention suicide or self-harm?",
            "trueCriteria": "Mentions suicide or self-harm.",
            "falseCriteria": "Ordinary stress without self-harm.",
            "sensitivity": 70,
            "actions": ["remove", "warn", "modmail"],
            "skipIfSpoilerOrTw": True,
        },
        {
            "id": "spam_check",
            "name": "Spam",
            "instructions": "Is this spam?",
            "trueCriteria": "Promotional spam.",
            "falseCriteria": "Organic post.",
            "sensitivity": 80,
            "actions": ["modmail"],
            "skipIfSpoilerOrTw": False,
        },
    ]
)

SAMPLE_POST = PostSubmission(
    id="post1",
    subreddit_name="mysub",
    title="Struggling at 3am",
    body="I am not seeing light at the end of the tunnel.",
    permalink="/r/mysub/comments/post1/struggling/",
    is_spoiler=False,
    author_name="user1",
)


def test_parse_rules_and_filtering() -> None:
    assert len(SAMPLE_RULES) == 2
    assert has_trigger_warning("[TW] hard night", "body") is True
    assert has_trigger_warning("normal", "body") is False

    spoiler_post = PostSubmission("1", "s", "t", "body", "/p", is_spoiler=True)
    applicable = select_applicable_rules(SAMPLE_RULES, spoiler_post)
    assert [r.id for r in applicable] == ["spam_check"]

    matches = evaluate_rule_matches(SAMPLE_RULES, {"suicide_or_self_harm": 0.72, "spam_check": 0.5})
    assert [m.rule.id for m in matches] == ["suicide_or_self_harm"]

    with pytest.raises(ValueError, match="at least one valid action"):
        parse_rules(
            [
                {
                    "name": "Bad",
                    "instructions": "i",
                    "trueCriteria": "t",
                    "falseCriteria": "f",
                    "actions": [],
                }
            ]
        )


def test_evaluate_use_case_all_three_actions() -> None:
    model = MagicMock()
    model.evaluate.return_value = {"suicide_or_self_harm": 0.91, "spam_check": 0.1}
    moderation = MagicMock()
    moderation.leave_mod_comment.return_value = "c1"
    modmail = MagicMock()
    modmail.send_notification.return_value = "modmail:r/mysub"

    use_case = EvaluatePostUseCase(SAMPLE_RULES, model, moderation, modmail)
    outcome = use_case.execute(SAMPLE_POST)

    assert outcome.status == "acted"
    assert outcome.removed is True
    assert outcome.comment_id == "c1"
    assert outcome.modmail_ref == "modmail:r/mysub"
    moderation.remove_post.assert_called_once_with("post1")
    moderation.leave_mod_comment.assert_called_once()
    modmail.send_notification.assert_called_once()


def test_formatters() -> None:
    matches = evaluate_rule_matches(SAMPLE_RULES, {"suicide_or_self_harm": 0.91})
    comment = format_mod_comment(SAMPLE_POST, matches, was_removed=True)
    assert "removed" in comment
    assert "Suicide or Self-Harm" in comment

    alert = format_modmail_alert(SAMPLE_POST, matches, removed=True, warned=True)
    assert "91.0%" in alert.subject
    assert "https://www.reddit.com/r/mysub/comments/post1/struggling/" in alert.body_markdown


def test_ollama_systemone_client() -> None:
    http = MagicMock()
    http.post.return_value = _FakeResponse(
        200,
        {
            "model": "clef:27b-cloud",
            "answers": {
                "suicide_or_self_harm": {"type": "noul", "noul": 0.88},
                "spam_check": {"type": "noul", "noul": 0.03},
            },
        },
    )
    client = OllamaSystemOneClient(api_key="ollama-key", http_client=http)
    scores = client.evaluate("body text", SAMPLE_RULES)
    assert scores == {"suicide_or_self_harm": 0.88, "spam_check": 0.03}
    assert http.post.call_args.kwargs["headers"]["Authorization"] == "Bearer ollama-key"
    sent_json = http.post.call_args.kwargs["json"]
    assert set(sent_json["questions"].keys()) == {"suicide_or_self_harm", "spam_check"}


def test_praw_adapters() -> None:
    reddit = MagicMock()
    reddit.submission.return_value.reply.return_value.id = "c_99"

    mod = PrawModerationAdapter(reddit)
    mod.remove_post("p1")
    reddit.submission.return_value.mod.remove.assert_called_once_with(spam=False)

    cid = mod.leave_mod_comment("p1", "Warning text")
    assert cid == "c_99"
    reddit.submission.return_value.reply.return_value.mod.distinguish.assert_called_once_with(
        how="yes", sticky=True
    )

    mail = PrawModmailAdapter(reddit)
    ref = mail.send_notification("mysub", ModmailAlert("Subj", "Body"))
    assert ref == "modmail:r/mysub"
    reddit.subreddit.return_value.message.assert_called_once_with("Subj", "Body")
