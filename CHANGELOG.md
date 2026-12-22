# Changelog

All notable changes to **paseo-next-prompts** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.1] - 2026-12-22

### Added
- Configurable helper idle auto-archive TTL (`helperIdleTtlMinutes`, range `0–120` minutes, default `3` minutes) in the **Next Prompts** settings UI (with quick presets `0 / 1 / 3 / 10 / 30` and custom input) and `~/.paseo/next-prompts-config.json`. Setting `0` archives and deletes the helper immediately after every turn; changing the TTL applies live to already-warm pooled helpers.
- Automatic orphan helper workspace sweeper (`sweepOrphanedHelperWorkspaces`) that detects and cleans up leftover `Next Prompts Helper` background workspaces (for example after a Paseo daemon restart, upgrade, or unexpected termination) while sparing active pooled helpers and user workspaces.
- Unit tests covering forced archiving when running-agent checks block cleanup, CLI fallback archiving, live TTL reconfiguration, immediate (`0`) eviction, and orphan sweeping.

### Changed
- Reduced default pooled helper idle TTL from `30` minutes to `3` minutes, and tagged helper workspaces with plugin metadata (`paseo-next-prompts-helper`) for reliable orphan detection.
- Made the `agent.turn.after` lifecycle hook fire-and-forget and raised the default helper run timeout from `35s` to `60s`, avoiding Paseo's `30s` hook RPC timeout errors on slower providers.
- Streamlined `OVERVIEW.md` and `OVERVIEW.zh-CN.md` to focus on user-facing behavior, setup, and data/privacy disclosures rather than internal helper implementation details.

### Fixed
- Fixed helper workspace leaks when a helper turn timed out or errored on Paseo `>=0.22.0`: retirement now calls `workspace.archive({ force: true })` (bypassing the running-agent archive warning block), falls back to interrupting/deleting the helper agent via `paseo delete` and retrying archive if needed, and falls back to `paseo workspace archive --force` on shutdown/IPC failures instead of silently swallowing archive errors.

## [0.1.0] - 2026-11-26

### Added
- Post-turn follow-up prompt suggestions displayed in the composer popover (`✨ Next`), chat timeline card, or both, with automatic top-suggestion prefill once the agent is truly idle with a reply.
- Three generation modes:
  - **Local Context Engine** (default, offline, 0ms, zero external requests)
  - **Paseo Provider** (opt-in isolated warm helper pool per `(provider, model)` with turn rotation, idle eviction, lowest thinking level selection, strict no-fallback provider locking, and `paseo delete` cleanup)
  - **Direct LLM API** (tool-free OpenAI-compatible `/chat/completions` with presets for OpenAI, DeepSeek, OpenRouter, and local Ollama) plus **Auto** mode
- One-click prompt optimizer (`✨ Optimize Current Input`, `/enhance <draft>`, Command Center) with instant **↩ Undo**.
- Per-session auto-suggest toggle switch in the popover header and Command Center, plus quick settings modal button (`⚙`).
- Full English and Simplified Chinese i18n with automatic Paseo client locale detection (`Auto`) and live switching.
- Security hardening: HTTPS required for remote Direct LLM endpoints (loopback HTTP only), HTTP redirects rejected, API keys bound per normalized endpoint URL, and `OPENAI_API_KEY` restricted strictly to `https://api.openai.com`.
- Bilingual `README.md` / `README.zh-CN.md`, `OVERVIEW.md` / `OVERVIEW.zh-CN.md`, plugin icon, screenshots, and unit test suite.
