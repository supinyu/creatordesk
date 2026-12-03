"use client"

/* eslint-disable @next/next/no-img-element */

import { useState } from "react"
import { Download, ImageIcon, Layers } from "lucide-react"

import type { WorkingLayer } from "@/components/layers/layer-utils"
import { OcrText } from "@/components/layers/ocr-text"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { saveToProject } from "@/lib/download"
import { cn } from "@/lib/utils"

function boundsLabel(layer: WorkingLayer): string {
  if (layer.isBase) return "整张画面"
  const normalized = layer.bounding_box?.normalized
  if (Array.isArray(normalized) && normalized.length === 4) {
    const [left, top, right, bottom] = normalized.map(Number)
    if ([left, top, right, bottom].every(Number.isFinite)) {
      return `左 ${(left / 10).toFixed(1)}% · 上 ${(top / 10).toFixed(1)}% · 宽 ${(
        Math.max(0, right - left) / 10
      ).toFixed(1)}% · 高 ${(Math.max(0, bottom - top) / 10).toFixed(1)}%`
    }
  }
  const absolute = layer.bounding_box?.absolute
  if (Array.isArray(absolute) && absolute.length === 4) {
    const [left, top, right, bottom] = absolute.map(Number)
    if ([left, top, right, bottom].every(Number.isFinite)) {
      return `左 ${left} · 上 ${top} · 右 ${right} · 下 ${bottom} px`
    }
  }
  return layer.isBase ? "整张画面" : "未返回边界框"
}

function DetailPreview({ layer }: { layer: WorkingLayer }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-xs text-muted-foreground">
        图层图片加载失败，链接可能已过期。
      </div>
    )
  }
  return (
    <img
      src={layer.url}
      alt={layer.name}
      className="max-h-64 w-full object-contain"
      onError={() => setFailed(true)}
    />
  )
}

export function LayerDetail({ layer }: { layer: WorkingLayer | null }) {
  const [saving, setSaving] = useState(false)

  if (!layer) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/30 px-4 text-center">
        <Layers className="size-5 text-muted-foreground" />
        <p className="text-xs text-muted-foreground">
          选择一个图层查看放大预览、位置、下载与 OCR 详情。
        </p>
      </div>
    )
  }

  async function handleDownload() {
    if (!layer) return
    setSaving(true)
    try {
      await saveToProject({
        kind: "layers",
        filename: `${layer.id}.png`,
        url: layer.url,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        className={cn(
          "flex min-h-32 items-center justify-center overflow-hidden rounded-xl p-2 ring-1 ring-foreground/10",
          layer.isBase ? "bg-muted" : "checkerboard"
        )}
      >
        <DetailPreview key={layer.url} layer={layer} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{layer.name}</span>
        {layer.isBase ? (
          <Badge variant="secondary">底图</Badge>
        ) : (
          <Badge variant="outline" className="numeric">
            层级 {layer.z_index}
          </Badge>
        )}
        {layer.size ? (
          <Badge variant="secondary" className="numeric">
            {layer.size}
          </Badge>
        ) : null}
      </div>

      <p className="text-xs text-muted-foreground">
        {layer.description || (layer.isBase ? "合成预览的底层图片。" : "带透明通道的独立图层。")}
      </p>

      <dl className="grid gap-2 rounded-lg bg-muted/50 p-2.5 text-xs">
        <div className="flex items-start justify-between gap-3">
          <dt className="text-muted-foreground">尺寸</dt>
          <dd className="numeric text-right font-medium">{layer.size || "—"}</dd>
        </div>
        <div className="flex items-start justify-between gap-3">
          <dt className="text-muted-foreground">层级 z-index</dt>
          <dd className="numeric text-right font-medium">{layer.z_index}</dd>
        </div>
        <div className="flex items-start justify-between gap-3">
          <dt className="shrink-0 text-muted-foreground">位置</dt>
          <dd className="text-right">{boundsLabel(layer)}</dd>
        </div>
      </dl>

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full"
        onClick={() => void handleDownload()}
        disabled={saving}
      >
        <Download />
        下载该图层
      </Button>

      {layer.text_recognition ? (
        <div className="space-y-2 border-t pt-3">
          <div className="flex items-center gap-1.5 text-xs font-medium">
            <ImageIcon className="size-3.5 text-brand-image" />
            OCR 文字识别
          </div>
          <OcrText recognition={layer.text_recognition} />
        </div>
      ) : null}
    </div>
  )
}
