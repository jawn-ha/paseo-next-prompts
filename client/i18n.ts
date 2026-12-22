import { defineTranslations, useTranslation } from "@getpaseo/plugin/client";
import type { NextPromptsLanguage } from "../shared/contracts";

const en = {
  // Registrations (index.client.tsx)
  pillTitle: "Optimize current prompt or pick next follow-up prompt",
  pillLabel: "Next",
  settingsTitle: "Next Prompts",
  cmdSettings: "Next Prompts: Settings",
  cmdToggleSession: "Next Prompts: Toggle Auto-Suggest for Current Session",
  cmdOptimize: "Next Prompts: Optimize Current Input",
  slashNextDesc: "Generate follow-up prompt suggestions for the current turn",
  slashEnhanceDesc: "Optimize a rough prompt and fill it into the chat input box",
  slashEnhanceHint: "<your rough prompt>",

  // Popover
  popoverTitle: "✨ Next Prompts",
  sessionAutoOn: "Auto",
  sessionAutoOff: "Paused",
  sessionToggleLabel: "Auto-suggest for current session",
  openSettingsLabel: "Open Next Prompts settings",
  settingsModalTitle: "Next Prompts Settings",
  optimizing: "✨ Optimizing...",
  optimizeDraft: "✨ Optimize Current Input",
  optimizePlaceholder: "Type a draft to optimize your prompt",
  undo: "↩ Undo",
  clear: "Clear",
  suggestionsHeading: "Follow-up Suggestions",
  refreshing: "Generating...",
  refresh: "↻ Refresh",
  emptyPaused:
    "Auto-suggest is paused for this session (other sessions unaffected).\nClick ↻ Refresh anytime to generate manually.",
  emptyDefault: "No suggestions yet. Complete a turn or click ↻ Refresh.",
  emptyDraftError: "Please type something in the chat box first",
  optimizeFailed: "Prompt optimization failed",
  optimizedAiToast: "Prompt optimized with {{model}}",
  optimizedLocalToast: "Prompt optimized (local mode)",
  sessionDisabledToast: "Auto-suggest paused for this session only",
  sessionEnabledToast: "Auto-suggest enabled for this session",
  engineLocal: "Local · Context",

  // Timeline card
  timelineTitle: "✨ Next Prompts",
  timelineRefresh: "↻ Refresh",
  timelineRefreshing: "...",
  timelineEditHint: "Edit in composer",

  // Settings screen
  settingsHeading: "✨ Next Prompts",
  settingsSubtitle:
    "Automatically suggests clickable follow-up prompts after every agent turn. Uses an offline local engine by default, with optional tool-free Direct LLM API support.",
  generalBehavior: "General Behavior",
  autoSuggestOn: "✓ Auto-suggest after turn: ON",
  autoSuggestOff: "Auto-suggest after turn: OFF",
  skipBgOn: "✓ Skip background subagents",
  skipBgOff: "Include background subagents",
  displayPosition: "Display Position",
  displayComposer: "Chat Box (Codex-style)",
  displayTimeline: "Timeline Card",
  displayBoth: "Both",
  generationMode: "Generation Mode",
  modeHeuristic: "Local Context (0ms · Default)",
  modePaseo: "Paseo Provider (Reuse Subscription · Isolated)",
  modeLlm: "Direct LLM API (Base URL / Key)",
  modeAuto: "Auto (Direct LLM → Local)",
  tipTitle: "Tip: Choosing a Generation Mode",
  tipLocalPrefix: "Local Context (0ms · Default)",
  tipLocalBody:
    ": Runs offline on the daemon host with zero API keys and never sends chat text or filenames to external providers.",
  tipPaseoPrefix: "Paseo Provider (Isolated Helper)",
  tipPaseoBody:
    ": Reuses your current chat's Paseo subscription (or a provider you explicitly pick) inside an empty neutral directory — never touches your project workspace, never falls back to another provider, and sends conversation text only (no tool outputs). Note: the no-tools rule is prompt-based, not a hard sandbox.",
  tipLlmPrefix: "Direct LLM API (Base URL / Key)",
  tipLlmBody:
    ": Sends a direct, tool-free HTTP chat-completion request only to the OpenAI-compatible endpoint you configure (OpenAI / DeepSeek / OpenRouter / local Ollama). Never spawns background agents.",
  paseoProviderTitle: "Paseo Provider (Strict — No Cross-Provider Fallback)",
  paseoProviderSame: "Same as Current Chat",
  paseoProviderPlaceholder: "same or provider / provider/model",
  helperIdleTtlTitle: "Helper Idle Auto-Archive TTL (minutes)",
  helperIdleTtlDesc:
    "How long a pooled background helper stays warm before auto-archiving and deleting. Set to 0 to archive immediately after every turn.",
  helperIdleTtlImmediate: "0 (Immediate)",
  helperIdleTtlMinutesUnit: "{{min}}m",
  helperIdleTtlPlaceholder: "0–120 (default 3)",
  suggestionsPerTurn: "Suggestions per turn",
  languageLabel: "Language (UI & Suggestions)",
  langAuto: "Auto",
  langZh: "中文",
  langEn: "English",
  directLlmTitle: "Direct LLM API (OpenAI-Compatible / Ollama)",
  directLlmDesc:
    "Makes a tool-free HTTP request directly to your configured endpoint without spawning any background agent. Stored keys are bound to each API Base URL; OPENAI_API_KEY is only used with https://api.openai.com, and local endpoints work without a key.",
  presetOllama: "Ollama (Local)",
  apiBaseUrl: "API Base URL",
  modelLabel: "Model",
  apiKeyLabel: "API Key",
  apiKeySaved: "(Saved for this endpoint: {{preview}})",
  apiKeyNotSet: "(Not set for this endpoint)",
  apiKeyEndpointChanged: "(Endpoint changed — keys are bound per URL)",
  apiKeyPlaceholderReplace: "Enter a new key for this endpoint, or leave blank to keep current",
  apiKeyPlaceholderNew: "sk-... (optional for local Ollama)",
  saveSettings: "Save Settings",
  saving: "Saving...",
  testLlm: "Test LLM",
  testing: "Testing...",
  clearKey: "Clear Key",
  savedToast: "Saved Next Prompts settings",
  testOkToast: "LLM OK ({{model}}) — generated {{count}} suggestions in {{ms}}ms",
  testFailedToast: "LLM Test Failed: {{error}}",
} as const;

