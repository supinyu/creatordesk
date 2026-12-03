import type { Edge, Node, Viewport } from "@xyflow/react";

import type { MediaKind, MediaRef } from "@/lib/generation/media";

export type { MediaKind, MediaRef };

/** 连线上流动的数据类型。 */
export type PortType = "text" | MediaKind;

export type NodeKind =
  | "text"
  | "imageInput"
  | "mediaInput"
  | "seedream"
  | "seedance"
  | "tts";

export type RunStatus = "idle" | "queued" | "running" | "succeeded" | "failed";

export interface TextParams {
  text: string;
}

export interface MediaInputParams {
  mediaKind: "video" | "audio";
}

export interface SeedreamParams {
  prompt: string;
  ratio: string;
  resolution: "1K" | "1.5K" | "2K";
  outputFormat: "png" | "jpeg";
  background: "auto" | "opaque" | "transparent";
  watermark: boolean;
}

export interface SeedanceParams {
  prompt: string;
  ratio: string;
  duration: number;
  resolution: string;
  generateAudio: boolean;
}

export interface TtsParams {
  text: string;
  provider: "qwen" | "doubao" | "doubao3";
  voice: string;
  rate: number;
  volume: number;
}

export interface NodeParamsMap {
  text: TextParams;
  imageInput: Record<string, never>;
  mediaInput: MediaInputParams;
  seedream: SeedreamParams;
  seedance: SeedanceParams;
  tts: TtsParams;
}

/** 进行中的视频任务，写入画布以便刷新后继续查询。 */
export interface PendingTask {
  id: string;
  startedAt: number;
  prompt: string;
  model: string;
  /** 提交时的输入摘要，任务恢复后用于判断「输入已变更」。 */
  signature?: string;
}

export interface CanvasNodeData extends Record<string, unknown> {
  title?: string;
  params: Record<string, unknown>;
  status: RunStatus;
  error?: string;
  progress?: string;
  /** 历史结果，最新在前。 */
  outputs: MediaRef[];
  selectedOutput: number;
  task?: PendingTask;
  /** 最近一次成功运行时的输入摘要，与当前不同即「输入已变更」。 */
  inputSignature?: string;
}

export type CanvasNode = Node<CanvasNodeData, NodeKind>;

export interface CanvasEdgeData extends Record<string, unknown> {
  portType: PortType;
  /** 同一端口内的排序依据，决定「图片1、图片2…」编号。 */
  order: number;
}

export type CanvasEdge = Edge<CanvasEdgeData, "typed">;

export interface CanvasDocument {
  id: string;
  name: string;
  version: 1;
  createdAt: number;
  updatedAt: number;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  viewport?: Viewport;
}

/** 运行计划里的一项，用于确认弹窗展示。 */
export interface PlannedRun {
  id: string;
  kind: NodeKind;
  title: string;
  summary: string[];
  needsTos: boolean;
  exclusive: boolean;
}
