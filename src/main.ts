import { Devvit, SettingScope } from "@devvit/public-api";
import { EvaluatePostUseCase } from "./application/evaluatePostUseCase.js";
import { ManageRulesUseCase } from "./application/manageRulesUseCase.js";
import type { LoggerPort } from "./application/ports.js";
import { DEFAULT_RULE_SENSITIVITY } from "./domain/rulePolicy.js";
import type { PostSubmission } from "./domain/types.js";
import {
  DEFAULT_OLLAMA_ENDPOINT,
  DEFAULT_OLLAMA_MODEL,
  OllamaSystemOneClient,
} from "./infrastructure/ollamaSystemOneClient.js";
import { DevvitModerationAdapter } from "./infrastructure/redditModerationAdapter.js";
import { DevvitModmailAdapter } from "./infrastructure/redditModmailAdapter.js";
import { RedisRuleRepository } from "./infrastructure/redisRuleRepository.js";

const consoleLogger: LoggerPort = {
  info: (msg) => console.log(`[content-sniper] ${msg}`),
  warn: (msg) => console.warn(`[content-sniper] ${msg}`),
  error: (msg, err) => console.error(`[content-sniper] ${msg}`, err ?? ""),
};

Devvit.configure({
  redditAPI: true,
  redis: true,
  http: true,
});

Devvit.addSettings([
  {
    name: "ollamaApiKey",
    label: "Ollama Cloud API Key",
    type: "string",
    scope: SettingScope.Installation,
    defaultValue: "",
    helpText:
      "Your Ollama Cloud API key (used to call ollama.com/v1/systemone). Each subreddit can enter its own key here.",
  },
  {
    name: "ollamaModel",
    label: "Ollama Decision Model",
    type: "string",
    scope: SettingScope.Installation,
    defaultValue: DEFAULT_OLLAMA_MODEL,
    helpText: "Decision model to evaluate your rules (default: clef:27b-cloud).",
  },
  {
    name: "ollamaEndpoint",
    label: "Ollama SystemOne Endpoint URL",
    type: "string",
    scope: SettingScope.App,
    defaultValue: DEFAULT_OLLAMA_ENDPOINT,
    helpText: "Endpoint for Ollama SystemOne decision models (default: https://ollama.com/v1/systemone).",
  },
]);

