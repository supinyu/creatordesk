"use client"

/* eslint-disable @next/next/no-img-element */
/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useRef, useState } from "react"
import type { FormEvent } from "react"
import {
  Download,
  History,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  Scissors,
  Upload,
  X,
} from "lucide-react"
import { toast } from "sonner"

import { LayerCanvas } from "@/components/layers/layer-canvas"
import { LayerDetail } from "@/components/layers/layer-detail"
import {
  layerMissingBoxCount,
  layersFromRecord,
  normalizeLayers,
  type WorkingLayer,
} from "@/components/layers/layer-utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useStudioConfig } from "@/hooks/use-studio-config"
import { apiRequest, errorMessage } from "@/lib/api-client"
import { DEFAULT_IMAGE_MODEL, LAYER_LIMITS, LAYER_SIZE_OPTIONS } from "@/lib/constants"
import { saveToProject } from "@/lib/download"
import {
  fileAsDataUrl,
  formatBytes,
  formatDate,
  imageDimensions,
  safeMediaUrl,
} from "@/lib/validate"
import type {
  LayerGenerationResult,
  LayersRecord,
} from "@/lib/types"
import { cn } from "@/lib/utils"

const MAX_IMAGE_BYTES = 30 * 1024 * 1024
const MAX_BODY_BYTES = 62 * 1024 * 1024
const REQUEST_TIMEOUT = 300_000
const ALLOWED_TYPES = new Set(["image/png", "image/jpeg"])

interface SourceState {
  kind: "file" | "url"
  name: string
  mime: string
  size: number
  width: number
  height: number
  preview: string
  file?: File
  url?: string
}

interface ResultParams {
  size: string
  maxImages: number
  ocr: boolean
}

export interface LayerStudioProps {
  onRecord: (record: LayersRecord) => void
  records: LayersRecord[]
  onRestore: (record: LayersRecord) => void
  promptParam?: string
  promptKey?: string
  source?: { url: string; name?: string; nonce: number } | null
  restore?: { record: LayersRecord; nonce: number } | null
}

function layerIssue(width: number, height: number, label: string): string {
  if (!(width > 0) || !(height > 0)) return `${label} 的尺寸无效。`
  const ratio = width / height
  if (ratio < LAYER_LIMITS.minRatio || ratio > LAYER_LIMITS.maxRatio) {
    return `${label} 宽高比需在 1/16 到 16 之间。`
  }
  const pixels = width * height
  if (pixels < LAYER_LIMITS.minPixels || pixels > LAYER_LIMITS.maxPixels) {
    return `${label} 总像素需在 512×512（262144）到 6000×6000（3600 万）之间。`
  }
  return ""
}

function fileNameFromUrl(url: string): string {
  try {
    const name = decodeURIComponent(new URL(url).pathname.split("/").pop() || "")
    return name || "链接图片"
  } catch {
    return "链接图片"
  }
}

function SectionTitle({ step, title }: { step: number; title: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="numeric flex size-5 items-center justify-center rounded-full bg-brand-image-soft text-[11px] font-semibold text-brand-image">
        {step}
      </span>
      <h3 className="text-sm font-medium">{title}</h3>
    </div>
  )
}

