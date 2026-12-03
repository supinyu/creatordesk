"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useReactFlow } from "@xyflow/react";

import { errorMessage } from "@/lib/api-client";
import type { MediaRef } from "@/lib/generation/media";
import type { StudioConfig, TosConfig } from "@/lib/types";
import { EXECUTORS, TaskPendingError, pollVideoTask, type ExecContext } from "./executors";
import {
  collectInputs,
  inputSignature,
  planDependencies,
  planRun,
  type RunMode,
  type RunPlan,
} from "./graph";
import type {
  CanvasEdge,
  CanvasNode,
  CanvasNodeData,
  SeedanceParams,
} from "./types";

/** 同一次运行最多并发的节点数；4K 视频独占。 */
const MAX_PARALLEL = 2;
/** 每个节点保留的历史结果数。 */
export const MAX_OUTPUTS = 20;

type Outcome = "done" | "failed" | "pending" | "aborted";

interface RunnerOptions {
  canvasId: string;
  config: StudioConfig;
  tos: TosConfig;
  /** 任务已提交或结果已返回：需要立即落盘，避免刷新丢失任务 ID 或结果。 */
  onCritical?: () => void;
}

/**
 * updateNodeData 在受控模式下是排队更新，要等 React 用新的 nodes 重新渲染后 store 才可见。
 * 下游节点读取上游结果前必须等这一步完成，否则会读到旧数据。
 */
