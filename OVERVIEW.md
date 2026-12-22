Next Prompts suggests clickable follow-up prompts after an agent finishes a turn and provides one-click prompt rewriting, without modifying `AGENTS.md` or replacing Paseo's native Markdown rendering.

## What it does

When an agent becomes idle with a reply, Next Prompts analyzes recent conversation context and surfaces follow-up suggestions in the composer popover (`Next`), the chat timeline, or both. Click a suggestion to fill or send it directly, or rewrite a rough draft in place from the popover or `/enhance`.

## Generation modes and setup

- **Local context (default)**: Generates rule-based suggestions offline on the daemon host with no API key, no background agent, and no external requests.
- **Paseo Provider (opt-in)**: Off by default; enable in **Next Prompts** settings to reuse your current chat's provider subscription (or a provider/model you explicitly pick) with no extra API key. Never falls back to another enabled provider, runs in an empty plugin workspace outside your repository, and auto-archives after a configurable idle timeout (default 3 minutes; `0` archives immediately after each turn).
- **Direct LLM API (opt-in)**: Calls an OpenAI-compatible `/chat/completions` endpoint you configure (OpenAI, DeepSeek, OpenRouter, custom HTTPS endpoints, or local Ollama). Remote endpoints require `https://` (plain `http://` is limited to `localhost`, `127.0.0.1`, and `[::1]`), redirects are rejected, and stored API keys are bound per endpoint. `OPENAI_API_KEY` is only used with `https://api.openai.com`, and `PASEO_NEXT_PROMPTS_API_KEY` only when `PASEO_NEXT_PROMPTS_API_BASE_URL` matches the configured endpoint.
- **Auto**: Uses Direct LLM API when configured for the active endpoint (or local loopback), and falls back to Local context otherwise.

Requires Paseo `>=0.16.0`. Settings are saved locally at `~/.paseo/next-prompts-config.json` (or `$PASEO_HOME/next-prompts-config.json`).

## Data, permissions, and privacy

- **Local context (default)**: Stays entirely on the daemon host and sends no conversation text, tool details, or filenames externally.
- **Paseo Provider (opt-in)**: Sends bounded conversation text only (latest user message, latest assistant reply, and short excerpts of up to two prior turns — or your draft plus latest reply excerpt when rewriting) to the source or explicitly selected provider. Tool outputs, shell errors, and `git status` are excluded. The helper runs in an empty plugin directory, but it inherits the selected provider's configured permissions; the no-tools instruction is prompt-based, not a hard sandbox.
- **Direct LLM API / Auto (when calling a model)**: Sends recent chat text, selected tool details (tool names, pending todos, unresolved failed commands, and error excerpts), and workspace filenames (edited paths and `git status` filenames) in a tool-free POST request only to your configured endpoint. Prompt rewriting sends your draft, a short excerpt of the latest assistant reply, and `git status` filenames to that endpoint.

## Controls

- Per-session auto-suggest toggle inside the `Next` popover and Command Center (`Next Prompts: Toggle Auto-Suggest for Current Session`); background subagents are skipped by default.
- Slash commands `/next` (generate or refresh suggestions) and `/enhance <draft>` (rewrite a rough prompt).
- **Next Prompts** settings screen for mode, display position, Paseo provider, helper idle auto-archive TTL, Direct LLM presets, language (`Auto`, English, Simplified Chinese), and connection testing.
