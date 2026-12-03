"use client";

import { createContext, useContext } from "react";

import type { RunMode } from "./graph";
import type { CanvasNodeData, MediaRef, PortType } from "./types";

/** 节点内展示的一条输入：编号、来源标题与缩略信息。 */
export interface InputItem {
  edgeId: string;
  sourceId: string;
  title: string;
  ref: MediaRef | null;
  text?: string;
}

export type InputsView = Partial<Record<PortType, InputItem[]>>;

export interface CanvasActions {
  canvasId: string;
  /** 有运行中的批次时禁用新的运行。 */
  running: boolean;
  staleIds: Set<string>;
  inputsFor: (nodeId: string) => InputsView;
  updateData: (nodeId: string, patch: Partial<CanvasNodeData>) => void;
  updateParams: (nodeId: string, patch: Record<string, unknown>) => void;
  addOutput: (nodeId: string, ref: MediaRef) => void;
  removeOutgoing: (nodeId: string) => void;
  moveInput: (edgeId: string, direction: -1 | 1) => void;
  removeEdge: (edgeId: string) => void;
  requestRun: (nodeId: string, mode: RunMode) => void;
  resume: (nodeId: string) => void;
}

export const CanvasContext = createContext<CanvasActions | null>(null);

export function useCanvas(): CanvasActions {
  const value = useContext(CanvasContext);
  if (!value) throw new Error("useCanvas must be used inside CanvasContext");
  return value;
}
