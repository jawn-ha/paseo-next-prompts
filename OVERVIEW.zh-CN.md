Next Prompts 在 Agent 完成一轮回复后自动推荐可点击的下一步提示词，并提供一键提示词优化功能，无需修改 `AGENTS.md`，也不会替换 Paseo 原生 Markdown 渲染。

## 功能概览

当 Agent 完成回复并进入空闲状态后，Next Prompts 会结合近期对话上下文，在输入框气泡（`Next`）、时间线卡片或两者中展示下一步建议。点击即可填入输入框或直接发送；也可以在气泡弹窗或通过 `/enhance` 原地优化草稿提示词。

## 生成模式与配置

- **本地上下文模式（默认）**：完全在守护进程本机离线运行，无需 API Key，不启动后台 Agent，也不发起任何外部网络请求。
- **复用 Paseo 订阅（可选）**：默认关闭，在 **Next Prompts** 设置页主动开启后即可免额外 API Key 复用当前会话或你明确指定的 Provider/模型。绝不静默回退至其他已启用 Provider，运行在代码仓库之外的空白插件工作区，并按可配置的空闲超时自动归档清理（默认 3 分钟，设为 `0` 即每轮用完立即归档）。
- **LLM API 直连模式（可选）**：仅向你明确配置的 OpenAI 兼容 `/chat/completions` 端点（OpenAI、DeepSeek、OpenRouter、自定义 HTTPS 端点或本地 Ollama）发起无工具请求。远程端点强制 `https://`（仅 `localhost`、`127.0.0.1`、`[::1]` 允许明文 `http://`），拒绝 HTTP 重定向，API Key 按端点独立绑定；`OPENAI_API_KEY` 仅用于 `https://api.openai.com`，`PASEO_NEXT_PROMPTS_API_KEY` 仅在 `PASEO_NEXT_PROMPTS_API_BASE_URL` 匹配当前端点时生效。
- **自动模式**：当前端点已配置 Key 或为本机回环端点时优先直连 LLM，否则自动回退至本地上下文模式。

需要 Paseo `>=0.16.0`。插件配置保存在本机 `~/.paseo/next-prompts-config.json`（或 `$PASEO_HOME/next-prompts-config.json`）。

## 数据、权限与隐私

- **本地上下文模式（默认）**：全部在守护进程本机运行，不向任何外部服务商发送对话文本、工具详情或文件名。
- **复用 Paseo 订阅（可选）**：仅向源 Provider 或你显式选择的 Provider 发送有界纯对话文本（最近一轮用户输入、最新助手回复及最多前两轮简短摘录；优化提示词时仅发送草稿与最近一条助手回复摘录），不发送工具输出、终端报错或 `git status`。尽管辅助会话运行在空白插件目录中，它仍继承所选 Provider 已配置的权限；“不使用工具”属于提示词约束，并非硬沙箱。
- **LLM API 直连 / 自动模式（触发模型调用时）**：通过无工具 POST 请求仅向你配置的端点发送近期对话文本、部分工具调用详情（工具名、未完成待办、未解决失败命令及报错摘录）与工作区文件名（编辑路径与 `git status` 文件名）；提示词优化仅向同一端点发送草稿、最新助手回复摘录与 `git status` 文件名。

## 控制与入口

- 在输入框旁的 `Next` 弹窗顶部或 Command Center（`Next Prompts: 切换当前会话自动推荐`）可单独开启/暂停当前会话的自动推荐（默认跳过后台子 Agent）。
- 斜杠命令 `/next` 手动生成或刷新建议，`/enhance <草稿>` 优化草稿提示词。
- 在 **Next Prompts** 设置页可配置生成模式、展示位置、Paseo Provider、辅助会话空闲自动归档时间、直连 LLM 预设、语言（自动 / 中文 / English）并测试接口连通性。
