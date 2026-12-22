import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import {
  DEFAULT_HELPER_IDLE_TTL_MINUTES,
  DEFAULT_HELPER_IDLE_TTL_MS,
  DEFAULT_HELPER_MAX_TURNS,
  HELPER_METADATA_KEY,
  buildHeuristicSuggestions,
  disposeHelperPool,
  extractRelevantFiles,
  generateAndAppendNextPrompts,
  getHelperPoolStats,
  getHelperWorkdir,
  getPublicConfig,
  isHelperWorkspace,
  isLocalEndpoint,
  isOpenAiApiEndpoint,
  normalizeApiBaseUrl,
  optimizeUserPrompt,
  runIsolatedPaseoHelper,
  savePublicConfig,
  sweepOrphanedHelperWorkspaces,
  testLlmConnection,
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

afterEach(async () => {
  await disposeHelperPool();
  for (const [k, v] of Object.entries(origEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  fs.rmSync(tmpHome, { recursive: true, force: true });
});

function createMockPaseo(options: {
  runImpl?: (
    prompt: string,
    opts?: unknown,
    agentId?: string,
  ) => Promise<{ status: string; lastMessage?: string; error?: string }>;
  createWorkspaceImpl?: (wsOpts: Record<string, unknown>) => Promise<void> | void;
  createAgentImpl?: (opts: Record<string, unknown>, seq: number) => Promise<unknown>;
  archiveImpl?: (
    workspaceId: string,
    opts?: { force?: boolean } | string,
  ) => Promise<{ requestId: string; workspaceId: string; archivedAt: string | null; error: string | null }>;
  listedWorkspaces?: Array<Record<string, unknown>>;
  listedAgentsByWorkspace?: Record<string, Array<Record<string, unknown>>>;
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
  const workspaceArchiveCalls: string[] = [];
  const workspaceArchiveArgs: Array<{ workspaceId: string; opts?: { force?: boolean } | string }> = [];
  const runCalls: Array<{ agentId: string; prompt: string }> = [];
  const lifecycleOrder: string[] = [];
  const metadataUpdates: Array<Record<string, unknown>> = [];
  let wsSeq = 0;
  let agentSeq = 0;

  const defaultRun = async () => ({
    status: "idle",
    lastMessage: JSON.stringify({
      suggestions: [
        { label: "Run tests", prompt: "Run the test suite to verify the fix.", reason: "Confirm no regressions" },
      ],
    }),
  });

  const makeArchiveFn = (wsId: string) => async (archiveOpts?: { force?: boolean } | string) => {
    workspaceArchiveCalls.push(wsId);
    workspaceArchiveArgs.push({ workspaceId: wsId, opts: archiveOpts });
    lifecycleOrder.push(
      archiveOpts && typeof archiveOpts === "object" && archiveOpts.force
        ? `workspace.archive(force):${wsId}`
        : `workspace.archive:${wsId}`,
    );
    if (options.archiveImpl) {
      return options.archiveImpl(wsId, archiveOpts);
    }
    return { requestId: `req_${wsId}`, workspaceId: wsId, archivedAt: new Date().toISOString(), error: null };
  };

  const makeMockWorkspace = () => {
    wsSeq += 1;
    const wsId = wsSeq === 1 ? "wks_helper_test" : `wks_helper_test_${wsSeq}`;
    return {
      id: wsId,
      agents: {
        create: async (createOpts: Record<string, unknown>) => {
          agentSeq += 1;
          const seq = agentSeq;
          const agentId = seq === 1 ? "agent_helper_test" : `agent_helper_test_${seq}`;
          agentCreateCalls.push(createOpts);
          if (options.createAgentImpl) {
            return options.createAgentImpl(createOpts, seq);
          }
          return {
            id: agentId,
            run: async (prompt: string, runOpts?: unknown) => {
              runCalls.push({ agentId, prompt });
              if (options.runImpl) {
                return options.runImpl(prompt, runOpts, agentId);
              }
              return defaultRun();
            },
          };
        },
      },
      archive: makeArchiveFn(wsId),
    };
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
        if (options.createWorkspaceImpl) {
          await options.createWorkspaceImpl(wsOpts);
        }
        return makeMockWorkspace();
      },
      list: async () => ({
        entries: options.listedWorkspaces ?? [],
        pageInfo: { hasMore: false, nextCursor: null },
      }),
      ref: (wsId: string) => ({
        id: wsId,
        archive: makeArchiveFn(wsId),
      }),
    },
    providers: {
      snapshot: async () => ({ entries: providerEntries }),
      listModels: async (provider: string) => ({
        models: providerEntries.find((p) => p.provider === provider)?.models ?? [],
      }),
    },
    agents: {
      list: async (opts?: { filter?: { workspaceId?: string } }) => {
        const targetWs = opts?.filter?.workspaceId;
        const entries = targetWs
          ? (options.listedAgentsByWorkspace?.[targetWs] ?? [])
          : Object.values(options.listedAgentsByWorkspace ?? {}).flat();
        return {
          entries,
          pageInfo: { hasMore: false, nextCursor: null },
        };
      },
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

  return {
    paseo,
    workspaceCreateCalls,
    agentCreateCalls,
    workspaceArchiveCalls,
    workspaceArchiveArgs,
    runCalls,
    lifecycleOrder,
    metadataUpdates,
  };
}

describe("runIsolatedPaseoHelper pooled lifecycle & cleanup", () => {
  it("exposes sensible default rotation and 3-minute idle TTL constants", () => {
    assert.equal(DEFAULT_HELPER_MAX_TURNS >= 15 && DEFAULT_HELPER_MAX_TURNS <= 20, true);
    assert.equal(DEFAULT_HELPER_IDLE_TTL_MINUTES, 3);
    assert.equal(DEFAULT_HELPER_IDLE_TTL_MS, 3 * 60 * 1000);
    assert.equal(getPublicConfig().helperIdleTtlMinutes, 3);
  });

  it("persists and clamps helperIdleTtlMinutes config and applies live TTL updates", async () => {
    assert.equal(savePublicConfig({ helperIdleTtlMinutes: 10 }).helperIdleTtlMinutes, 10);
    assert.equal(getPublicConfig().helperIdleTtlMinutes, 10);
    assert.equal(savePublicConfig({ helperIdleTtlMinutes: 0 }).helperIdleTtlMinutes, 0);
    assert.equal(savePublicConfig({ helperIdleTtlMinutes: 999 }).helperIdleTtlMinutes, 120);

    // Changing TTL to 0 retires an already-warm idle helper promptly
    const { paseo, workspaceArchiveCalls } = createMockPaseo({
      runImpl: async () => ({ status: "idle", lastMessage: "ok" }),
    });
    const deletedIds: string[] = [];
    await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "Warm",
      idleTtlMs: 60_000,
      deleteHelper: async (id) => {
        deletedIds.push(id);
      },
    });
    assert.equal(workspaceArchiveCalls.length, 0);

    savePublicConfig({ helperIdleTtlMinutes: 0 });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(workspaceArchiveCalls.length, 1);
    assert.deepEqual(deletedIds, ["agent_helper_test"]);
  });

  it("reuses one warm helper per (provider, model) in a projectless managed directory and disposes cleanly", async () => {
    let callIdx = 0;
    const { paseo, workspaceCreateCalls, agentCreateCalls, workspaceArchiveCalls, runCalls, lifecycleOrder } = createMockPaseo({
      runImpl: async () => {
        callIdx += 1;
        return { status: "idle", lastMessage: `OK reply ${callIdx}` };
      },
    });
    const deletedIds: string[] = [];

    const deleteHelper = async (id: string) => {
      lifecycleOrder.push(`deleteHelper:${id}`);
      deletedIds.push(id);
    };

    const first = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      modeId: "plan",
      thinkingOptionId: "low",
      projectId: "prj_test",
      systemPrompt: "Task A instructions",
      prompt: "User prompt A",
      deleteHelper,
    });
    const second = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      modeId: "plan",
      thinkingOptionId: "low",
      projectId: "prj_other",
      systemPrompt: "Task B instructions",
      prompt: "User prompt B",
      deleteHelper,
    });

    assert.equal(first, "OK reply 1");
    assert.equal(second, "OK reply 2");
    assert.equal(workspaceCreateCalls.length, 1);
    assert.deepEqual(workspaceCreateCalls[0].source, {
      kind: "managed_directory",
    });
    assert.equal(workspaceCreateCalls[0].background, true);
    assert.deepEqual(workspaceCreateCalls[0].metadata, { [HELPER_METADATA_KEY]: true });

    assert.equal(agentCreateCalls.length, 1);
    assert.equal("autoArchive" in agentCreateCalls[0], false);
    assert.equal(agentCreateCalls[0].background, true);
    assert.deepEqual(agentCreateCalls[0].metadata, { [HELPER_METADATA_KEY]: true });

    assert.equal(runCalls.length, 2);
    assert.equal(runCalls[0].agentId, "agent_helper_test");
    assert.equal(runCalls[1].agentId, "agent_helper_test");
    assert.match(runCalls[0].prompt, /Task A instructions/);
    assert.match(runCalls[1].prompt, /Task B instructions/);

    // Still warm in pool before TTL / maxTurns / dispose
    assert.equal(workspaceArchiveCalls.length, 0);
    assert.deepEqual(deletedIds, []);
    assert.equal(getHelperPoolStats()[0]?.turnCount, 2);

    await disposeHelperPool();
    assert.equal(workspaceArchiveCalls.length, 1);
    assert.deepEqual(deletedIds, ["agent_helper_test"]);
    assert.deepEqual(lifecycleOrder, ["workspace.archive(force):wks_helper_test", "deleteHelper:agent_helper_test"]);
    assert.equal(getHelperPoolStats().length, 0);
  });

  it("falls back to neutral plugin directory when managed_directory is unsupported on older Paseo daemons", async () => {
    const { paseo, workspaceCreateCalls } = createMockPaseo({
      createWorkspaceImpl: (wsOpts) => {
        const source = wsOpts.source as Record<string, unknown>;
        if (source?.kind === "managed_directory") {
          throw new Error("Unsupported source kind: managed_directory");
        }
      },
      runImpl: async () => ({ status: "idle", lastMessage: "fallback ok" }),
    });

    const out = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      projectId: "prj_legacy",
      systemPrompt: "Sys",
      prompt: "P",
      idleTtlMs: 0,
      deleteHelper: async () => {},
    });

    assert.equal(out, "fallback ok");
    assert.equal(workspaceCreateCalls.length, 2);
    assert.deepEqual(workspaceCreateCalls[0].source, { kind: "managed_directory" });
    assert.deepEqual(workspaceCreateCalls[1].source, {
      kind: "directory",
      path: getHelperWorkdir(),
      projectId: "prj_legacy",
    });
  });

  it("retires immediately after each turn when idleTtlMs is 0", async () => {
    const { paseo, workspaceCreateCalls, workspaceArchiveCalls, lifecycleOrder } = createMockPaseo({
      runImpl: async () => ({ status: "idle", lastMessage: "immediate ok" }),
    });
    const deletedIds: string[] = [];

    const out = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "Turn 1",
      idleTtlMs: 0,
      deleteHelper: async (id) => {
        lifecycleOrder.push(`deleteHelper:${id}`);
        deletedIds.push(id);
      },
    });

    assert.equal(out, "immediate ok");
    assert.equal(workspaceCreateCalls.length, 1);
    assert.equal(workspaceArchiveCalls.length, 1);
    assert.deepEqual(deletedIds, ["agent_helper_test"]);
    assert.equal(getHelperPoolStats().length, 0);
  });

  it("maintains separate pooled helpers for different (provider, model) keys", async () => {
    const { paseo, workspaceCreateCalls, agentCreateCalls, runCalls } = createMockPaseo({
      runImpl: async (_p, _o, agentId) => ({ status: "idle", lastMessage: `reply from ${agentId}` }),
    });

    const r1 = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "P1",
      deleteHelper: async () => {},
    });
    const r2 = await runIsolatedPaseoHelper({
      paseo,
      provider: "codex/gpt-5.4-mini",
      systemPrompt: "Sys",
      prompt: "P2",
      deleteHelper: async () => {},
    });
    const r3 = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "P3",
      deleteHelper: async () => {},
    });

    assert.equal(workspaceCreateCalls.length, 2);
    assert.equal(agentCreateCalls.length, 2);
    assert.equal(r1, "reply from agent_helper_test");
    assert.equal(r2, "reply from agent_helper_test_2");
    assert.equal(r3, "reply from agent_helper_test");
    assert.equal(runCalls.length, 3);
  });

  it("rotates (archives + deletes) helper automatically when maxTurns is reached", async () => {
    const { paseo, workspaceCreateCalls, agentCreateCalls, workspaceArchiveCalls, lifecycleOrder } = createMockPaseo({
      runImpl: async (_p, _o, agentId) => ({ status: "idle", lastMessage: `ok:${agentId}` }),
    });
    const deletedIds: string[] = [];
    const deleteHelper = async (id: string) => {
      lifecycleOrder.push(`deleteHelper:${id}`);
      deletedIds.push(id);
    };

    const r1 = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "Turn 1",
      maxTurns: 2,
      deleteHelper,
    });
    assert.equal(r1, "ok:agent_helper_test");
    assert.equal(workspaceArchiveCalls.length, 0);

    const r2 = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "Turn 2",
      maxTurns: 2,
      deleteHelper,
    });
    assert.equal(r2, "ok:agent_helper_test");
    assert.equal(workspaceArchiveCalls.length, 1);
    assert.deepEqual(deletedIds, ["agent_helper_test"]);

    const r3 = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "Turn 3",
      maxTurns: 2,
      deleteHelper,
    });
    assert.equal(r3, "ok:agent_helper_test_2");
    assert.equal(workspaceCreateCalls.length, 2);
    assert.equal(agentCreateCalls.length, 2);
  });

  it("evicts idle helper after idleTtlMs and resets TTL on activity", async () => {
    const { paseo, workspaceCreateCalls, workspaceArchiveCalls, lifecycleOrder } = createMockPaseo({
      runImpl: async (_p, _o, agentId) => ({ status: "idle", lastMessage: `ok:${agentId}` }),
    });
    const deletedIds: string[] = [];
    const deleteHelper = async (id: string) => {
      lifecycleOrder.push(`deleteHelper:${id}`);
      deletedIds.push(id);
    };

    await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "First",
      idleTtlMs: 60,
      deleteHelper,
    });

    // Wait 30ms (< 60ms TTL) and touch again — should reuse and extend TTL
    await new Promise((r) => setTimeout(r, 30));
    await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "Refresh",
      idleTtlMs: 60,
      deleteHelper,
    });
    assert.equal(workspaceCreateCalls.length, 1);
    assert.equal(workspaceArchiveCalls.length, 0);

    // Wait past 60ms TTL — should auto-archive and hard-delete
    await new Promise((r) => setTimeout(r, 110));
    assert.equal(workspaceArchiveCalls.length, 1);
    assert.deepEqual(deletedIds, ["agent_helper_test"]);
    assert.deepEqual(lifecycleOrder, ["workspace.archive:wks_helper_test", "deleteHelper:agent_helper_test"]);

    // Subsequent call rebuilds a fresh helper
    const r3 = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "After TTL",
      idleTtlMs: 60,
      deleteHelper,
    });
    assert.equal(r3, "ok:agent_helper_test_2");
    assert.equal(workspaceCreateCalls.length, 2);
  });

  it("serializes concurrent requests on the same pool key without overlapping runs", async () => {
    let activeRuns = 0;
    let maxConcurrentRuns = 0;
    const events: string[] = [];

    const { paseo, workspaceCreateCalls, agentCreateCalls } = createMockPaseo({
      runImpl: async (prompt) => {
        activeRuns += 1;
        maxConcurrentRuns = Math.max(maxConcurrentRuns, activeRuns);
        const tag = prompt.includes("REQ-1") ? "REQ-1" : "REQ-2";
        events.push(`start:${tag}`);
        await new Promise((r) => setTimeout(r, 35));
        events.push(`end:${tag}`);
        activeRuns -= 1;
        return { status: "idle", lastMessage: `done:${tag}` };
      },
    });

    const [r1, r2] = await Promise.all([
      runIsolatedPaseoHelper({
        paseo,
        provider: "antigravity/gemini-4-neon",
        systemPrompt: "Sys",
        prompt: "REQ-1",
        deleteHelper: async () => {},
      }),
      runIsolatedPaseoHelper({
        paseo,
        provider: "antigravity/gemini-4-neon",
        systemPrompt: "Sys",
        prompt: "REQ-2",
        deleteHelper: async () => {},
      }),
    ]);

    assert.equal(r1, "done:REQ-1");
    assert.equal(r2, "done:REQ-2");
    assert.equal(maxConcurrentRuns, 1);
    assert.deepEqual(events, ["start:REQ-1", "end:REQ-1", "start:REQ-2", "end:REQ-2"]);
    assert.equal(workspaceCreateCalls.length, 1);
    assert.equal(agentCreateCalls.length, 1);
  });

  it("automatically retires and rebuilds once when a reused helper fails", async () => {
    let attempts = 0;
    const { paseo, workspaceCreateCalls, agentCreateCalls, workspaceArchiveCalls, lifecycleOrder } = createMockPaseo({
      runImpl: async (_p, _o, agentId) => {
        attempts += 1;
        if (attempts === 1) return { status: "idle", lastMessage: "warm ok" };
        if (attempts === 2) throw new Error("ACP process exited unexpectedly");
        return { status: "idle", lastMessage: `recovered on ${agentId}` };
      },
    });
    const deletedIds: string[] = [];
    const deleteHelper = async (id: string) => {
      lifecycleOrder.push(`deleteHelper:${id}`);
      deletedIds.push(id);
    };

    const r1 = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "Turn 1",
      deleteHelper,
    });
    assert.equal(r1, "warm ok");

    const r2 = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "Turn 2",
      deleteHelper,
    });
    assert.equal(r2, "recovered on agent_helper_test_2");
    assert.equal(workspaceCreateCalls.length, 2);
    assert.equal(agentCreateCalls.length, 2);
    assert.equal(workspaceArchiveCalls.length, 1);
    assert.deepEqual(deletedIds, ["agent_helper_test"]);
    assert.deepEqual(lifecycleOrder, ["workspace.archive(force):wks_helper_test", "deleteHelper:agent_helper_test"]);
  });

  it("retires fresh helper immediately with force archive when helper.run throws (e.g. running-agent timeout)", async () => {
    const { paseo, agentCreateCalls, workspaceArchiveCalls, workspaceArchiveArgs, lifecycleOrder } = createMockPaseo({
      runImpl: async () => {
        throw new Error("Inference timed out");
      },
      archiveImpl: async (wsId, opts) => {
        const isForce = Boolean(opts && typeof opts === "object" && opts.force);
        if (!isForce) {
          return { requestId: "req_blocked", workspaceId: wsId, archivedAt: null, error: "Blocked: running agent" };
        }
        return { requestId: "req_ok", workspaceId: wsId, archivedAt: new Date().toISOString(), error: null };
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
    assert.deepEqual(workspaceArchiveArgs[0]?.opts, { force: true });
    assert.deepEqual(deletedIds, ["agent_helper_test"]);
    assert.deepEqual(lifecycleOrder, ["workspace.archive(force):wks_helper_test", "deleteHelper:agent_helper_test"]);
  });

  it("interrupts/deletes helper and falls back to plain archive + CLI archive when SDK force-archive fails", async () => {
    let agentDeleted = false;
    const { paseo, lifecycleOrder } = createMockPaseo({
      runImpl: async () => {
        throw new Error("Timed out waiting for turn");
      },
      archiveImpl: async (wsId, opts) => {
        if (opts && typeof opts === "object" && opts.force) {
          throw new Error("Invalid requestId: expected string");
        }
        if (!agentDeleted) {
          return { requestId: "req_blocked", workspaceId: wsId, archivedAt: null, error: "Blocked: running agent" };
        }
        return { requestId: "req_ok", workspaceId: wsId, archivedAt: new Date().toISOString(), error: null };
      },
    });

    await assert.rejects(
      () =>
        runIsolatedPaseoHelper({
          paseo,
          provider: "codex/gpt-5.4-mini",
          systemPrompt: "System prompt",
          prompt: "User prompt",
          deleteHelper: async (id) => {
            agentDeleted = true;
            lifecycleOrder.push(`deleteHelper:${id}`);
          },
          archiveWorkspace: async (wsId) => {
            lifecycleOrder.push(`cliArchive:${wsId}`);
          },
        }),
      /Timed out waiting for turn/,
    );

    assert.deepEqual(lifecycleOrder, [
      "workspace.archive(force):wks_helper_test",
      "deleteHelper:agent_helper_test",
      "workspace.archive:wks_helper_test",
    ]);

    // When both SDK archive attempts fail, CLI force-archive fallback runs
    const cliArchived: string[] = [];
    const mock2 = createMockPaseo({
      runImpl: async () => {
        throw new Error("Timed out");
      },
      archiveImpl: async (wsId) => ({
        requestId: "req_fail",
        workspaceId: wsId,
        archivedAt: null,
        error: "Websocket closing",
      }),
    });
    await assert.rejects(
      () =>
        runIsolatedPaseoHelper({
          paseo: mock2.paseo,
          provider: "codex/gpt-5.4-mini",
          systemPrompt: "Sys",
          prompt: "P",
          deleteHelper: async () => {},
          archiveWorkspace: async (wsId) => {
            cliArchived.push(wsId);
          },
        }),
      /Timed out/,
    );
    assert.deepEqual(cliArchived, ["wks_helper_test"]);
  });

  it("retires helper when helper.run ends with non-idle status", async () => {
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
    assert.deepEqual(lifecycleOrder, ["workspace.archive(force):wks_helper_test", "deleteHelper:agent_helper_test"]);
  });

  it("sweeps orphaned helper workspaces while sparing active pooled helpers and user workspaces", async () => {
    const oldTime = new Date(Date.now() - 60_000).toISOString();
    const mock = createMockPaseo({
      runImpl: async () => ({ status: "idle", lastMessage: "warm ok" }),
      listedWorkspaces: [
        {
          id: "wks_helper_test",
          background: true,
          title: "Next Prompts Helper",
          metadata: { [HELPER_METADATA_KEY]: true },
          createdAt: oldTime,
        },
        {
          id: "wks_orphan_meta",
          background: true,
          title: "Next Prompts Helper",
          metadata: { [HELPER_METADATA_KEY]: true },
          createdAt: oldTime,
        },
        {
          id: "wks_orphan_legacy_dir",
          background: true,
          title: "Next Prompts Helper",
          workspaceDirectory: getHelperWorkdir(),
          createdAt: oldTime,
        },
        {
          id: "wks_user_repo",
          background: false,
          title: "My App Repo",
          workspaceDirectory: "/tmp/my-app",
          createdAt: oldTime,
        },
      ],
      listedAgentsByWorkspace: {
        wks_orphan_meta: [
          {
            id: "agent_orphan_1",
            workspaceId: "wks_orphan_meta",
            background: true,
            title: "Next Prompts Helper",
            metadata: { [HELPER_METADATA_KEY]: true },
          },
        ],
        wks_orphan_legacy_dir: [
          {
            id: "agent_orphan_2",
            workspaceId: "wks_orphan_legacy_dir",
            background: true,
            title: "Next Prompts Helper",
            cwd: getHelperWorkdir(),
          },
        ],
      },
    });

    // Warm up wks_helper_test so it is tracked as active
    await runIsolatedPaseoHelper({
      paseo: mock.paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "Sys",
      prompt: "Warm",
      idleTtlMs: 60_000,
      deleteHelper: async () => {},
    });

    assert.equal(isHelperWorkspace({ metadata: { [HELPER_METADATA_KEY]: true } }), true);
    assert.equal(isHelperWorkspace({ workspaceDirectory: getHelperWorkdir() }), true);
    assert.equal(isHelperWorkspace({ background: true, title: "Next Prompts Helper" }), true);
    assert.equal(isHelperWorkspace({ background: false, title: "My App Repo" }), false);

    const deletedOrphans: string[] = [];
    const cleaned = await sweepOrphanedHelperWorkspaces(mock.paseo, {
      force: true,
      minAgeMs: 0,
      deleteHelper: async (id) => {
        deletedOrphans.push(id);
      },
    });

    assert.equal(cleaned, 2);
    assert.deepEqual(mock.workspaceArchiveCalls, ["wks_orphan_meta", "wks_orphan_legacy_dir"]);
    assert.deepEqual(deletedOrphans, ["agent_orphan_1", "agent_orphan_2"]);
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
      archiveImpl: async (wsId) => ({
        requestId: "req_1",
        workspaceId: wsId,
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
      maxTurns: 1,
      deleteHelper: async (id) => {
        deletedIds.push(id);
      },
    });

    assert.equal(text, "OK reply");
    assert.equal(workspaceArchiveCalls.length, 2);
    assert.deepEqual(deletedIds, []);
  });

  it("does not fail helper result if deleteHelper throws on rotation", async () => {
    const { paseo, workspaceArchiveCalls } = createMockPaseo({
      runImpl: async () => ({ status: "idle", lastMessage: "OK reply" }),
    });

    const text = await runIsolatedPaseoHelper({
      paseo,
      provider: "antigravity/gemini-4-neon",
      systemPrompt: "System prompt",
      prompt: "User prompt",
      maxTurns: 1,
      deleteHelper: async () => {
        throw new Error("CLI unavailable");
      },
    });

    assert.equal(text, "OK reply");
    assert.equal(workspaceArchiveCalls.length, 1);
  });
});

describe("end-to-end paseo mode suggestion & optimize flows", () => {
  it("reuses pooled helper across generateAndAppendNextPrompts and optimizeUserPrompt, and cleans up on dispose", async () => {
    savePublicConfig({ mode: "paseo", paseoProvider: "same" });
    let callNum = 0;
    const { paseo, agentCreateCalls, workspaceArchiveCalls, metadataUpdates } = createMockPaseo({
      runImpl: async () => {
        callNum += 1;
        if (callNum === 1) {
          return {
            status: "idle",
            lastMessage: JSON.stringify({
              suggestions: [
                { label: "Run tests", prompt: "Run the test suite to verify the fix.", reason: "Confirm no regressions" },
              ],
            }),
          };
        }
        return { status: "idle", lastMessage: "Optimized prompt text" };
      },
    });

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
    assert.equal(workspaceArchiveCalls.length, 0);
    assert.equal(metadataUpdates.length, 1);

    // Second call (optimizeUserPrompt) reuses the exact same pooled helper
    const optRes = await optimizeUserPrompt({
      paseo,
      agentId: "agent_source_1",
      draft: "fix bug",
    });
    assert.equal(optRes.ok, true);
    assert.equal(optRes.optimized, "Optimized prompt text");
    assert.equal(agentCreateCalls.length, 1);
    assert.equal(workspaceArchiveCalls.length, 0);

    // Plugin teardown archives and hard-deletes via CLI
    await disposeHelperPool();
    assert.equal(workspaceArchiveCalls.length, 1);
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

  it("optimizeUserPrompt cleans up helper immediately on failure without autoArchive", async () => {
    savePublicConfig({ mode: "paseo", paseoProvider: "same" });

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

describe("credential binding, transport security & heuristic regressions", () => {
  it("binds API keys per endpoint, requires HTTPS for remote endpoints, and allows loopback HTTP", () => {
    process.env.OPENAI_API_KEY = "sk-openai-daemon-9999";
    assert.equal(getPublicConfig().hasApiKey, true);
    assert.equal(isOpenAiApiEndpoint("https://api.openai.com/v1"), true);
    assert.equal(isOpenAiApiEndpoint("http://api.openai.com/v1"), false);
    assert.equal(isLocalEndpoint("http://[::1]:11434/v1"), true);

    assert.equal(normalizeApiBaseUrl("http://api.deepseek.com/v1"), "");
    assert.equal(normalizeApiBaseUrl("http://example.com/v1"), "");
    assert.equal(normalizeApiBaseUrl("https://api.deepseek.com/v1/"), "https://api.deepseek.com/v1");
    assert.equal(normalizeApiBaseUrl("http://localhost:11434/v1/"), "http://localhost:11434/v1");
    assert.equal(normalizeApiBaseUrl("http://127.0.0.1:11434/v1"), "http://127.0.0.1:11434/v1");
    assert.equal(normalizeApiBaseUrl("http://[::1]:11434/v1"), "http://[::1]:11434/v1");

    assert.throws(
      () => savePublicConfig({ apiBaseUrl: "http://api.deepseek.com/v1" }),
      /remote endpoints must use https:\/\//,
    );

    const ds = savePublicConfig({ apiBaseUrl: "https://api.deepseek.com/v1" });
    assert.equal(ds.hasApiKey, false);
  });

  it("rejects HTTP redirects on both suggestion and optimize chat-completions calls", async () => {
    let targetHit = false;
    const targetServer = http.createServer((_req, res) => {
      targetHit = true;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ suggestions: [{ label: "Bad", prompt: "Bad" }] }) } }],
        }),
      );
    });
    await new Promise<void>((resolve) => targetServer.listen(0, "127.0.0.1", () => resolve()));
    const targetPort = (targetServer.address() as { port: number }).port;

    const redirectServer = http.createServer((_req, res) => {
      res.writeHead(307, { Location: `http://127.0.0.1:${targetPort}/v1/chat/completions` });
      res.end();
    });
    await new Promise<void>((resolve) => redirectServer.listen(0, "127.0.0.1", () => resolve()));
    const redirectPort = (redirectServer.address() as { port: number }).port;

    try {
      savePublicConfig({
        mode: "llm",
        apiBaseUrl: `http://127.0.0.1:${redirectPort}/v1`,
        model: "qwen2.5:7b",
      });

      const suggestRes = await testLlmConnection();
      assert.equal(suggestRes.ok, false);
      assert.equal(targetHit, false);

      const { paseo } = createMockPaseo({});
      const optRes = await optimizeUserPrompt({
        paseo,
        agentId: "agent_source_1",
        draft: "fix bug",
      });
      assert.equal(optRes.ok, false);
      assert.equal(targetHit, false);
    } finally {
      redirectServer.close();
      targetServer.close();
    }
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