const zh: Record<keyof typeof en, string> = {
  // Registrations (index.client.tsx)
  pillTitle: "优化当前输入或选择下一步推荐追问",
  pillLabel: "Next",
  settingsTitle: "Next Prompts",
  cmdSettings: "Next Prompts: 打开设置",
  cmdToggleSession: "Next Prompts: 切换当前会话自动推荐",
  cmdOptimize: "Next Prompts: 一键优化当前输入",
  slashNextDesc: "为当前对话回合生成下一步追问建议",
  slashEnhanceDesc: "优化草稿提示词并回填到输入框",
  slashEnhanceHint: "<你的草稿提示词>",

  // Popover
  popoverTitle: "✨ Next Prompts",
  sessionAutoOn: "自动推荐",
  sessionAutoOff: "本会话已关",
  sessionToggleLabel: "当前会话自动推荐",
  openSettingsLabel: "打开 Next Prompts 设置",
  settingsModalTitle: "Next Prompts 设置",
  optimizing: "✨ 优化中...",
  optimizeDraft: "✨ 一键优化当前输入",
  optimizePlaceholder: "输入内容后可一键优化 Prompt",
  undo: "↩ 撤销",
  clear: "清空",
  suggestionsHeading: "推荐追问",
  refreshing: "生成中...",
  refresh: "↻ 换一批",
  emptyPaused:
    "当前会话已关闭自动推荐（不影响其他会话）\n仍可随时点右上角「↻ 换一批」手动生成",
  emptyDefault: "暂无建议，完成一轮对话或点右上角「↻ 换一批」生成",
  emptyDraftError: "请先在聊天输入框里输入一点内容再优化",
  optimizeFailed: "提示词优化失败",
  optimizedAiToast: "已用 {{model}} 优化提示词",
  optimizedLocalToast: "已优化提示词（本地模式）",
  sessionDisabledToast: "已关闭当前会话的自动推荐（仅影响本会话）",
  sessionEnabledToast: "已开启当前会话的自动推荐",
  engineLocal: "本地 · 上下文",

  // Timeline card
  timelineTitle: "✨ 下一步推荐",
  timelineRefresh: "↻ 换一批",
  timelineRefreshing: "...",
  timelineEditHint: "填入输入框编辑",

  // Settings screen
  settingsHeading: "✨ Next Prompts",
  settingsSubtitle:
    "每轮 Agent 回复结束后自动推荐可点击的下一步追问。默认使用离线本地上下文引擎，也支持可选的无工具 Direct LLM API 直连。",
  generalBehavior: "通用设置",
  autoSuggestOn: "✓ 回合结束后自动推荐：开",
  autoSuggestOff: "回合结束后自动推荐：关",
  skipBgOn: "✓ 跳过后台子 Agent",
  skipBgOff: "包含后台子 Agent",
  displayPosition: "展示位置",
  displayComposer: "输入框气泡（Codex 风格）",
  displayTimeline: "时间线卡片",
  displayBoth: "两者都显示",
  generationMode: "生成模式",
  modeHeuristic: "本地上下文引擎（0ms · 默认）",
  modePaseo: "复用 Paseo 订阅（中立空目录隔离）",
  modeLlm: "LLM API 直连模式（Base URL / Key）",
  modeAuto: "自动（API 直连 → 本地）",
  tipTitle: "提示：如何选择生成模式",
  tipLocalPrefix: "本地上下文引擎（0ms · 默认）",
  tipLocalBody:
    "：无需 API Key、离线在守护进程本机运行，不会向外部服务商发送对话文本或文件名。",
  tipPaseoPrefix: "复用 Paseo 订阅（中立空目录隔离）",
  tipPaseoBody:
    "：免额外 API Key，在插件私有空目录里运行辅助会话（不进入你的代码仓库目录、不跨 Provider 静默回退、仅传对话文本不传工具输出、自动最低思考档加速，完成后归档）。注意：无工具约束基于系统提示词，并非硬沙箱。",
  tipLlmPrefix: "LLM API 直连模式（Base URL / Key）",
  tipLlmBody:
    "：仅向你明确配置的 OpenAI 兼容接口（OpenAI / DeepSeek / OpenRouter / 本地 Ollama）发起无工具 HTTP 文本请求，不创建任何后台 Agent。",
  paseoProviderTitle: "Paseo Provider（严格锁定，绝不跨服务商回退）",
  paseoProviderSame: "跟随当前会话",
  paseoProviderPlaceholder: "same 或 provider / provider/model",
  helperIdleTtlTitle: "辅助会话空闲自动归档时间（分钟）",
  helperIdleTtlDesc:
    "池化辅助会话空闲多久后自动归档并删除；设为 0 表示每轮用完立即归档删除（默认 3 分钟）。",
  helperIdleTtlImmediate: "0（用完即删）",
  helperIdleTtlMinutesUnit: "{{min}} 分钟",
  helperIdleTtlPlaceholder: "0–120（默认 3）",
  suggestionsPerTurn: "每轮建议数量",
  languageLabel: "语言（界面与推荐内容）",
  langAuto: "自动 (Auto)",
  langZh: "中文",
  langEn: "English",
  directLlmTitle: "LLM API 直连配置（OpenAI 兼容 / Ollama）",
  directLlmDesc:
    "直接向你配置的接口发起无工具 HTTP 模型调用，不创建任何后台 Agent。已保存的 Key 严格绑定到对应 API Base URL；环境变量 OPENAI_API_KEY 仅用于 https://api.openai.com，本地接口无需 Key 即可使用。",
  presetOllama: "Ollama（本地）",
  apiBaseUrl: "API Base URL",
  modelLabel: "模型名称 (Model)",
  apiKeyLabel: "API Key",
  apiKeySaved: "（当前接口已保存：{{preview}}）",
  apiKeyNotSet: "（当前接口未设置）",
  apiKeyEndpointChanged: "（接口地址已变更 — Key 按 URL 独立绑定）",
  apiKeyPlaceholderReplace: "输入新 Key 替换当前接口的 Key，留空则保持不变",
  apiKeyPlaceholderNew: "sk-...（本地 Ollama 可留空）",
  saveSettings: "保存设置",
  saving: "保存中...",
  testLlm: "测试连通性",
  testing: "测试中...",
  clearKey: "清除 Key",
  savedToast: "已保存 Next Prompts 设置",
  testOkToast: "LLM 连接正常（{{model}}）— 耗时 {{ms}}ms 生成 {{count}} 条建议",
  testFailedToast: "LLM 测试失败：{{error}}",
};

export const nextPromptsTranslations = defineTranslations({
  resources: {
    en,
    zh,
    "zh-CN": zh,
    "zh-Hans": zh,
  },
});

export type NextPromptsCopy = Record<keyof typeof en, string>;

export function resolveUiLanguage(
  preferred: NextPromptsLanguage | undefined,
  appLocale: string | undefined,
): "zh" | "en" {
  if (preferred === "zh" || preferred === "en") return preferred;
  const normalized = (appLocale || "").toLowerCase();
  return normalized.startsWith("zh") ? "zh" : "en";
}

export function formatCopy(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) =>
    vars[key] !== undefined ? String(vars[key]) : "",
  );
}

export function useNextPromptsCopy(preferred?: NextPromptsLanguage): {
  lang: "zh" | "en";
  copy: NextPromptsCopy;
} {
  const { locale } = useTranslation(nextPromptsTranslations);
  const lang = resolveUiLanguage(preferred, locale);
  return {
    lang,
    copy: lang === "zh" ? zh : en,
  };
}
