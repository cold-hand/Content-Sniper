# Content Sniper (Reddit Devvit App)

Configurable Reddit moderation app powered by Ollama Cloud decision models (`clef:27b-cloud`). Moderators enter their own Ollama API key in subreddit settings and define any number of custom rules—each with its own instructions, true/false criteria, sensitivity threshold (1–100%, default 70%), spoiler/trigger-warning exemption toggle, and actions (**Remove**, **Warn**, **Modmail**, or any combination).

All applicable rules for a post are evaluated in a **single** Ollama `/v1/systemone` forward pass.

## Architecture (N-Tier + DDD + IoC)

- `src/domain/` — Pure business rules, rule validation, trigger-warning detection, and message formatters (zero external dependencies).
- `src/application/` — `EvaluatePostUseCase` and `ManageRulesUseCase`, depending only on port interfaces (`ports.ts`).
- `src/infrastructure/` — `OllamaSystemOneClient`, `RedisRuleRepository`, `DevvitModerationAdapter`, and `DevvitModmailAdapter`.
- `src/main.ts` — Devvit composition root (per-subreddit settings, moderator rule-management forms, and `PostSubmit` trigger).

## Fetch Domains

- `ollama.com` — Calls Ollama Cloud's `/v1/systemone` decision-model endpoint (`clef:27b-cloud`) with bare post text and moderator-defined rule criteria.

## Local Verification

```powershell
npm --prefix content-sniper run test
npm --prefix content-sniper run typecheck
```

## Deploy to Reddit (Private / Unlisted)

```powershell
cd content-sniper
devvit upload
devvit install <your-subreddit-name>
```

After installing:
1. Open **Mod Tools → Installed Apps → Content Sniper → Settings** and enter your **Ollama Cloud API Key**.
2. Use the subreddit's **`...` Moderator Menu → Content Sniper: Add / Edit Rule** to add rules (or **Content Sniper: Manage / Delete Rules** to review/remove rules). A default **Sensitive Content Without Warning** rule (70% sensitivity) is pre-seeded out of the box.
