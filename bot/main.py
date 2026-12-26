"""Composition root for the Content Sniper PRAW moderator bot."""

from __future__ import annotations

import json
import logging
import os
import time
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

from bot.application.evaluate_post_use_case import EvaluatePostUseCase
from bot.domain.models import ContentRule, PostSubmission
from bot.domain.policy import parse_rules
from bot.infrastructure.ollama_client import (
    DEFAULT_OLLAMA_ENDPOINT,
    DEFAULT_OLLAMA_MODEL,
    OllamaSystemOneClient,
)
from bot.infrastructure.praw_adapters import PrawModerationAdapter, PrawModmailAdapter

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("content_sniper_bot")


@dataclass(frozen=True)
class BotConfig:
    reddit_client_id: str
    reddit_client_secret: str
    reddit_username: str
    reddit_password: str
    reddit_user_agent: str
    subreddits: str
    ollama_api_key: str
    ollama_endpoint: str
    ollama_model: str
    rules_path: Path

    @classmethod
    def from_env(cls) -> BotConfig:
        load_dotenv("bot/.env")
        load_dotenv()

        def req(key: str) -> str:
            val = os.getenv(key, "").strip()
            if not val:
                raise RuntimeError(f"Missing required environment variable: {key}")
            return val

        return cls(
            reddit_client_id=req("REDDIT_CLIENT_ID"),
            reddit_client_secret=req("REDDIT_CLIENT_SECRET"),
            reddit_username=req("REDDIT_USERNAME"),
            reddit_password=req("REDDIT_PASSWORD"),
            reddit_user_agent=os.getenv("REDDIT_USER_AGENT", "content-sniper-bot/0.1 (private mod bot)"),
            subreddits=req("SUBREDDITS"),
            ollama_api_key=req("OLLAMA_API_KEY"),
            ollama_endpoint=os.getenv("OLLAMA_ENDPOINT", DEFAULT_OLLAMA_ENDPOINT).strip(),
            ollama_model=os.getenv("OLLAMA_MODEL", DEFAULT_OLLAMA_MODEL).strip(),
            rules_path=Path(os.getenv("RULES_PATH", "bot/rules.json")),
        )


def load_rules_file(path: Path) -> list[ContentRule]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        raise ValueError(f"{path} must contain a JSON array of rule objects.")
    return parse_rules(raw)


def run() -> None:
    import praw

    cfg = BotConfig.from_env()
    rules = load_rules_file(cfg.rules_path)
    reddit = praw.Reddit(
        client_id=cfg.reddit_client_id,
        client_secret=cfg.reddit_client_secret,
        username=cfg.reddit_username,
        password=cfg.reddit_password,
        user_agent=cfg.reddit_user_agent,
    )

    use_case = EvaluatePostUseCase(
        rules=rules,
        decision_model=OllamaSystemOneClient(
            api_key=cfg.ollama_api_key,
            endpoint_url=cfg.ollama_endpoint,
            model=cfg.ollama_model,
        ),
        moderation=PrawModerationAdapter(reddit),
        modmail=PrawModmailAdapter(reddit),
    )

    logger.info(
        "Content Sniper PRAW bot started for r/%s (%d rule(s), model=%s)",
        cfg.subreddits,
        len(rules),
        cfg.ollama_model,
    )

    while True:
        try:
            subreddit = reddit.subreddit(cfg.subreddits)
            for submission in subreddit.stream.submissions(skip_existing=True):
                post = PostSubmission(
                    id=submission.id,
                    subreddit_name=str(submission.subreddit.display_name),
                    title=submission.title or "",
                    body=submission.selftext or "",
                    permalink=submission.permalink or "",
                    is_spoiler=bool(getattr(submission, "spoiler", False)),
                    author_name=submission.author.name if submission.author else None,
                )
                try:
                    use_case.execute(post)
                except Exception:  # noqa: BLE001
                    logger.exception("Failed to evaluate post %s", post.id)
        except Exception:  # noqa: BLE001
            logger.exception("Reddit stream interrupted; reconnecting in 10s...")
            time.sleep(10)


if __name__ == "__main__":
    run()
