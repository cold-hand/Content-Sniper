"""Ollama Cloud /v1/systemone decision-model client adapter."""

from __future__ import annotations

import math
from typing import Any, Protocol, Sequence

import httpx

from bot.domain.models import ContentRule

DEFAULT_OLLAMA_ENDPOINT = "https://ollama.com/v1/systemone"
DEFAULT_OLLAMA_MODEL = "clef:27b-cloud"


class HttpResponseLike(Protocol):
    status_code: int
    text: str

    def json(self) -> Any: ...


class HttpClientLike(Protocol):
    def post(
        self,
        url: str,
        *,
        headers: dict[str, str],
        json: dict[str, Any],
        timeout: float,
    ) -> HttpResponseLike: ...


class OllamaSystemOneClient:
    def __init__(
        self,
        api_key: str,
        endpoint_url: str = DEFAULT_OLLAMA_ENDPOINT,
        model: str = DEFAULT_OLLAMA_MODEL,
        timeout_s: float = 60.0,
        http_client: HttpClientLike | None = None,
    ) -> None:
        if not api_key.strip():
            raise ValueError("OllamaSystemOneClient requires a non-empty api_key")
        if not endpoint_url.strip():
            raise ValueError("OllamaSystemOneClient requires a non-empty endpoint_url")
        if not model.strip():
            raise ValueError("OllamaSystemOneClient requires a non-empty model")
        self._api_key = api_key.strip()
        self._endpoint_url = endpoint_url.strip()
        self._model = model.strip()
        self._timeout_s = timeout_s
        self._http = http_client or httpx.Client()

    def evaluate(self, text: str, rules: Sequence[ContentRule]) -> dict[str, float]:
        if not rules:
            return {}

        questions = {
            r.id: {
                "type": "noul",
                "instructions": r.instructions,
                "criteria": {
                    "true": r.true_criteria,
                    "false": r.false_criteria,
                },
            }
            for r in rules
        }

        response = self._http.post(
            self._endpoint_url,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self._api_key}",
            },
            json={
                "model": self._model,
                "state": text,
                "questions": questions,
            },
            timeout=self._timeout_s,
        )

        if response.status_code < 200 or response.status_code >= 300:
            raise RuntimeError(
                f"Ollama SystemOne failed with HTTP {response.status_code}: {response.text[:200]}"
            )

        payload = response.json()
        answers = payload.get("answers") if isinstance(payload, dict) else None
        if not isinstance(answers, dict):
            raise RuntimeError("Ollama SystemOne response missing 'answers' object")

        scores: dict[str, float] = {}
        for rule in rules:
            entry = answers.get(rule.id)
            prob = entry.get("noul") if isinstance(entry, dict) else None
            if isinstance(prob, (int, float)) and math.isfinite(prob):
                scores[rule.id] = float(prob)
        return scores