export function LayerStudio({
  onRecord,
  records,
  onRestore,
  promptParam,
  promptKey,
  source,
  restore,
}: LayerStudioProps) {
  const { config, hasKey, openSettings } = useStudioConfig()

  const [sourceState, setSourceStateValue] = useState<SourceState | null>(null)
  const [urlInput, setUrlInput] = useState("")
  const [inputError, setInputError] = useState("")
  const [prompt, setPrompt] = useState("")
  const [sizeMode, setSizeMode] = useState("auto")
  const [maxImages, setMaxImages] = useState(String(LAYER_LIMITS.maxImages.default))
  const [ocr, setOcr] = useState(false)

  const [busy, setBusy] = useState(false)
  const [startedAt, setStartedAt] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [formError, setFormError] = useState("")
  const [resultError, setResultError] = useState("")

  const [items, setItems] = useState<WorkingLayer[]>([])
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [view, setView] = useState<"original" | "composite">("composite")
  const [resultParams, setResultParams] = useState<ResultParams | null>(null)
  const [fromHistory, setFromHistory] = useState(false)
  const [savingBase, setSavingBase] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const appliedPromptKey = useRef("")
  const appliedSourceNonce = useRef(0)
  const appliedRestoreNonce = useRef(0)

  const selected = items.find((item) => item.id === selectedId) ?? null
  const layerTotal = items.filter((item) => !item.isBase).length
  const missingBoxes = layerMissingBoxCount(items)

  const resetResult = useCallback(() => {
    setItems([])
    setHidden(new Set())
    setSelectedId(null)
    setResultError("")
    setResultParams(null)
    setFromHistory(false)
  }, [])

  const setSourceState = useCallback(
    (next: SourceState | null) => {
      setSourceStateValue((previous) => {
        if (previous?.kind === "file" && previous.preview) {
          URL.revokeObjectURL(previous.preview)
        }
        return next
      })
      setInputError("")
      resetResult()
    },
    [resetResult]
  )

  const applyUrlSource = useCallback(
    async (rawUrl: string, name: string): Promise<boolean> => {
      const url = safeMediaUrl(rawUrl)
      if (!url) {
        setInputError("请输入完整的 HTTP(S) 图片链接。")
        return false
      }
      try {
        const dims = await imageDimensions(url)
        const issue = layerIssue(dims.width, dims.height, name)
        if (issue) throw new Error(issue)
        setSourceState({
          kind: "url",
          name,
          mime: "image/png",
          size: 0,
          width: dims.width,
          height: dims.height,
          preview: url,
          url,
        })
        return true
      } catch (error) {
        setInputError(errorMessage(error))
        return false
      }
    },
    [setSourceState]
  )

  async function addFile(file: File | undefined) {
    if (!file) return
    setInputError("")
    const type = String(file.type || "").toLowerCase()
    const name = file.name || "本地图片"
    const mime = ALLOWED_TYPES.has(type)
      ? type
      : /\.jpe?g$/i.test(name)
        ? "image/jpeg"
        : /\.png$/i.test(name)
          ? "image/png"
          : ""
    if (!mime) {
      setInputError("图层拆分仅支持 PNG / JPEG 图片。")
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setInputError(`${name} 超过 30 MB。`)
      return
    }
    const preview = URL.createObjectURL(file)
    try {
      const dims = await imageDimensions(preview)
      const issue = layerIssue(dims.width, dims.height, name)
      if (issue) throw new Error(issue)
      setSourceState({
        kind: "file",
        name,
        mime,
        size: file.size,
        width: dims.width,
        height: dims.height,
        preview,
        file,
      })
    } catch (error) {
      URL.revokeObjectURL(preview)
      setInputError(errorMessage(error))
    }
  }

  async function addUrl() {
    const raw = urlInput.trim()
    setInputError("")
    if (!raw) {
      setInputError("请先输入图片链接。")
      return
    }
    const ok = await applyUrlSource(raw, fileNameFromUrl(raw))
    if (ok) setUrlInput("")
  }

  function applyRecord(record: LayersRecord) {
    const params = record.params
    setPrompt(typeof record.prompt === "string" ? record.prompt : "")
    if (["auto", "1K", "1.5K", "2K"].includes(params?.size)) {
      setSizeMode(params.size)
    }
    if (Number.isInteger(params?.max_images)) {
      setMaxImages(String(params.max_images))
    }
    setOcr(Boolean(params?.text_recognition))

    const sourceUrl = safeMediaUrl(record.source?.url)
    if (sourceUrl) {
      const restoredLayers = layersFromRecord(record)
      setSourceStateValue((previous) => {
        if (previous?.kind === "file" && previous.preview) {
          URL.revokeObjectURL(previous.preview)
        }
        return {
          kind: "url",
          name: record.source?.name || "链接图片",
          mime: "image/png",
          size: 0,
          width: 0,
          height: 0,
          preview: sourceUrl,
          url: sourceUrl,
        }
      })
      setInputError("")
      applyLayers(restoredLayers, record, true)
    } else {
      setInputError("")
      setSourceState(null)
      applyLayers(layersFromRecord(record), record, true)
    }
    setFormError("")
  }

  function applyLayers(next: WorkingLayer[], record: LayersRecord, history: boolean) {
    setItems(next)
    setHidden(new Set())
    setResultError("")
    setResultParams({
      size: record.params?.size || "auto",
      maxImages: record.params?.max_images || LAYER_LIMITS.maxImages.default,
      ocr: Boolean(record.params?.text_recognition),
    })
    setFromHistory(history)
    const first = next.find((item) => !item.isBase) ?? next[0] ?? null
    setSelectedId(first?.id ?? null)
  }

  useEffect(() => {
    if (!promptParam || !promptKey || appliedPromptKey.current === promptKey) return
    appliedPromptKey.current = promptKey
    setPrompt(promptParam.slice(0, LAYER_LIMITS.promptLength))
  }, [promptParam, promptKey])

  useEffect(() => {
    if (!source || appliedSourceNonce.current === source.nonce) return
    appliedSourceNonce.current = source.nonce
    void applyUrlSource(source.url, source.name || "图片生成").then((ok) => {
      if (ok) toast("已填入生成图片，确认拆分设置后点击「开始拆分」。")
    })
  }, [source, applyUrlSource])

  useEffect(() => {
    if (!restore || appliedRestoreNonce.current === restore.nonce) return
    appliedRestoreNonce.current = restore.nonce
    applyRecord(restore.record)
    // applyRecord 只在恢复历史记录时触发一次，依赖 nonce 控制。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restore])

  useEffect(() => {
    if (!busy) {
      setElapsed(0)
      return
    }
    const timer = window.setInterval(() => {
      setElapsed(Math.max(0, Math.round((Date.now() - startedAt) / 1000)))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [busy, startedAt])

  function toggleLayer(id: string) {
    setHidden((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setFormError("")
    if (!sourceState) {
      setFormError("请先选择一张 PNG / JPEG 图片。")
      return
    }
    const limit = Number.parseInt(maxImages, 10)
    if (!Number.isInteger(limit) || limit < 2 || limit > 100) {
      setFormError("最大输出图片数需为 2–100 的整数。")
      return
    }
    if (!hasKey) {
      openSettings()
      setFormError("请先配置 API Key，再使用图层分离。")
      return
    }
    if (sourceState.kind === "file" && Math.ceil((sourceState.size * 4) / 3) > MAX_BODY_BYTES) {
      setFormError("图片编码后超过本地 64 MB 请求上限，请压缩后重试或改用图片链接。")
      return
    }

    const model = config.imageModel || DEFAULT_IMAGE_MODEL
    const textRecognition = ocr
    const promptValue = prompt.trim()

    setBusy(true)
    setStartedAt(Date.now())
    setElapsed(0)
    setResultError("")
    resetResult()
    try {
      const image =
        sourceState.kind === "file" && sourceState.file
          ? await fileAsDataUrl(sourceState.file)
          : (sourceState.url as string)
      const body: Record<string, unknown> = {
        model,
        image,
        size: sizeMode,
        layer_decomposition: true,
        layer_decomposition_options: {
          max_images: limit,
          text_recognition: textRecognition,
        },
        output_format: "png",
        response_format: "url",
      }
      if (promptValue) body.prompt = promptValue

      const response = await apiRequest<LayerGenerationResult>("images/generations", {
        method: "POST",
        body,
        config,
        timeout: REQUEST_TIMEOUT,
      })
      const layers = normalizeLayers(response)
      if (!layers.length) throw new Error("接口未返回有效的图层结果。")

      const base = layers.find((item) => item.isBase)
      const record: LayersRecord = {
        kind: "layers",
        id: `layers-${crypto.randomUUID()}`,
        created: Date.now(),
        status: "succeeded",
        prompt: promptValue,
        model,
        params: {
          size: sizeMode,
          max_images: limit,
          text_recognition: textRecognition,
        },
        source: {
          name: sourceState.name,
          url: sourceState.kind === "url" ? sourceState.url : undefined,
        },
        size: base?.size || "",
        items: layers.map((item) => ({
          id: item.id,
          isBase: item.isBase,
          z_index: item.z_index,
          name: item.name,
          description: item.description,
          url: item.url,
          size: item.size,
          bounding_box: item.bounding_box,
          text_recognition: item.text_recognition,
        })),
      }

      applyLayers(layers, record, false)
      onRecord(record)
      toast(`拆分完成，共 ${layers.length - 1} 个图层。`)
    } catch (error) {
      resetResult()
      setResultError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  function clearSource() {
    setSourceState(null)
  }

  async function handleDownloadBase() {
    const url = items.find((item) => item.isBase)?.url
    if (!url) return
    setSavingBase(true)
    try {
      await saveToProject({
        kind: "layers",
        filename: `layers-${Date.now()}-base.png`,
        url,
      })
    } finally {
      setSavingBase(false)
    }
  }

  const statusBadge = busy
    ? "拆分中"
    : resultError
      ? "拆分失败"
      : items.length
        ? fromHistory
          ? "历史记录"
          : "拆分完成"
        : sourceState
          ? "待拆分"
          : "等待图片"

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
      <div className="flex flex-col gap-5">
        <Card size="sm" className="animate-rise">
          <CardHeader className="border-b">
            <CardTitle>图层分离参数</CardTitle>
            <CardDescription>单张 PNG / JPEG，自动识别文字与独立图层。</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <div className="space-y-2">
              <SectionTitle step={1} title="源图片" />
              <div
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/40 px-3 py-4 text-center"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  const files = Array.from(event.dataTransfer.files)
                  if (files.length > 1) toast("图层拆分仅支持一张图片，已使用第一张。")
                  void addFile(files[0])
                }}
              >
                <Upload className="size-5 text-brand-image" />
                <p className="text-xs text-muted-foreground">
                  拖拽或选择单张 PNG / JPEG，最大 30 MB
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus />
                  选择图片
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg"
                  className="hidden"
                  onChange={(event) => {
                    void addFile(event.target.files?.[0])
                    event.target.value = ""
                  }}
                />
              </div>

              <div className="flex gap-2">
                <Input
                  value={urlInput}
                  onChange={(event) => setUrlInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault()
                      void addUrl()
                    }
                  }}
                  placeholder="粘贴图片链接 https://..."
                  aria-label="图层源图片链接"
                />
                <Button type="button" variant="secondary" onClick={() => void addUrl()}>
                  <Link2 />
                  添加
                </Button>
              </div>

              {inputError ? (
                <p className="text-xs text-destructive">{inputError}</p>
              ) : null}

              {sourceState ? (
                <div className="flex items-start gap-2 rounded-lg border border-border bg-card p-2">
                  <img
                    src={sourceState.preview}
                    alt={sourceState.name}
                    className="size-14 shrink-0 rounded-md object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{sourceState.name}</p>
                    <p className="numeric text-[11px] text-muted-foreground">
                      {sourceState.width && sourceState.height
                        ? `${sourceState.width}×${sourceState.height} · `
                        : ""}
                      {sourceState.kind === "file" ? formatBytes(sourceState.size) : "链接图片"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={clearSource}
                    className="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="移除源图片"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ) : null}
            </div>

            <Separator />

            <div className="space-y-2">
              <SectionTitle step={2} title="提示词（可选）" />
              <Textarea
                value={prompt}
                onChange={(event) =>
                  setPrompt(event.target.value.slice(0, LAYER_LIMITS.promptLength))
                }
                placeholder="描述希望拆分的重点，例如：保留主体与全部文字，背景独立成层…"
                className="min-h-20 resize-y"
                maxLength={LAYER_LIMITS.promptLength}
              />
              <p className="text-right text-[11px] text-muted-foreground">
                <span className="numeric">
                  {prompt.length} / {LAYER_LIMITS.promptLength}
                </span>
              </p>
            </div>

            <div className="space-y-2">
              <SectionTitle step={3} title="输出尺寸" />
              <div className="grid grid-cols-4 gap-1.5">
                {LAYER_SIZE_OPTIONS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setSizeMode(item.value)}
                    className={cn(
                      "h-8 rounded-lg border text-xs font-medium transition-colors",
                      sizeMode === item.value
                        ? "border-brand-image bg-brand-image-soft text-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 items-end gap-3">
              <div className="space-y-2">
                <SectionTitle step={4} title="最大图层数" />
                <Input
                  type="number"
                  min={LAYER_LIMITS.maxImages.min}
                  max={LAYER_LIMITS.maxImages.max}
                  value={maxImages}
                  onChange={(event) => setMaxImages(event.target.value)}
                  className="numeric"
                />
                <p className="text-[11px] text-muted-foreground">范围 2–100，默认 30。</p>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                <Label htmlFor="layer-ocr" className="text-xs">
                  OCR 文字识别
                </Label>
                <Switch
                  id="layer-ocr"
                  checked={ocr}
                  onCheckedChange={(checked) => setOcr(checked === true)}
                />
              </div>
            </div>

            {formError ? (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </p>
            ) : null}

            <Button
              type="button"
              size="lg"
              className="w-full bg-brand-image text-white hover:bg-brand-image/90"
              disabled={busy}
              onClick={() => formRef.current?.requestSubmit()}
            >
              {busy ? <Loader2 className="animate-spin" /> : <Scissors />}
              {busy ? `正在拆分 · ${elapsed}s` : "开始拆分"}
            </Button>
          </CardContent>
        </Card>

        {records.length ? (
          <Card size="sm">
            <CardHeader className="border-b">
              <CardTitle className="flex items-center gap-1.5">
                <History className="size-4 text-brand-image" />
                历史拆分
              </CardTitle>
              <CardDescription>点击记录可复用参数并查看图层。</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-1.5">
              {records.slice(0, 6).map((record) => (
                <button
                  key={record.id}
                  type="button"
                  onClick={() => onRestore(record)}
                  className="rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors hover:border-border hover:bg-muted/60"
                >
                  <p className="truncate text-xs font-medium">
                    {record.prompt || "未填写提示词"}
                  </p>
                  <p className="numeric mt-0.5 text-[11px] text-muted-foreground">
                    {formatDate(record.created)} · {Math.max(record.items.length - 1, 0)} 个图层 ·{" "}
                    {record.params?.size || "auto"}
                  </p>
                </button>
              ))}
            </CardContent>
          </Card>
        ) : null}
      </div>

      <div className="flex flex-col gap-5">
        <form id="layer-form" ref={formRef} onSubmit={handleSubmit}>
          <Card size="sm" className="animate-rise">
            <CardHeader className="border-b">
              <div className="flex items-center justify-between gap-2">
                <CardTitle>拆分结果</CardTitle>
                <Badge
                  variant="outline"
                  className={cn(
                    "shrink-0",
                    items.length && !busy && !resultError
                      ? "border-brand-image/30 bg-brand-image-soft text-brand-image"
                      : ""
                  )}
                >
                  {statusBadge}
                </Badge>
              </div>
              <CardDescription>
                {resultParams
                  ? [
                      `尺寸 ${resultParams.size}`,
                      `${layerTotal} 个图层`,
                      resultParams.ocr ? "含 OCR" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "拆分后可在合成预览与原图之间对照检查。"}
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              {busy ? (
                <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-center">
                  <Loader2 className="size-7 animate-spin text-brand-image" />
                  <p className="text-sm font-medium">正在同步识别与拆分</p>
                  <p className="numeric text-xs text-muted-foreground">
                    已等待 {elapsed} 秒，请保持页面打开。
                  </p>
                </div>
              ) : resultError ? (
                <div className="flex min-h-64 flex-col items-center justify-center gap-2 text-center">
                  <p className="text-sm font-medium text-destructive">拆分失败</p>
                  <p className="max-w-md text-xs text-muted-foreground">{resultError}</p>
                </div>
              ) : items.length ? (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex gap-1.5">
                      {(
                        [
                          { value: "original", label: "原图" },
                          { value: "composite", label: "合成预览" },
                        ] as const
                      ).map((item) => (
                        <Button
                          key={item.value}
                          type="button"
                          size="xs"
                          variant={view === item.value ? "secondary" : "ghost"}
                          onClick={() => setView(item.value)}
                        >
                          {item.label}
                        </Button>
                      ))}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => void handleDownloadBase()}
                      disabled={savingBase}
                    >
                      <Download />
                      下载底图
                    </Button>
                  </div>

                  <LayerCanvas
                    layers={items}
                    hidden={hidden}
                    view={view}
                    sourceUrl={sourceState?.preview}
                  />

                  {missingBoxes ? (
                    <p className="rounded-lg bg-brand-image-soft px-3 py-2 text-[11px] text-brand-image">
                      {missingBoxes} 个图层缺少边界框信息，未在合成预览中显示；仍可在图层列表查看与下载。
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="flex min-h-64 flex-col items-center justify-center gap-2 text-center">
                  <div className="flex size-12 items-center justify-center rounded-full bg-brand-image-soft text-brand-image">
                    <Layers className="size-6" />
                  </div>
                  <p className="text-sm font-medium">拆分结果会显示在这里</p>
                  <p className="max-w-sm text-xs text-muted-foreground">
                    选择图片、设置最大图层数后开始拆分，支持底图与图层逐张下载。
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </form>

        {items.length ? (
          <Card size="sm" className="animate-rise">
            <CardHeader className="border-b">
              <CardTitle>图层面板</CardTitle>
              <CardDescription>{layerTotal} 个图层，可单独显示或隐藏。</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 lg:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
                <ul className="scrollbar-subtle flex max-h-[420px] flex-col gap-1 overflow-y-auto pr-1">
                  {items.map((layer) => {
                    const isHidden = hidden.has(layer.id)
                    return (
                      <li key={layer.id}>
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedId(layer.id)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault()
                              setSelectedId(layer.id)
                            }
                          }}
                          className={cn(
                            "flex cursor-pointer items-center gap-2 rounded-lg border p-1.5 transition-colors",
                            selectedId === layer.id
                              ? "border-brand-image bg-brand-image-soft"
                              : "border-transparent hover:border-border hover:bg-muted/60"
                          )}
                        >
                          <img
                            src={layer.url}
                            alt={layer.name}
                            className="size-9 shrink-0 rounded-md bg-muted object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium">
                              {layer.isBase ? `${layer.name}（底图）` : layer.name}
                            </p>
                            <p className="numeric truncate text-[10px] text-muted-foreground">
                              {layer.size || "尺寸未知"} · 层级 {layer.z_index}
                              {isHidden ? " · 已隐藏" : ""}
                            </p>
                          </div>
                          {layer.isBase ? null : (
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation()
                                toggleLayer(layer.id)
                              }}
                              className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-background hover:text-foreground"
                              aria-label={`${isHidden ? "显示" : "隐藏"} ${layer.name}`}
                            >
                              {isHidden ? "显示" : "隐藏"}
                            </button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>

                <LayerDetail layer={selected} />
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  )
}
