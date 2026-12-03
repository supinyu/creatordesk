"use client"

/* eslint-disable @next/next/no-img-element */

import { useState } from "react"

import type { WorkingLayer } from "@/components/layers/layer-utils"
import { parseLayerSize } from "@/components/layers/layer-utils"
import { cn } from "@/lib/utils"

interface LayerCanvasProps {
  layers: WorkingLayer[]
  hidden: Set<string>
  view: "original" | "composite"
  sourceUrl?: string
}

function BaseImage({ url, alt }: { url: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-xs text-muted-foreground">
        底图加载失败，链接可能已过期，请重新拆分或换用图片链接。
      </div>
    )
  }
  return (
    <img
      src={url}
      alt={alt}
      className="absolute inset-0 size-full object-fill"
      onError={() => setFailed(true)}
    />
  )
}

function LayerImage({ layer }: { layer: WorkingLayer }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <div className="flex size-full items-center justify-center rounded-sm bg-muted/60 px-1 text-center text-[10px] text-muted-foreground ring-1 ring-foreground/10">
        加载失败
      </div>
    )
  }
  return (
    <img
      src={layer.url}
      alt={layer.name}
      className="size-full object-fill"
      onError={() => setFailed(true)}
    />
  )
}

export function LayerCanvas({ layers, hidden, view, sourceUrl }: LayerCanvasProps) {
  const base = layers.find((layer) => layer.isBase)
  const operands = layers.filter((layer) => !layer.isBase)
  const basePixels = parseLayerSize(base?.size)
  const ratio = basePixels ? `${basePixels.width} / ${basePixels.height}` : "1 / 1"
  const original = view === "original"
  const originalUrl = sourceUrl || base?.url

  return (
    <div className="grid gap-2">
      <div
        className={cn(
          "relative w-full overflow-hidden rounded-xl ring-1 ring-foreground/10",
          original ? "bg-muted" : "checkerboard"
        )}
        style={{ aspectRatio: ratio }}
      >
        {original ? (
          originalUrl ? (
            <BaseImage key={originalUrl} url={originalUrl} alt="原图" />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-xs text-muted-foreground">
              没有可用的原图，请重新选择图片或查看合成预览。
            </div>
          )
        ) : (
          <>
            {base ? (
              <BaseImage key={base.url} url={base.url} alt={base.name || "底图"} />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
                没有可用的底图。
              </div>
            )}
            {operands.map((layer) =>
              layer.box ? (
                <div
                  key={layer.id}
                  className="pointer-events-none absolute"
                  style={{
                    left: `${layer.box.left}%`,
                    top: `${layer.box.top}%`,
                    width: `${layer.box.width}%`,
                    height: `${layer.box.height}%`,
                    display: hidden.has(layer.id) ? "none" : undefined,
                  }}
                >
                  <LayerImage layer={layer} />
                </div>
              ) : null
            )}
          </>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">
        {original
          ? "原图视图按原始比例展示，可对照检查拆分前的画面。"
          : "合成预览按返回的边界框叠加图层，隐藏图层不会显示。"}
      </p>
    </div>
  )
}
