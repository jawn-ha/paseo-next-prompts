import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import {
  HELPER_METADATA_KEY,
  buildHeuristicSuggestions,
  extractRelevantFiles,
  generateAndAppendNextPrompts,
  getHelperWorkdir,
  getPublicConfig,
  isLocalEndpoint,
  isOpenAiApiEndpoint,
  optimizeUserPrompt,
  runIsolatedPaseoHelper,
  savePublicConfig,
} from "../server/suggester";

type PaseoServerApi = PluginHandlerContext["paseo"];

let tmpHome: string;
let cliDeleteLogPath: string;
const origEnv = {
  PASEO_HOME: process.env.PASEO_HOME,
  PASEO_CLI: process.env.PASEO_CLI,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  PASEO_NEXT_PROMPTS_API_KEY: process.env.PASEO_NEXT_PROMPTS_API_KEY,
  PASEO_NEXT_PROMPTS_API_BASE_URL: process.env.PASEO_NEXT_PROMPTS_API_BASE_URL,
};

beforeEach(() => {
  tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "paseo-next-prompts-ut-"));
  process.env.PASEO_HOME = tmpHome;
  cliDeleteLogPath = path.join(tmpHome, "cli-calls.log");
  const fakeCliPath = path.join(tmpHome, "fake-paseo");
  fs.writeFileSync(
    fakeCliPath,
    `#!/bin/sh\necho "$*" >> "${cliDeleteLogPath}"\n`,
    { mode: 0o755 },
  );
  process.env.PASEO_CLI = fakeCliPath;
  delete process.env.OPENAI_API_KEY;
  delete process.env.PASEO_NEXT_PROMPTS_API_KEY;
  delete process.env.PASEO_NEXT_PROMPTS_API_BASE_URL;
});

