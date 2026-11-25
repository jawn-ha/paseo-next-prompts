Next Prompts suggests clickable follow-up prompts after an agent completes a turn and provides one-click prompt rewriting, without modifying `AGENTS.md` or replacing Paseo's native Markdown rendering.

## How it works

When an agent finishes a turn and becomes idle with a reply, the plugin inspects recent conversation turns, selected tool details, and workspace `git status`. It publishes follow-up suggestions to the composer popover (`Next`), the chat timeline, or both. Clicking a suggestion fills or sends it; the popover and `/enhance` command can also rewrite a draft prompt in place.

## Generation modes and setup

- **Local context (default)**: Generates rule-based suggestions locally on the daemon host with zero API keys, zero background agents, and no external network requests.
- **Direct LLM API**: Sends a tool-free HTTP `/chat/completions` request strictly to the OpenAI-compatible endpoint and model you explicitly configure (OpenAI, DeepSeek, OpenRouter, custom endpoints, or local Ollama). Configure the API Base URL, model name, and API key in **Next Prompts** settings. Each stored API key is tied to its configured endpoint URL. `OPENAI_API_KEY` from the daemon environment is used only with `https://api.openai.com`; `PASEO_NEXT_PROMPTS_API_KEY` is used only when `PASEO_NEXT_PROMPTS_API_BASE_URL` matches the configured endpoint. Local endpoints (`localhost`, `127.0.0.1`, `[::1]`) work without an API key.
- **Auto**: Uses Direct LLM API when a key is configured for the active endpoint (or the endpoint is local), and falls back to Local context otherwise.

The plugin never spawns background helper agents and never routes context to other Paseo providers.

Requires Paseo `>=0.16.0`. Settings are stored locally at `~/.paseo/next-prompts-config.json` (or `$PASEO_HOME/next-prompts-config.json`).

## Data and privacy

In the default **Local context** mode, all analysis runs locally on the daemon host and no chat text, tool details, or filenames are sent to external providers.

When you opt into **Direct LLM API** (or **Auto** with a configured endpoint), follow-up suggestion generation sends the following context in a tool-free request to your configured API endpoint only:

- Recent chat text (the latest user request, latest assistant reply, and short excerpts of up to two prior turns).
- Selected tool details (tool names used, pending todo items, unresolved failed shell command strings, and turn error or command-output excerpts).
- Workspace filenames (edited/written file paths from tool calls and modified or untracked filenames from `git status`).

In those same model modes, prompt optimization sends your draft text, a short excerpt of the latest assistant reply, and modified or untracked filenames from `git status` to your configured API endpoint only.

## Controls

- Per-session auto-suggest toggle inside the `Next` composer popover and Command Center (`Next Prompts: Toggle Auto-Suggest for Current Session`). Background subagents are skipped by default.
- Slash commands `/next` (generate or refresh suggestions) and `/enhance <draft>` (rewrite a rough prompt).
- **Next Prompts** settings screen to switch modes, pick display position, configure an optional Direct LLM API endpoint and presets, switch language (`Auto`, English, or Simplified Chinese), and test the endpoint connection.
