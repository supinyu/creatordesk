import {
  mediaIdentity,
  needsTosUpload,
  type MediaRef,
} from "@/lib/generation/media";
import { NODE_DEFS, PORT_LABELS, inputDef, outputType } from "./registry";
import type {
  CanvasEdge,
  CanvasNode,
  MediaKind,
  PlannedRun,
  PortType,
  SeedanceParams,
  SeedreamParams,
  TtsParams,
} from "./types";

export interface InputMedia {
  ref: MediaRef;
  sourceId: string;
  outputIndex: number;
}

export interface CollectedInputs {
  texts: string[];
  media: Record<MediaKind, InputMedia[]>;
  /** 已连接但没有可用结果的上游节点标题。 */
  missing: string[];
}

export function nodeTitle(node: CanvasNode): string {
  return node.data.title?.trim() || NODE_DEFS[node.type].label;
}

/** 当前节点作为上游时提供的结果。 */
export function selectedOutput(node: CanvasNode): MediaRef | null {
  const outputs = node.data.outputs ?? [];
  return outputs[node.data.selectedOutput] ?? outputs[0] ?? null;
}

export function nodeTextOutput(node: CanvasNode): string {
  if (node.type !== "text") return "";
  return String((node.data.params as { text?: string }).text ?? "").trim();
}

export function hasOutput(node: CanvasNode): boolean {
  return node.type === "text" ? Boolean(nodeTextOutput(node)) : Boolean(selectedOutput(node));
}

/** 某节点某端口的入边，按 order 排序。 */
export function incomingEdges(
  nodeId: string,
  edges: CanvasEdge[],
  port?: PortType,
): CanvasEdge[] {
  return edges
    .filter(
      (edge) =>
        edge.target === nodeId && (port === undefined || edge.targetHandle === port),
    )
    .sort((a, b) => (a.data?.order ?? 0) - (b.data?.order ?? 0));
}

export function collectInputs(
  node: CanvasNode,
  nodes: CanvasNode[],
  edges: CanvasEdge[],
): CollectedInputs {
  const byId = new Map(nodes.map((item) => [item.id, item]));
  const result: CollectedInputs = {
    texts: [],
    media: { image: [], video: [], audio: [] },
    missing: [],
  };
  for (const edge of incomingEdges(node.id, edges)) {
    const source = byId.get(edge.source);
    if (!source) continue;
    const port = edge.targetHandle as PortType;
    if (port === "text") {
      const text = nodeTextOutput(source);
      if (text) result.texts.push(text);
      else result.missing.push(nodeTitle(source));
      continue;
    }
    const ref = selectedOutput(source);
    if (!ref) {
      result.missing.push(nodeTitle(source));
      continue;
    }
    const outputIndex = source.data.outputs.indexOf(ref);
    result.media[port as MediaKind].push({ ref, sourceId: source.id, outputIndex });
  }
  return result;
}

/** 提示词 = 上游文本 + 节点自身文本。 */
export function composePrompt(inputs: CollectedInputs, own: string | undefined): string {
  return [...inputs.texts, own?.trim() ?? ""].filter(Boolean).join("\n");
}

/** 输入摘要：参数 + 每个入边的结果标识。链接刷新不改变摘要。 */
export function inputSignature(
  node: CanvasNode,
  nodes: CanvasNode[],
  edges: CanvasEdge[],
): string {
  const inputs = collectInputs(node, nodes, edges);
  return JSON.stringify({
    params: node.data.params,
    texts: inputs.texts,
    image: inputs.media.image.map((item) => mediaIdentity(item.ref)),
    video: inputs.media.video.map((item) => mediaIdentity(item.ref)),
    audio: inputs.media.audio.map((item) => mediaIdentity(item.ref)),
  });
}

/** 已有结果、但输入在成功后发生变化的生成节点。 */
export function computeStale(nodes: CanvasNode[], edges: CanvasEdge[]): Set<string> {
  const stale = new Set<string>();
  for (const node of nodes) {
    if (!NODE_DEFS[node.type].paid) continue;
    if (!node.data.outputs.length || !node.data.inputSignature) continue;
    if (inputSignature(node, nodes, edges) !== node.data.inputSignature) stale.add(node.id);
  }
  return stale;
}

/** 从 target 沿出边能否走到 source（即新增 source→target 是否成环）。 */
export function wouldCreateCycle(source: string, target: string, edges: CanvasEdge[]): boolean {
  if (source === target) return true;
  const stack = [target];
  const seen = new Set<string>();
  while (stack.length) {
    const current = stack.pop() as string;
    if (current === source) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const edge of edges) if (edge.source === current) stack.push(edge.target);
  }
  return false;
}

export interface ConnectionCheck {
  ok: boolean;
  reason?: string;
}