function waitUntil(predicate: () => boolean, timeout = 3000): Promise<void> {
  return new Promise((resolve) => {
    const start = Date.now();
    const tick = () => {
      if (predicate() || Date.now() - start > timeout) resolve();
      else setTimeout(tick, 16);
    };
    tick();
  });
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function useCanvasRunner({ canvasId, config, tos, onCritical }: RunnerOptions) {
  const flow = useReactFlow<CanvasNode, CanvasEdge>();
  const [running, setRunning] = useState(false);
  const runRef = useRef<AbortController | null>(null);
  const pollersRef = useRef(new Map<string, AbortController>());
  const settingsRef = useRef({ config, tos });
  const criticalRef = useRef(onCritical);

  useEffect(() => {
    settingsRef.current = { config, tos };
    criticalRef.current = onCritical;
  }, [config, tos, onCritical]);

  /** 等 store 反映出变更后再触发保存，保证保存的是最新数据。 */
  const flushWhen = useCallback(
    (predicate: () => boolean) => {
      void waitUntil(predicate).then(() => criticalRef.current?.());
    },
    [],
  );

  const update = useCallback(
    (id: string, patch: Partial<CanvasNodeData> | ((data: CanvasNodeData) => Partial<CanvasNodeData>)) => {
      flow.updateNodeData(id, (node) => (typeof patch === "function" ? patch(node.data) : patch));
    },
    [flow],
  );

  const makeContext = useCallback(
    (id: string, signal: AbortSignal): ExecContext => ({
      canvasId,
      config: settingsRef.current.config,
      tos: settingsRef.current.tos,
      signal,
      onProgress: (text) => update(id, { progress: text }),
      onTask: (task) => {
        update(id, { task });
        flushWhen(() => flow.getNode(id)?.data.task?.id === task?.id);
      },
      patchSource: (sourceId, outputIndex, patch) =>
        update(sourceId, (data) => ({
          outputs: data.outputs.map((item, index) =>
            index === outputIndex ? { ...item, ...patch } : item,
          ),
        })),
    }),
    [canvasId, flow, flushWhen, update],
  );

  const succeed = useCallback(
    (id: string, ref: MediaRef, signature: string | undefined) => {
      update(id, (data) => ({
        status: "succeeded",
        outputs: [ref, ...data.outputs].slice(0, MAX_OUTPUTS),
        selectedOutput: 0,
        inputSignature: signature,
        task: undefined,
        progress: undefined,
        error: undefined,
      }));
      flushWhen(() => flow.getNode(id)?.data.outputs[0] === ref);
    },
    [flow, flushWhen, update],
  );

  const settleError = useCallback(
    (id: string, error: unknown): Outcome => {
      if (error instanceof TaskPendingError) {
        update(id, { status: "idle", progress: undefined, error: error.message });
        return "pending";
      }
      if (isAbort(error)) {
        update(id, { status: "idle", progress: undefined, error: undefined });
        return "aborted";
      }
      update(id, { status: "failed", progress: undefined, error: errorMessage(error) });
      return "failed";
    },
    [update],
  );

  /** 执行单个节点，读取执行时刻的最新上游结果。 */
  const runOne = useCallback(
    async (id: string, signal: AbortSignal): Promise<Outcome> => {
      const nodes = flow.getNodes();
      const edges = flow.getEdges();
      const node = nodes.find((item) => item.id === id);
      const execute = node ? EXECUTORS[node.type] : undefined;
      if (!node || !execute) return "failed";
      const inputs = collectInputs(node, nodes, edges);
      if (inputs.missing.length) {
        update(id, {
          status: "failed",
          progress: undefined,
          error: `上游「${inputs.missing.join("、")}」没有可用结果。`,
        });
        return "failed";
      }
      const signature = inputSignature(node, nodes, edges);
      update(id, { status: "running", error: undefined, progress: "准备中…" });
      try {
        const context = makeContext(id, signal);
        const ref = await execute(node, inputs, {
          ...context,
          onTask: (task) =>
            context.onTask(task ? { ...task, signature } : undefined),
        });
        succeed(id, ref, signature);
        await waitUntil(() => flow.getNode(id)?.data.outputs[0] === ref);
        return "done";
      } catch (error) {
        return settleError(id, error);
      }
    },
    [flow, makeContext, settleError, succeed, update],
  );

  const prepare = useCallback(
    (targetId: string, mode: RunMode): RunPlan =>
      planRun(targetId, mode, flow.getNodes(), flow.getEdges()),
    [flow],
  );

  /** 按计划执行：依赖全部成功才开始，失败向下游传递，最多并发 MAX_PARALLEL，4K 视频独占。 */
  const execute = useCallback(
    async (plan: RunPlan) => {
      if (runRef.current || !plan.order.length) return;
      const controller = new AbortController();
      runRef.current = controller;
      setRunning(true);

      const exclusive = new Set(plan.items.filter((item) => item.exclusive).map((item) => item.id));
      const edges = flow.getEdges();
      const deps = new Map(plan.order.map((id) => [id, planDependencies(id, plan.order, edges)]));
      const outcome = new Map<string, Outcome>();
      const pending = new Set(plan.order);
      const active = new Map<string, Promise<void>>();

      for (const id of plan.order) {
        update(id, { status: "queued", error: undefined, progress: undefined });
      }

      try {
        while (pending.size || active.size) {
          let progressed = false;
          for (const id of plan.order) {
            if (!pending.has(id)) continue;
            const required = deps.get(id) ?? [];
            if (controller.signal.aborted) {
              pending.delete(id);
              outcome.set(id, "aborted");
              update(id, { status: "idle", progress: undefined });
              progressed = true;
              continue;
            }
            const blocked = required.find((dep) => {
              const state = outcome.get(dep);
              return state !== undefined && state !== "done";
            });
            if (blocked) {
              pending.delete(id);
              outcome.set(id, "failed");
              update(id, {
                status: "failed",
                progress: undefined,
                error: outcome.get(blocked) === "pending" ? "上游视频尚未完成，未运行。" : "上游未成功，未运行。",
              });
              progressed = true;
              continue;
            }
            if (!required.every((dep) => outcome.get(dep) === "done")) continue;
            const busyExclusive = Array.from(active.keys()).some((key) => exclusive.has(key));
            if (
              active.size >= MAX_PARALLEL ||
              busyExclusive ||
              (exclusive.has(id) && active.size > 0)
            ) {
              continue;
            }
            pending.delete(id);
            progressed = true;
            const job = runOne(id, controller.signal).then((result) => {
              outcome.set(id, result);
              active.delete(id);
            });
            active.set(id, job);
          }
          if (active.size) await Promise.race(active.values());
          else if (!progressed) break;
        }
      } finally {
        runRef.current = null;
        setRunning(false);
      }
    },
    [flow, runOne, update],
  );

  /** 继续查询节点上保留的视频任务（不会重新提交，不产生新费用）。 */
  const resume = useCallback(
    async (id: string) => {
      const node = flow.getNode(id);
      const task = node?.data.task;
      if (!node || !task || pollersRef.current.has(id)) return;
      const controller = new AbortController();
      pollersRef.current.set(id, controller);
      update(id, { status: "running", error: undefined, progress: "正在查询任务…" });
      try {
        const ref = await pollVideoTask(
          task,
          node.data.params as unknown as SeedanceParams,
          makeContext(id, controller.signal),
        );
        succeed(id, ref, task.signature);
      } catch (error) {
        settleError(id, error);
      } finally {
        pollersRef.current.delete(id);
      }
    },
    [flow, makeContext, settleError, succeed, update],
  );

  const stop = useCallback(() => {
    runRef.current?.abort();
    for (const controller of pollersRef.current.values()) controller.abort();
  }, []);

  useEffect(
    () => () => {
      runRef.current?.abort();
      for (const controller of pollersRef.current.values()) controller.abort();
    },
    [],
  );

  return { running, prepare, execute, resume, stop };
}
