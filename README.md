# Content Sniper (Reddit Devvit App)

Configurable Reddit moderation app powered by Ollama Cloud decision models (`clef:27b-cloud`). Moderators enter their own Ollama API key in subreddit settings and define any number of custom rules—each with its own instructions, true/false criteria, sensitivity threshold (1–100%, default 70%), spoiler/trigger-warning exemption toggle, and actions (**Remove**, **Warn**, **Modmail**, or any combination).

All applicable rules for a post are evaluated in a **single** Ollama `/v1/systemone` forward pass.

## Calibrating Instructions, Criteria & Sensitivity

Because decision models like `clef:27b-cloud` score your rule in a single forward pass, clear contrast between **True Criteria** and **False Criteria** produces much cleaner scores:

1. **Isolate one topic per rule for better performance:** Instead of bundling unrelated topics into a single broad rule (e.g. abuse + violence + suicide + graphic content), create separate focused rules (such as `suicide_or_self_harm` and `graphic_violence`). Content Sniper evaluates **all** your rules in a single Ollama request, so splitting rules improves calibration and lets each topic have its own sensitivity threshold without extra latency.
2. **Align `Instructions` with your severity bar:** If you only want to catch *graphic* violence, ask specifically about *graphic* violence in `Instructions`—don't ask broadly about *"violence"* and rely on `Criteria` alone to narrow it.
3. **Give concrete boundary examples in `False Criteria`:** Instead of writing only *"does not contain X"*, explicitly list mild or borderline cases your community **allows** (for example, *"non-sexual content or mild, non-graphic romance such as kissing, hugging, or dating"*, or *"brief non-graphic mentions of fighting or punching without injury or gore"*).
4. **Be specific in `True Criteria`:** Name the exact behaviors or level of graphic detail that should trigger moderation.
5. **Tune `Sensitivity Level (%)` to your community's taste:**
   - **50–65% (stricter):** Flags brief or borderline mentions.
   - **70–80% (balanced default):** Lets brief, mild mentions pass while catching clearer or more explicit content.
   - **85–95% (conservative):** Triggers only on high-confidence, unambiguous matches.
6. **Optional tiered moderation:** Create two rules with the same criteria at different thresholds—for example, one at **70%** set to **Modmail only** for human review, and a second at **90%** set to **Remove + Warn**.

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
