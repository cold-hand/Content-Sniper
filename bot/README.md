# Content Sniper PRAW Moderator Bot

Standalone Python bot that streams incoming Reddit self-posts via PRAW, evaluates all configured rules in a single **Ollama Cloud `/v1/systemone` (`clef:27b-cloud`)** call, and executes each matched rule's actions (**remove**, **warn** with a sticky mod comment, and/or **modmail**).

## Setup

1. Create a Reddit **script** app at https://www.reddit.com/prefs/apps (redirect URI `http://localhost:8080`).
2. Copy `bot/.env.example` to `bot/.env` and fill in your Reddit credentials, `SUBREDDITS`, and `OLLAMA_API_KEY`.
3. Copy `bot/rules.example.json` to `bot/rules.json` and customize your rules (tip: isolate one topic per rule for cleaner calibration).
4. Install dependencies and run from the `content-sniper` root:

```bash
pip install -r bot/requirements.txt
python -m bot.main
```