export function checkConnection(
  connection: { source: string | null; target: string | null; targetHandle?: string | null },
  nodes: CanvasNode[],
  edges: CanvasEdge[],
): ConnectionCheck {
  const source = nodes.find((node) => node.id === connection.source);
  const target = nodes.find((node) => node.id === connection.target);
  if (!source || !target) return { ok: false };
  const port = inputDef(target.type, connection.targetHandle);
  if (!port) return { ok: false };
  const produced = outputType(source.type, source.data);
  if (produced !== port.type) {
    return {
      ok: false,
      reason: `${NODE_DEFS[target.type].label}的「${port.label}」只接受${PORT_LABELS[port.type]}输入。`,
    };
  }
  if (
    edges.some(
      (edge) =>
        edge.source === source.id &&
        edge.target === target.id &&
        edge.targetHandle === port.type,
    )
  ) {
    return { ok: false, reason: "这两个节点已经连接。" };
  }
  if (incomingEdges(target.id, edges, port.type).length >= port.max) {
    return { ok: false, reason: `「${port.label}」最多连接 ${port.max} 个。` };
  }
  if (wouldCreateCycle(source.id, target.id, edges)) {
    return { ok: false, reason: "不能形成循环连接。" };
  }
  return { ok: true };
}

export type RunMode = "single" | "upstream";

export interface RunPlan {
  order: string[];
  items: PlannedRun[];
  errors: string[];
}

function summarize(node: CanvasNode, inputs: CollectedInputs): string[] {
  const lines: string[] = [];
  const refs = (["image", "video", "audio"] as MediaKind[])
    .filter((kind) => inputs.media[kind].length)
    .map((kind) => `${PORT_LABELS[kind]} ×${inputs.media[kind].length}`);
  if (node.type === "seedream") {
    const p = node.data.params as unknown as SeedreamParams;
    lines.push(`${p.ratio} · ${p.resolution} · ${p.outputFormat.toUpperCase()}`);
  } else if (node.type === "seedance") {
    const p = node.data.params as unknown as SeedanceParams;
    lines.push(
      `${p.ratio} · ${p.duration === -1 ? "智能时长" : `${p.duration} 秒`} · ${p.resolution.toUpperCase()}${p.generateAudio ? " · 含音频" : ""}`,
    );
  } else if (node.type === "tts") {
    const p = node.data.params as unknown as TtsParams;
    lines.push(`${p.provider} · ${p.voice} · ${p.rate}x`);
  }
  if (refs.length) lines.push(`参考：${refs.join("、")}`);
  return lines;
}

function needsRun(node: CanvasNode, stale: Set<string>): boolean {
  return !hasOutput(node) || stale.has(node.id);
}

/**
 * 计算一次运行要执行的节点（拓扑序）。
 * single：只运行目标，上游必须都已有结果；
 * upstream：补跑缺结果或输入已变更的上游生成节点，再运行目标。
 * 上游即将重新生成时，其结果在执行时才确定，所以计划阶段只校验「能否得到结果」。
 */
export function planRun(
  targetId: string,
  mode: RunMode,
  nodes: CanvasNode[],
  edges: CanvasEdge[],
): RunPlan {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const target = byId.get(targetId);
  const errors: string[] = [];
  if (!target || !NODE_DEFS[target.type].paid) {
    return { order: [], items: [], errors: ["只有生成节点可以运行。"] };
  }
  const stale = computeStale(nodes, edges);
  const selected = new Set<string>([targetId]);
  const visit = (nodeId: string) => {
    for (const edge of incomingEdges(nodeId, edges)) {
      const source = byId.get(edge.source);
      if (!source || selected.has(source.id)) continue;
      const paid = NODE_DEFS[source.type].paid;
      if (mode === "upstream" && paid && needsRun(source, stale)) {
        selected.add(source.id);
        visit(source.id);
      } else if (!hasOutput(source)) {
        errors.push(
          paid
            ? `上游「${nodeTitle(source)}」还没有结果，请使用「运行到此节点」。`
            : `上游「${nodeTitle(source)}」还没有内容。`,
        );
      }
    }
  };
  visit(targetId);

  // 拓扑排序（只在选中的子图内）。
  const order: string[] = [];
  const done = new Set<string>();
  const walk = (nodeId: string) => {
    if (done.has(nodeId)) return;
    done.add(nodeId);
    for (const edge of incomingEdges(nodeId, edges)) {
      if (selected.has(edge.source)) walk(edge.source);
    }
    order.push(nodeId);
  };
  walk(targetId);

  const items = order.map((id) => {
    const node = byId.get(id) as CanvasNode;
    const inputs = collectInputs(node, nodes, edges);
    const params = node.data.params as Record<string, unknown>;
    return {
      id,
      kind: node.type,
      title: nodeTitle(node),
      summary: summarize(node, inputs),
      needsTos: inputs.media.video.some((item) => needsTosUpload(item.ref)),
      exclusive: node.type === "seedance" && params.resolution === "4k",
    };
  });
  return { order, items, errors: Array.from(new Set(errors)) };
}

/** 计划内某节点依赖的、同在计划内的上游节点。 */
export function planDependencies(nodeId: string, order: string[], edges: CanvasEdge[]): string[] {
  const inPlan = new Set(order);
  return Array.from(
    new Set(
      incomingEdges(nodeId, edges)
        .map((edge) => edge.source)
        .filter((id) => inPlan.has(id)),
    ),
  );
}
