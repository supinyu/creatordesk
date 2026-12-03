"use client";

import type { ReactNode } from "react";
import { Handle, Position } from "@xyflow/react";
import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  FastForward,
  Loader2,
  Play,
  RefreshCw,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCanvas, type InputItem } from "../canvas-context";
import { NODE_DEFS, PORT_COLORS, PORT_LABELS, type Accent } from "../registry";
import type { CanvasNode, PortType } from "../types";

const ACCENT_TEXT: Record<Accent, string> = {
  neutral: "text-foreground",
  image: "text-brand-image",
  video: "text-brand-video",
  audio: "text-brand-audio",
};

const ACCENT_BG: Record<Accent, string> = {
  neutral: "bg-muted",
  image: "bg-brand-image-soft",
  video: "bg-brand-video-soft",
  audio: "bg-brand-audio-soft",
};

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  queued: { label: "排队中", className: "bg-muted text-muted-foreground" },
  running: { label: "运行中", className: "bg-brand-video-soft text-brand-video" },
  succeeded: { label: "已完成", className: "bg-success/15 text-success" },
  failed: { label: "失败", className: "bg-destructive/10 text-destructive" },
  stale: { label: "输入已变更", className: "bg-brand-image-soft text-brand-image" },
};

function handleStyle(type: PortType) {
  return {
    width: 12,
    height: 12,
    background: PORT_COLORS[type],
    border: "2px solid var(--card)",
  };
}

interface NodeShellProps {
  node: Pick<CanvasNode, "id" | "type" | "data" | "selected">;
  output: PortType | null;
  children: ReactNode;
  footer?: ReactNode;
}

export function NodeShell({ node, output, children, footer }: NodeShellProps) {
  const { staleIds, running, requestRun, resume, inputsFor } = useCanvas();
  const def = NODE_DEFS[node.type];
  const Icon = def.icon;
  const { data } = node;
  const busy = data.status === "running" || data.status === "queued";
  const stale = staleIds.has(node.id) && !busy;
  const statusKey = busy || data.status === "failed" ? data.status : stale ? "stale" : data.status;
  // 素材与文本节点不运行，不显示运行状态。
  const status = def.paid ? STATUS_STYLES[statusKey] : undefined;
  const inputs = inputsFor(node.id);

  return (
    <div
      className={cn(
        "rounded-xl border bg-card text-card-foreground shadow-sm transition-shadow",
        node.selected ? "border-primary/60 shadow-md ring-2 ring-primary/20" : "border-border",
      )}
      style={{ width: def.width }}
    >
      <div className="relative flex items-center gap-2 border-b px-3 py-2">
        <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-md", ACCENT_BG[def.accent])}>
          <Icon className={cn("size-3.5", ACCENT_TEXT[def.accent])} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium leading-tight">{data.title || def.label}</p>
          <p className="truncate text-[0.68rem] text-muted-foreground">{def.hint}</p>
        </div>
        {status ? (
          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[0.65rem] font-medium", status.className)}>
            {status.label}
          </span>
        ) : null}
        {output ? (
          <Handle
            type="source"
            position={Position.Right}
            id="out"
            style={handleStyle(output)}
            title={`输出：${PORT_LABELS[output]}`}
          />
        ) : null}
      </div>

      {def.inputs.length ? (
        <div className="border-b py-1">
          {def.inputs.map((port) => (
            <InputPort
              key={port.type}
              type={port.type}
              label={port.label}
              max={port.max}
              items={inputs[port.type] ?? []}
            />
          ))}
        </div>
      ) : null}

      <div className="grid gap-2.5 p-3">{children}</div>

      {data.progress && busy ? (
        <p className="flex items-center gap-1.5 border-t px-3 py-2 text-xs text-muted-foreground">
          <Loader2 className="size-3 animate-spin" />
          {data.progress}
        </p>
      ) : null}
      {data.error ? (
        <p className="flex gap-1.5 border-t px-3 py-2 text-xs text-destructive">
          <CircleAlert className="mt-0.5 size-3 shrink-0" />
          <span className="break-words">{data.error}</span>
        </p>
      ) : null}

      {def.paid ? (
        <div className="flex items-center gap-1.5 border-t px-3 py-2">
          {data.task && !busy ? (
            <Button size="xs" variant="outline" className="nodrag" onClick={() => resume(node.id)}>
              <RefreshCw />
              继续查询
            </Button>
          ) : null}
          <div className="flex-1" />
          <Button
            size="xs"
            variant="ghost"
            className="nodrag"
            disabled={busy || running}
            title="补跑缺结果或输入已变更的上游节点，再运行本节点"
            onClick={() => requestRun(node.id, "upstream")}
          >
            <FastForward />
            运行到此
          </Button>
          <Button
            size="xs"
            className="nodrag"
            disabled={busy || running}
            onClick={() => requestRun(node.id, "single")}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Play />}
            运行
          </Button>
        </div>
      ) : null}
      {footer}
    </div>
  );
}

const NUMBER_LABELS: Record<PortType, string> = {
  text: "文本",
  image: "图片",
  video: "视频",
  audio: "音频",
};

function InputPort({
  type,
  label,
  max,
  items,
}: {
  type: PortType;
  label: string;
  max: number;
  items: InputItem[];
}) {
  const { moveInput, removeEdge } = useCanvas();
  return (
    <div className="relative px-3 py-1">
      <Handle
        type="target"
        position={Position.Left}
        id={type}
        style={{ ...handleStyle(type), top: 14 }}
        title={`${label}（${PORT_LABELS[type]}，最多 ${max} 个）`}
      />
      <div className="flex items-center justify-between text-[0.7rem] text-muted-foreground">
        <span>{label}</span>
        <span>
          {items.length}/{max}
        </span>
      </div>
      {items.length ? (
        <ul className="mt-1 grid min-w-0 grid-cols-1 gap-1">
          {items.map((item, index) => (
            <li
              key={item.edgeId}
              className="group flex min-w-0 items-center gap-1.5 rounded-md bg-muted/60 px-1.5 py-1 text-[0.7rem]"
            >
              <span className="shrink-0 rounded bg-background px-1 font-medium">
                {NUMBER_LABELS[type]}
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 truncate" title={item.text || item.title}>
                {item.ref ? item.title : item.text || `${item.title}（暂无结果）`}
              </span>
              <span className="nodrag hidden shrink-0 items-center group-hover:flex">
                <button
                  type="button"
                  className="rounded p-0.5 hover:bg-background disabled:opacity-30"
                  disabled={index === 0}
                  aria-label="上移"
                  onClick={() => moveInput(item.edgeId, -1)}
                >
                  <ArrowUp className="size-3" />
                </button>
                <button
                  type="button"
                  className="rounded p-0.5 hover:bg-background disabled:opacity-30"
                  disabled={index === items.length - 1}
                  aria-label="下移"
                  onClick={() => moveInput(item.edgeId, 1)}
                >
                  <ArrowDown className="size-3" />
                </button>
                <button
                  type="button"
                  className="rounded p-0.5 hover:bg-background"
                  aria-label="断开"
                  onClick={() => removeEdge(item.edgeId)}
                >
                  <X className="size-3" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
