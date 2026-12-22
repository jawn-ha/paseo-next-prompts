Next Prompts 在 Agent 完成一轮回复后自动推荐可点击的下一步提示词，并提供一键提示词优化功能，无需修改 `AGENTS.md`，也不会替换 Paseo 原生 Markdown 渲染。

## 工作原理

当任意 Agent 回合结束且进入空闲状态并产出回复后，插件会读取近期对话回合、部分工具调用详情以及当前工作区 `git status`，并将下一步建议展示在输入框气泡（`Next`）、时间线卡片或两者中。点击建议可直接填入输入框或发送；也可通过弹窗或 `/enhance` 命令原地优化草稿提示词。

## 生成模式与配置

- **本地上下文模式（默认）**：仅在守护进程本机运行规则分析，无需 API Key，不创建后台辅助 Agent，也不发起任何外部网络请求。
- **复用 Paseo 订阅（可选 · 中立目录隔离）**：默认关闭，仅在 **Next Prompts** 设置页主动选择后启用，免额外 API Key。严格使用当前会话的源 Provider 或你明确指定的 Provider/模型，绝不静默回退给其他已启用的 Provider；会自动选择该模型支持的最低思考档位以加速，在隔离空白后台工作区（Paseo `>=0.20` 优先使用不挂载任何业务项目的托管空目录，旧版本自动回退至 `~/.paseo/plugin-data/paseo-next-prompts/helper-workdir`，不进入你的代码仓库）按 `(provider, model)` 复用温热辅助会话并按轮次上限或可配置空闲超时（默认 3 分钟，可设为 `0` 用完即删）自动清理；超时/异常或重启后会自动强制归档孤儿工作区，并调用本机 `paseo delete` CLI 清理辅助会话记录，不在已归档列表中残留卡片。
- **LLM API 直连模式**：仅向你明确配置的 OpenAI 兼容接口（OpenAI、DeepSeek、OpenRouter、自定义端点或本地 Ollama）发起无工具 `/chat/completions` POST 请求。远程端点强制要求 `https://`，仅本机回环地址（`localhost`、`127.0.0.1`、`[::1]`）允许明文 `http://`；建议生成与提示词优化两次请求均显式拒绝 HTTP 重定向。每个已保存的 API Key 均与归一化后的端点 URL 严格绑定；守护进程环境变量 `OPENAI_API_KEY` 仅用于 `https://api.openai.com`，`PASEO_NEXT_PROMPTS_API_KEY` 仅在 `PASEO_NEXT_PROMPTS_API_BASE_URL` 与当前配置端点一致时生效。本机回环端点无需 API Key 即可使用。
- **自动模式**：当前端点已配置 Key 或为本机回环端点时优先使用 LLM API 直连，否则自动回退至本地上下文模式。

需要 Paseo `>=0.16.0`。插件配置保存在本机 `~/.paseo/next-prompts-config.json`（或 `$PASEO_HOME/next-prompts-config.json`）。

## 数据、权限与隐私

- **本地上下文模式（默认）**：全部在守护进程本机运行，不向任何外部服务商发送对话文本、工具详情或文件名。
- **复用 Paseo 订阅（可选）**：仅向源 Provider 或你明确指定的 Provider 发送有界纯对话文本（最近一轮用户输入、最新助手回复及最多前两轮简短摘录；提示词优化仅发送草稿与最近一条助手回复摘录），不发送工具输出、终端报错或 `git status`。尽管辅助会话运行在空白插件数据目录中，但它仍继承所选 Provider 已配置的权限；“不要使用工具”属于系统提示词约束，并非硬沙箱。
- **LLM API 直连 / 自动模式（触发模型调用时）**：通过无工具 POST 请求仅向你配置的接口端点发送近期对话文本、部分工具调用详情（工具名、未完成待办、未解决失败命令字符串及报错摘录）以及工作区文件名（编辑/写入路径与 `git status` 变更文件名）。提示词优化仅向同一端点发送输入框草稿、最近一条助手回复摘录及 `git status` 文件名。

## 控制与入口

- 在输入框旁的 `Next` 弹窗顶部或 Command Center（`Next Prompts: 切换当前会话自动推荐`）可单独开启/暂停当前会话的自动推荐（默认跳过后台子 Agent）。
- 斜杠命令 `/next` 手动生成或刷新建议，`/enhance <草稿>` 优化草稿提示词。
- 在 **Next Prompts** 设置页切换生成模式、展示位置、选择可选的 Paseo Provider 或直连 LLM 接口预设、切换界面与输出语言（自动 / 中文 / English），并测试接口连通性。
