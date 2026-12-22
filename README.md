<p align="center">
  <img src="./assets/icon.svg" width="96" height="96" alt="Next Prompts Icon" />
</p>

<h1 align="center">paseo-next-prompts</h1>

<p align="center">
  <strong>AI-powered follow-up prompt suggestions &amp; one-click prompt optimizer for <a href="https://paseo.sh">Paseo</a>.</strong>
</p>

<p align="center">
  <a href="https://paseo.sh"><img src="https://img.shields.io/badge/Paseo-%3E%3D0.16.0-38BDF8?style=flat-square" alt="Paseo >= 0.16.0" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-34D399?style=flat-square" alt="MIT License" /></a>
</p>

<p align="center">
  <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a>
</p>

**Next Prompts** automatically suggests actionable, context-aware follow-up prompts right after every completed agent turn — without touching `AGENTS.md` or replacing Paseo's native Markdown rendering. Click any suggestion to send immediately, load it into the composer to edit, or optimize your own rough draft in one click.

---

## 📸 Screenshot

### Composer Popover (`✨ Next`)
Auto-prefills the top follow-up suggestion when the agent finishes, with a per-session **Auto** toggle, one-click **Optimize Current Input**, and a quick **⚙** settings shortcut.

<p align="center">
  <img src="./assets/popover-en.png" width="760" alt="Next Prompts Composer Popover" />
</p>

---

## ✨ Features

- **Post-Turn Follow-Up Suggestions**: Triggers strictly after the agent finishes a turn (`idle`, no active turn, no pending permission requests, and a non-empty reply) by inspecting recent turns, tool outcomes, and `git status`.
- **Offline Local Default + Opt-In Isolated Paseo Provider + Tool-Free Direct LLM API**:
  - **Local Context Engine (0ms · Default)**: Instant offline suggestions based on errors, proposed plans, modified files, and uncommitted diffs — zero API keys, zero background sessions, and no external data sent.
  - **Paseo Provider (Opt-In · Isolated Helper)**: Reuses your current chat's Paseo subscription (or an explicitly chosen provider/model) inside an isolated empty background workspace (preferring a projectless Paseo-managed directory on Paseo `>=0.20`, falling back to `~/.paseo/plugin-data/paseo-next-prompts/helper-workdir` on older versions), never silently falls back to another provider, lowers thinking level where supported, sends conversation text only (no tool outputs), auto-archives after a configurable idle TTL (default 3 minutes, or `0` for immediate cleanup), sweeps any orphaned helpers after daemon restarts, and removes the helper record via `paseo delete`. (Note: the no-tools rule is prompt-based, not a hard sandbox.)
  - **Direct LLM API (Base URL / Key)**: Calls any OpenAI-compatible HTTP endpoint you explicitly configure (OpenAI, DeepSeek, OpenRouter, or local Ollama) using a tool-free `/chat/completions` request. Remote endpoints require HTTPS (plain HTTP allowed for loopback only), redirects are rejected, and stored API keys are bound per endpoint.
  - **Auto (Direct LLM → Local)**: Uses Direct LLM API when configured for the active endpoint (or local Ollama), and falls back to Local Context otherwise.
- **One-Click Prompt Optimizer**: Refine a rough draft directly inside the chat input box via the `✨ Next` popover, `/enhance <draft>`, or Command Center (`⌘K`), with instant **↩ Undo**.
- **Per-Session Auto Toggle**: Pause or resume automatic suggestions for the current session only via the toggle switch in the `✨ Next` header (persisted per agent, without affecting other sessions).
- **Full English / Chinese i18n**: Automatically follows Paseo's client locale (`Auto`) or switches live between English and Simplified Chinese for both the UI and generated prompts.

---

## ⚖️ Mode Comparison

| Mode | Setup | Speed | External Data |
| :--- | :--- | :--- | :--- |
| **Local Context (Default)** | None (offline) | 0ms | None (stays on daemon host) |
| **Paseo Provider (Opt-In · Isolated)** | Zero extra API key (reuses source or chosen provider) | ~5–15s | Conversation text only to source/chosen provider (empty neutral dir, auto-cleaned) |
| **Direct LLM API (Base URL / Key)** | HTTPS Base URL + Model + API Key (or loopback Ollama) | ~1–2s | Tool-free HTTPS request (no redirects) to your configured endpoint only |
| **Auto (Direct LLM → Local)** | Optional Direct LLM API config | ~1–2s or 0ms | Uses your configured endpoint when available, else local |

---

## 📦 Installation

### From GitHub (Recommended)

```bash
paseo plugin add github:jawn-ha/paseo-next-prompts
```

### From a Local Clone

```bash
git clone https://github.com/jawn-ha/paseo-next-prompts.git
cd paseo-next-prompts
npm install
paseo plugin add .
```

---

## 🚀 Usage

| Entry Point | How to Trigger | Action |
| :--- | :--- | :--- |
| **Composer Pill (`✨ Next`)** | Click **✨ Next** below any agent chat input | Pick/send suggestions, optimize draft, toggle current session, or open settings (`⚙`) |
| **Slash Command `/next`** | Type `/next` in chat | Generate or refresh follow-up suggestions on demand |
| **Slash Command `/enhance`** | Type `/enhance <rough prompt>` | Rewrite a rough prompt and fill it into the chat box |
| **Command Center (`⌘K`)** | `Next Prompts: Settings` / `Toggle Auto-Suggest` / `Optimize Current Input` | Quick keyboard access from anywhere |

### Configuration File (Optional)

Settings are stored at `~/.paseo/next-prompts-config.json`. Stored API keys are bound to their configured API Base URL. In the Paseo daemon environment, `OPENAI_API_KEY` is only used with `https://api.openai.com`, and `PASEO_NEXT_PROMPTS_API_KEY` is only used when `PASEO_NEXT_PROMPTS_API_BASE_URL` matches the configured endpoint. Local endpoints (`localhost`, `127.0.0.1`, `[::1]`) work without an API key.

---

## 🛠️ Development

```bash
npm install
npm run typecheck
paseo plugin reload paseo-next-prompts
```

---

## 📄 License

[MIT](./LICENSE) © [jawn-ha](https://github.com/jawn-ha)