afterEach(() => {
  for (const [k, v] of Object.entries(origEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  fs.rmSync(tmpHome, { recursive: true, force: true });
});

function createMockPaseo(options: {
  runImpl?: (prompt: string, opts?: unknown) => Promise<{ status: string; lastMessage?: string; error?: string }>;
  createAgentImpl?: (opts: Record<string, unknown>) => Promise<unknown>;
  archiveImpl?: () => Promise<{ requestId: string; workspaceId: string; archivedAt: string | null; error: string | null }>;
  sourceProvider?: string;
  sourceModel?: string;
  providers?: Array<{
    provider: string;
    enabled?: boolean;
    status?: string;
    modes?: Array<{ id: string }>;
    models?: Array<{ id: string; isDefault?: boolean; isSelectable?: boolean; thinkingOptions?: Array<{ id: string }> }>;
  }>;
}) {
  const workspaceCreateCalls: Array<Record<string, unknown>> = [];
  const agentCreateCalls: Array<Record<string, unknown>> = [];
  const workspaceArchiveCalls: number[] = [];
  const lifecycleOrder: string[] = [];
  const metadataUpdates: Array<Record<string, unknown>> = [];

  const runFn =
    options.runImpl ??
    (async () => ({
      status: "idle",
      lastMessage: JSON.stringify({
        suggestions: [
          { label: "Run tests", prompt: "Run the test suite to verify the fix.", reason: "Confirm no regressions" },
        ],
      }),
    }));

  const mockWorkspace = {
    id: "wks_helper_test",
    agents: {
      create: async (createOpts: Record<string, unknown>) => {
        agentCreateCalls.push(createOpts);
        if (options.createAgentImpl) {
          return options.createAgentImpl(createOpts);
        }
        return {
          id: "agent_helper_test",
          run: runFn,
        };
      },
    },
    archive: async () => {
      workspaceArchiveCalls.push(Date.now());
      lifecycleOrder.push("workspace.archive");
      if (options.archiveImpl) {
        return options.archiveImpl();
      }
      return { requestId: "req_1", workspaceId: "wks_helper_test", archivedAt: new Date().toISOString(), error: null };
    },
  };

  const sourceProvider = options.sourceProvider ?? "antigravity";
  const sourceModel = options.sourceModel ?? "gemini-4-neon";
  const providerEntries = options.providers ?? [
    {
      provider: sourceProvider,
      enabled: true,
      status: "ready",
      modes: [{ id: "default" }, { id: "plan" }],
      models: [
        {
          id: sourceModel,
          isDefault: true,
          isSelectable: true,
          thinkingOptions: [{ id: "low" }, { id: "high" }],
        },
      ],
    },
  ];

  const paseo = {
    workspaces: {
      create: async (wsOpts: Record<string, unknown>) => {
        workspaceCreateCalls.push(wsOpts);
        return mockWorkspace;
      },
    },
    providers: {
      snapshot: async () => ({ entries: providerEntries }),
      listModels: async (provider: string) => ({
        models: providerEntries.find((p) => p.provider === provider)?.models ?? [],
      }),
    },
    agents: {
      ref: (_agentId: string) => ({
        refresh: async () => ({
          agent: {
            id: "agent_source_1",
            status: "idle",
            activeTurn: null,
            pendingPermissions: [],
            provider: sourceProvider,
            model: sourceModel,
            workspaceId: "wks_source_1",
            cwd: tmpHome,
          },
          project: { projectKey: "prj_test" },
        }),
        setMetadata: async (patch: Record<string, unknown>) => {
          metadataUpdates.push(patch);
        },
        timeline: {
          refetch: async () => ({
            agent: {
              id: "agent_source_1",
              provider: sourceProvider,
              workspaceId: "wks_source_1",
              cwd: tmpHome,
            },
            entries: [
              { turnId: "t-1", item: { type: "user_message", text: "Fix the archive cleanup race." } },
              { turnId: "t-1", item: { type: "assistant_message", text: "Removed redundant autoArchive and verified logs." } },
            ],
          }),
          append: async () => ({ seq: 1, epoch: "e1" }),
        },
      }),
    },
  } as unknown as PaseoServerApi;

  return { paseo, workspaceCreateCalls, agentCreateCalls, workspaceArchiveCalls, lifecycleOrder, metadataUpdates };
}

describe("runIsolatedPaseoHelper lifecycle & cleanup", () => {
  it("archives workspace then hard-deletes helper and omits autoArchive on normal completion", async () => {
    const { paseo, workspaceCreateCalls, agentCreateCalls, workspaceArchiveCalls, lifecycleOrder } = createMockPaseo({
      runImpl: async () => ({ status: "idle", lastMessage: "OK reply" }),
    });
    const deletedIds: string[] = [];

    const text = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      modeId: "plan",
      thinkingOptionId: "low",
      projectId: "prj_test",
      systemPrompt: "System prompt",
      prompt: "User prompt",
      deleteHelper: async (id) => {
        lifecycleOrder.push(`deleteHelper:${id}`);
        deletedIds.push(id);
      },
    });

    assert.equal(text, "OK reply");
    assert.equal(workspaceCreateCalls.length, 1);
    assert.deepEqual(workspaceCreateCalls[0].source, {
      kind: "directory",
      path: getHelperWorkdir(),
      projectId: "prj_test",
    });
    assert.equal(workspaceCreateCalls[0].background, true);

    assert.equal(agentCreateCalls.length, 1);
    assert.equal("autoArchive" in agentCreateCalls[0], false);
    assert.equal(agentCreateCalls[0].autoArchive, undefined);
    assert.equal(agentCreateCalls[0].background, true);
    assert.deepEqual(agentCreateCalls[0].metadata, { [HELPER_METADATA_KEY]: true });

    assert.equal(workspaceArchiveCalls.length, 1);
    assert.deepEqual(deletedIds, ["agent_helper_test"]);
    assert.deepEqual(lifecycleOrder, ["workspace.archive", "deleteHelper:agent_helper_test"]);
  });

  it("archives workspace then hard-deletes helper and omits autoArchive when helper.run throws", async () => {
    const { paseo, agentCreateCalls, workspaceArchiveCalls, lifecycleOrder } = createMockPaseo({
      runImpl: async () => {
        throw new Error("Inference timed out");
      },
    });
    const deletedIds: string[] = [];

    await assert.rejects(
      () =>
        runIsolatedPaseoHelper({
          paseo,
          provider: "antigravity/gemini-4-neon",
          systemPrompt: "System prompt",
          prompt: "User prompt",
          deleteHelper: async (id) => {
            lifecycleOrder.push(`deleteHelper:${id}`);
            deletedIds.push(id);
          },
        }),
      /Inference timed out/,
    );

    assert.equal(agentCreateCalls.length, 1);
    assert.equal("autoArchive" in agentCreateCalls[0], false);
    assert.equal(workspaceArchiveCalls.length, 1);
    assert.deepEqual(deletedIds, ["agent_helper_test"]);
    assert.deepEqual(lifecycleOrder, ["workspace.archive", "deleteHelper:agent_helper_test"]);
  });

  it("archives workspace then hard-deletes helper when helper.run ends with non-idle status", async () => {
    const { paseo, agentCreateCalls, workspaceArchiveCalls, lifecycleOrder } = createMockPaseo({
      runImpl: async () => ({ status: "failed", error: "Provider aborted" }),
    });
    const deletedIds: string[] = [];

    await assert.rejects(
      () =>
        runIsolatedPaseoHelper({
          paseo,
          provider: "antigravity/gemini-4-neon",
          systemPrompt: "System prompt",
          prompt: "User prompt",
          deleteHelper: async (id) => {
            lifecycleOrder.push(`deleteHelper:${id}`);
            deletedIds.push(id);
          },
        }),
      /Provider aborted/,
    );

    assert.equal(agentCreateCalls.length, 1);
    assert.equal("autoArchive" in agentCreateCalls[0], false);
    assert.equal(workspaceArchiveCalls.length, 1);
    assert.deepEqual(deletedIds, ["agent_helper_test"]);
    assert.deepEqual(lifecycleOrder, ["workspace.archive", "deleteHelper:agent_helper_test"]);
  });

  it("archives workspace and skips deleteHelper when workspace.agents.create throws", async () => {
    const { paseo, agentCreateCalls, workspaceArchiveCalls } = createMockPaseo({
      createAgentImpl: async () => {
        throw new Error("Agent creation failed");
      },
    });
    const deletedIds: string[] = [];

    await assert.rejects(
      () =>
        runIsolatedPaseoHelper({
          paseo,
          provider: "antigravity/gemini-4-neon",
          systemPrompt: "System prompt",
          prompt: "User prompt",
          deleteHelper: async (id) => {
            deletedIds.push(id);
          },
        }),
      /Agent creation failed/,
    );

    assert.equal(agentCreateCalls.length, 1);
    assert.equal("autoArchive" in agentCreateCalls[0], false);
    assert.equal(workspaceArchiveCalls.length, 1);
    assert.deepEqual(deletedIds, []);
  });

  it("skips deleteHelper when workspace.archive returns an error", async () => {
    const { paseo, workspaceArchiveCalls } = createMockPaseo({
      runImpl: async () => ({ status: "idle", lastMessage: "OK reply" }),
      archiveImpl: async () => ({
        requestId: "req_1",
        workspaceId: "wks_helper_test",
        archivedAt: null,
        error: "Archive locked",
      }),
    });
    const deletedIds: string[] = [];

    const text = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "System prompt",
      prompt: "User prompt",
      deleteHelper: async (id) => {
        deletedIds.push(id);
      },
    });

    assert.equal(text, "OK reply");
    assert.equal(workspaceArchiveCalls.length, 1);
    assert.deepEqual(deletedIds, []);
  });

  it("does not fail helper result if deleteHelper throws", async () => {
    const { paseo, workspaceArchiveCalls } = createMockPaseo({
      runImpl: async () => ({ status: "idle", lastMessage: "OK reply" }),
    });

    const text = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "System prompt",
      prompt: "User prompt",
      deleteHelper: async () => {
        throw new Error("CLI unavailable");
      },
    });

    assert.equal(text, "OK reply");
    assert.equal(workspaceArchiveCalls.length, 1);
  });
});