const addRuleForm = Devvit.createForm(
  {
    title: "Content Sniper: Add / Edit Rule",
    description:
      "Create a moderation rule evaluated by Ollama (clef:27b-cloud). Best practice: isolate one topic per rule (e.g. separate rules for self-harm vs. graphic violence) for much better accuracy—all rules run together in one request. Keep Instructions aligned with True/False Criteria, put concrete allowed examples in False Criteria, and tune Sensitivity % (default 70%).",
    acceptLabel: "Save Rule",
    fields: [
      {
        name: "name",
        label: "Rule Name",
        type: "string",
        required: true,
        helpText: "Short name for this rule (e.g. Sensitive Content Without Warning).",
      },
      {
        name: "instructions",
        label: "Instructions (Question for Model)",
        type: "paragraph",
        required: true,
        helpText:
          "Focus on one clear topic per rule and match the exact severity bar of your criteria (e.g. 'Does the post describe graphic violence or severe bodily injury?').",
      },
      {
        name: "trueCriteria",
        label: "True Criteria",
        type: "paragraph",
        required: true,
        helpText:
          "Spell out concrete examples that MUST trigger this rule (e.g. explicit acts, graphic detail, direct threats).",
      },
      {
        name: "falseCriteria",
        label: "False Criteria",
        type: "paragraph",
        required: true,
        helpText:
          "List concrete ALLOWED boundary cases rather than only negating True (e.g. mild romance, brief non-graphic mentions, or general discussion).",
      },
      {
        name: "sensitivity",
        label: "Sensitivity Level (%)",
        type: "number",
        required: true,
        defaultValue: DEFAULT_RULE_SENSITIVITY,
        helpText:
          "1-100% threshold (default 70). Lower (50-65%) catches milder mentions; higher (80-90%) flags only explicit cases. Tip: add two rules for tiered Modmail vs. auto-remove.",
      },
      {
        name: "actions",
        label: "Actions When Triggered",
        type: "select",
        multiSelect: true,
        required: true,
        defaultValue: ["warn"],
        options: [
          { label: "Remove post", value: "remove" },
          { label: "Warn (sticky moderator comment)", value: "warn" },
          { label: "Send Modmail alert", value: "modmail" },
        ],
        helpText: "Select one, two, or all three actions.",
      },
      {
        name: "skipIfSpoilerOrTw",
        label: "Skip if post already has a Spoiler tag or Trigger Warning",
        type: "boolean",
        defaultValue: false,
      },
      {
        name: "customMessage",
        label: "Custom Moderator Comment (optional)",
        type: "paragraph",
        required: false,
        helpText: "Optional message posted when Warn or Remove is selected (leave blank for default).",
      },
    ],
  },
  async (event, context) => {
    const repo = new RedisRuleRepository(context.redis);
    const manager = new ManageRulesUseCase(repo);
    try {
      const { rule, updated, total } = await manager.upsertRule({
        name: String(event.values.name ?? ""),
        instructions: String(event.values.instructions ?? ""),
        trueCriteria: String(event.values.trueCriteria ?? ""),
        falseCriteria: String(event.values.falseCriteria ?? ""),
        sensitivity: typeof event.values.sensitivity === "number" ? event.values.sensitivity : DEFAULT_RULE_SENSITIVITY,
        actions: event.values.actions,
        skipIfSpoilerOrTw: event.values.skipIfSpoilerOrTw === true,
        customMessage: typeof event.values.customMessage === "string" ? event.values.customMessage : undefined,
      });
      context.ui.showToast(
        `${updated ? "Updated" : "Added"} rule "${rule.name}" (${rule.sensitivity}% — ${rule.actions.join(", ")}). Total rules: ${total}.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save rule.";
      context.ui.showToast(`Error: ${msg}`);
    }
  },
);

const deleteRuleForm = Devvit.createForm(
  (data) => {
    const ruleOptions = Array.isArray(data.ruleOptions)
      ? (data.ruleOptions as { label: string; value: string }[])
      : [];
    return {
      title: "Content Sniper: Manage / Delete Rules",
      description:
        ruleOptions.length === 0
          ? "No rules are currently configured. Use 'Content Sniper: Add / Edit Rule' to create one."
          : `Active rules (${ruleOptions.length}). Select a rule below to delete it:`,
      acceptLabel: ruleOptions.length === 0 ? "Close" : "Delete Selected Rule",
      fields:
        ruleOptions.length === 0
          ? []
          : [
              {
                name: "ruleId",
                label: "Rule to Delete",
                type: "select" as const,
                required: true,
                options: ruleOptions,
              },
            ],
    };
  },
  async (event, context) => {
    const selected = Array.isArray(event.values.ruleId)
      ? event.values.ruleId[0]
      : event.values.ruleId;
    if (!selected || typeof selected !== "string") return;

    const repo = new RedisRuleRepository(context.redis);
    const manager = new ManageRulesUseCase(repo);
    const { deleted, remaining } = await manager.deleteRule(selected);
    context.ui.showToast(
      deleted
        ? `Deleted rule "${selected}". Remaining rules: ${remaining}.`
        : `Rule "${selected}" was not found.`,
    );
  },
);

Devvit.addMenuItem({
  label: "Content Sniper: Add / Edit Rule",
  location: "subreddit",
  forUserType: "moderator",
  onPress: (_event, context) => {
    context.ui.showForm(addRuleForm);
  },
});

Devvit.addMenuItem({
  label: "Content Sniper: Manage / Delete Rules",
  location: "subreddit",
  forUserType: "moderator",
  onPress: async (_event, context) => {
    const repo = new RedisRuleRepository(context.redis);
    const manager = new ManageRulesUseCase(repo);
    const rules = await manager.listRules();
    const ruleOptions = rules.map((r) => ({
      label: `${r.name} (${r.sensitivity}% | ${r.actions.join("+")}${r.skipIfSpoilerOrTw ? " | skip TW/Spoiler" : ""})`,
      value: r.id,
    }));
    context.ui.showForm(deleteRuleForm, { ruleOptions });
  },
});

Devvit.addTrigger({
  event: "PostSubmit",
  onEvent: async (event, context) => {
    consoleLogger.info(
      `PostSubmit received for post ${event.post?.id ?? "unknown"} in r/${event.subreddit?.name ?? "unknown"}`,
    );
    const post = event.post;
    const subreddit = event.subreddit;
    if (!post || !subreddit) {
      consoleLogger.warn("PostSubmit event missing post or subreddit metadata; skipping.");
      return;
    }

    const ollamaApiKey = (await context.settings.get<string>("ollamaApiKey"))?.trim();
    if (!ollamaApiKey) {
      consoleLogger.warn(
        `ollamaApiKey is not configured in r/${subreddit.name} settings; skipping Content Sniper scan.`,
      );
      return;
    }

    const model =
      (await context.settings.get<string>("ollamaModel"))?.trim() || DEFAULT_OLLAMA_MODEL;
    const endpointUrl =
      (await context.settings.get<string>("ollamaEndpoint"))?.trim() || DEFAULT_OLLAMA_ENDPOINT;

    const submission: PostSubmission = {
      id: post.id,
      subredditId: subreddit.id as `t5_${string}`,
      subredditName: subreddit.name,
      title: post.title ?? "",
      body: post.selftext ?? "",
      permalink: post.permalink ?? `/r/${subreddit.name}/comments/${post.id.replace(/^t3_/, "")}`,
      authorName: event.author?.name,
      isSpoiler: post.isSpoiler === true,
    };

    const useCase = new EvaluatePostUseCase({
      ruleRepository: new RedisRuleRepository(context.redis),
      decisionModel: new OllamaSystemOneClient({ apiKey: ollamaApiKey, endpointUrl, model }),
      moderation: new DevvitModerationAdapter(context.reddit),
      modmail: new DevvitModmailAdapter(context.reddit.modMail),
      logger: consoleLogger,
    });

    try {
      await useCase.execute(submission);
    } catch (err) {
      consoleLogger.error(`Failed to evaluate post ${post.id}`, err);
    }
  },
});

export default Devvit;
