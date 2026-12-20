# Privacy Policy — Content Sniper (Reddit Devvit App)

**Effective Date:** December 20, 2026

This Privacy Policy explains what data **Content Sniper** (`content-sniper`) processes when installed on a Reddit community ("Subreddit").

## 1. Data Processed
When a new self-post is submitted to a Subreddit where Content Sniper is installed (and an Ollama Cloud API key is configured):
- **Post Text Body (`selftext`):** Sent transiently to Ollama Cloud's SystemOne API (`https://ollama.com/v1/systemone`) along with the Subreddit's moderator-defined rule instructions and criteria to compute yes/no probability scores. No Reddit usernames, user IDs, post IDs, or URLs are sent to Ollama.
- **Spoiler / Trigger Warning Check:** Performed locally inside the Devvit runtime (`post.isSpoiler` and title/body text) before any external request is made; if all rules are exempted by a spoiler tag or trigger warning, no external request is sent.
- **Modmail Alerts (When Configured):** If a matched rule includes the Modmail action, the app sends an internal Reddit Modmail notification containing the Subreddit name, post title, Reddit post URL, author username (if present), matched rule names/scores, and actions taken.

## 2. Data Storage & Retention
- **No External Server or Database:** Content Sniper operates no backend server or external database of its own and does **not** store Reddit posts, user profiles, or moderation logs externally.
- **Devvit Platform Storage Only:** Moderator-configured rules (rule names, instructions, criteria, sensitivity thresholds, and action settings) are stored in the Subreddit's Devvit Redis instance, and the Subreddit's Ollama API key and model selection are stored in Reddit's Devvit installation settings.

## 3. Third-Party Services (Fetch Domains)
Content Sniper makes outbound HTTP requests only to the domain declared in `devvit.json`:
- `ollama.com` — Called using the Subreddit moderator's own Ollama Cloud API key to evaluate post text against moderator-defined rules. Handling of requests by Ollama is governed by [Ollama's Privacy Policy](https://ollama.com/).

## 4. Data Sharing & Sale
We do **not** collect, sell, rent, or trade any Reddit user data or post content.

## 5. Deletion & Opt-Out
Moderators can delete individual rules at any time using the **Content Sniper: Manage / Delete Rules** moderator menu, clear their Ollama API key in app settings, or uninstall the app from the Subreddit to immediately stop all processing.

## 6. Contact
For privacy questions or requests, please open an issue on the project repository or message the app developer on Reddit.
