"use client";

import { ChevronLeft, ChevronRight, ExternalLink, ImageOff } from "lucide-react";
import { useState } from "react";

import { displayUrl, type MediaRef } from "@/lib/generation/media";
import { cn } from "@/lib/utils";
import { useCanvas } from "../canvas-context";
import type { CanvasNodeData } from "../types";

/** 节点结果预览：当前选中结果作为下游输入，可在历史结果间切换。 */
export function OutputPreview({
  nodeId,
  data,
  empty,
}: {
  nodeId: string;
  data: CanvasNodeData;
  empty?: string;
}) {
  const { updateData } = useCanvas();
  const outputs = data.outputs ?? [];
  const index = Math.min(data.selectedOutput ?? 0, Math.max(outputs.length - 1, 0));
  const ref = outputs[index];

  if (!ref) {
    return empty ? (
      <div className="flex h-20 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
        {empty}
      </div>
    ) : null;
  }

  return (
    <div className="grid gap-1.5">
      <MediaView refItem={ref} />
      <div className="flex items-center gap-1 text-[0.7rem] text-muted-foreground">
        {outputs.length > 1 ? (
          <>
            <button
              type="button"
              className="nodrag rounded p-0.5 hover:bg-muted disabled:opacity-30"
              disabled={index === 0}
              aria-label="较新的结果"
              onClick={() => updateData(nodeId, { selectedOutput: index - 1 })}
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <span className="tabular-nums">
              {index + 1}/{outputs.length}
            </span>
            <button
              type="button"
              className="nodrag rounded p-0.5 hover:bg-muted disabled:opacity-30"
              disabled={index >= outputs.length - 1}
              aria-label="较早的结果"
              onClick={() => updateData(nodeId, { selectedOutput: index + 1 })}
            >
              <ChevronRight className="size-3.5" />
            </button>
          </>
        ) : null}
        <span className="min-w-0 flex-1 truncate" title={ref.name}>
          {ref.size || ref.name || ""}
        </span>
        {displayUrl(ref) ? (
          <a
            className="nodrag inline-flex items-center gap-0.5 rounded px-1 hover:bg-muted hover:text-foreground"
            href={displayUrl(ref) as string}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink className="size-3" />
            打开
          </a>
        ) : null}
      </div>
      {!ref.localPath && ref.remoteExpiresAt ? (
        <p className="text-[0.65rem] text-muted-foreground">
          未能保存到本地，链接将于 {new Date(ref.remoteExpiresAt).toLocaleString("zh-CN")} 失效。
        </p>
      ) : null}
    </div>
  );
}

export function MediaView({ refItem, compact }: { refItem: MediaRef; compact?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const url = displayUrl(refItem);
  const broken = !url || failed === url;

  if (refItem.assetId) {
    return (
      <div className="rounded-md border bg-muted/50 px-2 py-3 text-center text-xs text-muted-foreground">
        asset://{refItem.assetId}
      </div>
    );
  }
  if (broken) {
    return (
      <div className="flex h-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs text-muted-foreground">
        <ImageOff className="size-4" />
        预览不可用（链接可能已过期）
      </div>
    );
  }
  if (refItem.kind === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- 结果来自本地或方舟链接，不走 next/image 优化
      <img
        src={url}
        alt={refItem.name || "图片结果"}
        className={cn(
          "w-full rounded-md border bg-[repeating-conic-gradient(var(--muted)_0%_25%,transparent_0%_50%)] bg-[length:16px_16px] object-contain",
          compact ? "max-h-32" : "max-h-64",
        )}
        onError={() => setFailed(url)}
        draggable={false}
      />
    );
  }
  if (refItem.kind === "video") {
    return (
      <video
        src={url}
        controls
        preload="metadata"
        className="nodrag w-full rounded-md border bg-black"
        onError={() => setFailed(url)}
      />
    );
  }
  return (
    <audio src={url} controls preload="metadata" className="nodrag h-8 w-full" onError={() => setFailed(url)} />
  );
}
