"use client";

import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from "@xyflow/react";
import { X } from "lucide-react";

import { useCanvas } from "./canvas-context";
import { PORT_COLORS } from "./registry";
import type { CanvasEdge } from "./types";

/** 按数据类型着色的连线，选中时显示断开按钮。 */
export function TypedEdge(props: EdgeProps<CanvasEdge>) {
  const { removeEdge } = useCanvas();
  const [path, labelX, labelY] = getBezierPath(props);
  const color = PORT_COLORS[props.data?.portType ?? "text"];
  return (
    <>
      <BaseEdge
        id={props.id}
        path={path}
        style={{ stroke: color, strokeWidth: props.selected ? 2.5 : 1.75, opacity: props.selected ? 1 : 0.8 }}
      />
      {props.selected ? (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="nodrag nopan absolute flex size-5 items-center justify-center rounded-full border bg-card text-muted-foreground shadow-sm hover:text-destructive"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: "all" }}
            aria-label="断开连线"
            onClick={() => removeEdge(props.id)}
          >
            <X className="size-3" />
          </button>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}