describe("end-to-end paseo mode suggestion & optimize flows", () => {
  it("generateAndAppendNextPrompts succeeds, passes lowest thinking, omits autoArchive, and archives workspace", async () => {
    savePublicConfig({ mode: "paseo", paseoProvider: "same" });
    const { paseo, agentCreateCalls, workspaceArchiveCalls, metadataUpdates } = createMockPaseo({});

    const res = await generateAndAppendNextPrompts({
      paseo,
      agentId: "agent_source_1",
      turnId: "t-1",
      force: true,
    });

    assert.equal(res.ok, true);
    assert.equal(res.engine, "paseo");
    assert.equal(res.model, "antigravity/gemini-4-neon");
    assert.equal(res.count, 1);
    assert.equal(agentCreateCalls.length, 1);
    assert.equal("autoArchive" in agentCreateCalls[0], false);
    assert.equal((agentCreateCalls[0].config as Record<string, unknown>).thinkingOptionId, "low");
    assert.equal(workspaceArchiveCalls.length, 1);
    assert.equal(metadataUpdates.length, 1);
    assert.equal(
      fs.readFileSync(cliDeleteLogPath, "utf8").trim(),
      `--home ${tmpHome} delete agent_helper_test`,
    );
  });

  it("generateAndAppendNextPrompts still archives workspace and hard-deletes helper when helper.run throws", async () => {
    savePublicConfig({ mode: "paseo", paseoProvider: "same" });
    const { paseo, agentCreateCalls, workspaceArchiveCalls } = createMockPaseo({
      runImpl: async () => {
        throw new Error("Model stream error");
      },
    });

    const res = await generateAndAppendNextPrompts({
      paseo,
      agentId: "agent_source_1",
      turnId: "t-1",
      force: true,
    });

    assert.equal(res.ok, false);
    assert.equal(res.engine, "paseo");
    assert.match(res.error ?? "", /Model stream error/);
    assert.equal(agentCreateCalls.length, 1);
    assert.equal("autoArchive" in agentCreateCalls[0], false);
    assert.equal(workspaceArchiveCalls.length, 1);
    assert.equal(
      fs.readFileSync(cliDeleteLogPath, "utf8").trim(),
      `--home ${tmpHome} delete agent_helper_test`,
    );
  });

  it("optimizeUserPrompt archives workspace on both success and failure without autoArchive", async () => {
    savePublicConfig({ mode: "paseo", paseoProvider: "same" });

    const okMock = createMockPaseo({
      runImpl: async () => ({ status: "idle", lastMessage: "Optimized prompt text" }),
    });
    const okRes = await optimizeUserPrompt({
      paseo: okMock.paseo,
      agentId: "agent_source_1",
      draft: "fix bug",
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.optimized, "Optimized prompt text");
    assert.equal("autoArchive" in okMock.agentCreateCalls[0], false);
    assert.equal(okMock.workspaceArchiveCalls.length, 1);

    const errMock = createMockPaseo({
      runImpl: async () => {
        throw new Error("Optimize error");
      },
    });
    const errRes = await optimizeUserPrompt({
      paseo: errMock.paseo,
      agentId: "agent_source_1",
      draft: "fix bug",
    });
    assert.equal(errRes.ok, false);
    assert.match(errRes.error ?? "", /Optimize error/);
    assert.equal("autoArchive" in errMock.agentCreateCalls[0], false);
    assert.equal(errMock.workspaceArchiveCalls.length, 1);
  });
});

describe("credential binding & heuristic safety regressions", () => {
  it("binds API keys per endpoint and limits OPENAI_API_KEY to https://api.openai.com", () => {
    process.env.OPENAI_API_KEY = "sk-openai-daemon-9999";
    assert.equal(getPublicConfig().hasApiKey, true);
    assert.equal(isOpenAiApiEndpoint("https://api.openai.com/v1"), true);
    assert.equal(isOpenAiApiEndpoint("http://api.openai.com/v1"), false);
    assert.equal(isLocalEndpoint("http://[::1]:11434/v1"), true);

    const ds = savePublicConfig({ apiBaseUrl: "https://api.deepseek.com/v1" });
    assert.equal(ds.hasApiKey, false);
  });

  it("ignores domains and untracked directories in local heuristic suggestions", () => {
    const snap = {
      previousTurnsSummary: "",
      userText: "配置 Clash Verge 分流",
      assistantText:
        "已测试 `ip.3322.net` 和 `baidu.com`，配置文件 [config.yaml](file:///Users/zhj/config.yaml)。",
      pendingTodos: [],
      editedFiles: [],
      readFiles: [],
      failedCommands: [],
      unresolvedFailedCommand: null,
      toolNames: ["shell"],
      turnFailed: false,
      hadError: false,
      errorMessage: "",
      gitModifiedFiles: [],
      gitUntrackedFiles: ["draft_a0984777_folder/"],
      hasUncommittedChanges: true,
      resolvedCwd: tmpHome,
      resolvedProvider: "antigravity",
      resolvedWorkspaceId: "wks_1",
    };

    const files = extractRelevantFiles(snap);
    assert.equal(files.allRelevantFiles.includes("ip.3322.net"), false);
    assert.equal(files.allRelevantFiles.includes("baidu.com"), false);
    assert.equal(files.allRelevantFiles.includes("draft_a0984777_folder"), false);
    assert.equal(files.mentionedConfigFiles.includes("config.yaml"), true);

    const res = buildHeuristicSuggestions(snap, "zh", 3);
    assert.equal(res.highConfidence, false);
    for (const s of res.suggestions) {
      assert.equal(/ip\.3322\.net|baidu\.com|draft_a0984777_folder/.test(s.prompt), false);
    }
  });
});
