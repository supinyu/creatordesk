import type { Viewport } from "@xyflow/react";

import { displayUrl } from "@/lib/generation/media";
import { createNodeData } from "./registry";
import type { CanvasDocument, CanvasEdge, CanvasNode, NodeKind } from "./types";

export function newId(prefix = ""): string {
  return `${prefix}${crypto.randomUUID()}`;
}

export function createNode(kind: NodeKind, position: { x: number; y: number }): CanvasNode {
  return { id: newId("n-"), type: kind, position, data: createNodeData(kind) };
}

/** 新建画布自带一组示例：文本 → 图片生成 → 视频生成。 */
export function createCanvasDocument(name: string): CanvasDocument {
  const now = Date.now();
  const text = createNode("text", { x: 0, y: 40 });
  text.data.params = { text: "一只戴着宇航员头盔的橘猫，坐在月球表面，远处是蓝色的地球，电影感光影" };
  const image = createNode("seedream", { x: 380, y: 0 });
  const video = createNode("seedance", { x: 780, y: 0 });
  video.data.params = { ...video.data.params, prompt: "图片1中的橘猫缓缓转头看向地球，镜头缓慢推进" };
  const edges: CanvasEdge[] = [
    {
      id: newId("e-"),
      type: "typed",
      source: text.id,
      sourceHandle: "out",
      target: image.id,
      targetHandle: "text",
      data: { portType: "text", order: now },
    },
    {
      id: newId("e-"),
      type: "typed",
      source: image.id,
      sourceHandle: "out",
      target: video.id,
      targetHandle: "image",
      data: { portType: "image", order: now + 1 },
    },
  ];
  return {
    id: crypto.randomUUID(),
    name,
    version: 1,
    createdAt: now,
    updatedAt: now,
    nodes: [text, image, video],
    edges,
  };
}

/** 只保留需要持久化的字段，去掉选中、拖动、测量等运行时状态。 */
export function serializeNodes(nodes: CanvasNode[]): CanvasNode[] {
  return nodes.map((node) => ({
    id: node.id,
    type: node.type,
    position: { x: Math.round(node.position.x), y: Math.round(node.position.y) },
    data: { ...node.data, progress: undefined },
  }));
}

export function serializeEdges(edges: CanvasEdge[]): CanvasEdge[] {
  return edges.map((edge) => ({
    id: edge.id,
    type: "typed",
    source: edge.source,
    sourceHandle: edge.sourceHandle,
    target: edge.target,
    targetHandle: edge.targetHandle,
    data: edge.data,
  }));
}

/** 打开画布时把上次中断的运行状态复位；带任务的视频节点稍后自动继续查询。 */
export function normalizeNodes(nodes: CanvasNode[]): CanvasNode[] {
  return nodes.map((node) => {
    const busy = node.data.status === "running" || node.data.status === "queued";
    return {
      ...node,
      data: {
        ...node.data,
        outputs: Array.isArray(node.data.outputs) ? node.data.outputs : [],
        selectedOutput: Number(node.data.selectedOutput) || 0,
        status: busy ? "idle" : node.data.status,
        progress: undefined,
      },
    };
  });
}

/** 列表封面：第一张图片结果，没有则取第一个视频结果。 */
export function coverFor(nodes: CanvasNode[]): string | undefined {
  for (const kind of ["image", "video"] as const) {
    for (const node of nodes) {
      const ref = node.data.outputs?.[node.data.selectedOutput] ?? node.data.outputs?.[0];
      if (ref?.kind === kind) {
        const url = displayUrl(ref);
        if (url) return url;
      }
    }
  }
  return undefined;
}

export function duplicateDocument(doc: CanvasDocument, name: string): CanvasDocument {
  const now = Date.now();
  return {
    ...doc,
    id: crypto.randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    nodes: doc.nodes.map((node) => ({
      ...node,
      data: { ...node.data, status: node.data.outputs.length ? "succeeded" : "idle", task: undefined, error: undefined, progress: undefined },
    })),
  };
}

export type { Viewport };
