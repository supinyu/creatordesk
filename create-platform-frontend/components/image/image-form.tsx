"use client"

/* eslint-disable @next/next/no-img-element */
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import {
  Copy,
  Download,
  ExternalLink,
  ImageIcon,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  Sparkles,
  Upload,
  X,
} from "lucide-react"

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
import {
  IMAGE_BACKGROUNDS,
  IMAGE_LIMITS,
  IMAGE_RATIOS,
  IMAGE_RESOLUTIONS,
  DEFAULT_IMAGE_MODEL,
  type ImageResolution,
} from "@/lib/constants"
import { loadDraft, saveDraft } from "@/lib/storage"
import { saveToProject } from "@/lib/download"
import type { ImageGenerationResult, ImageRecord } from "@/lib/types"
import {
  fileAsDataUrl,
  formatBytes,
  imageDimensions,
  imageSizeFor,
  safeMediaUrl,
  validateImageReference,
} from "@/lib/validate"
import { cn } from "@/lib/utils"

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"])
const ACCEPT = "image/jpeg,image/png,image/webp"
const MAX_REFERENCE_BYTES = 30 * 1024 * 1024
const REQUEST_TIMEOUT = 300_000

interface ReferenceItem {
  id: string
  kind: "file" | "url"
  name: string
  size: number
  width: number
  height: number
  preview: string
  file?: File
  url?: string
}

interface ImageResult {
  url: string
  size?: string
  outputFormat: string
  background: string
}

export interface ImageFormProps {
  onRecord: (record: ImageRecord) => void
  onSendToLayers: (url: string) => void
  promptParam?: string
  promptKey?: string
  ratioParam?: string
  resolutionParam?: string
  restore?: { record: ImageRecord; nonce: number } | null
}

function referenceName(url: string): string {
  try {
    const pathname = new URL(url).pathname
    const name = decodeURIComponent(pathname.split("/").filter(Boolean).pop() || "")
    return name || "链接图片"
  } catch {
    return "链接图片"
  }
}

function backgroundLabel(value?: string): string {
  return IMAGE_BACKGROUNDS.find((item) => item.value === value)?.label ?? value ?? "—"
}

function SectionTitle({
  step,
  title,
  hint,
}: {
  step: number
  title: string
  hint?: string
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <div className="flex items-center gap-2">
        <span className="numeric flex size-5 items-center justify-center rounded-full bg-brand-image-soft text-[11px] font-semibold text-brand-image">
          {step}
        </span>
        <h3 className="text-sm font-medium">{title}</h3>
      </div>
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </div>
  )
}

export function ImageForm({
  onRecord,
  onSendToLayers,
  promptParam,
  promptKey,
  ratioParam,
  resolutionParam,
  restore,
}: ImageFormProps) {
  const { config, hasKey, openSettings, imageModelLabel } = useStudioConfig()

  const [prompt, setPrompt] = useState("")
  const [ratio, setRatio] = useState(
    IMAGE_RATIOS.some((item) => item.value === ratioParam) ? (ratioParam as string) : "1:1"
  )
  const [resolution, setResolution] = useState<ImageResolution>(
    IMAGE_RESOLUTIONS.includes(resolutionParam as ImageResolution)
      ? (resolutionParam as ImageResolution)
      : "1K"
  )
  const [outputFormat, setOutputFormat] = useState<"png" | "jpeg">("png")
  const [background, setBackground] = useState("auto")
  const [watermark, setWatermark] = useState(false)

  const [references, setReferences] = useState<ReferenceItem[]>([])
  const [referenceError, setReferenceError] = useState("")
  const [urlInput, setUrlInput] = useState("")
  const [addingUrl, setAddingUrl] = useState(false)

  const [busy, setBusy] = useState(false)
  const [startedAt, setStartedAt] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [formError, setFormError] = useState("")
  const [resultError, setResultError] = useState("")
  const [result, setResult] = useState<ImageResult | null>(null)
  const [resultPrompt, setResultPrompt] = useState("")
  const [resultDims, setResultDims] = useState<{ width: number; height: number } | null>(null)
  const [notFoundToken, setNotFoundToken] = useState(false)
  const [saving, setSaving] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const promptRef = useRef<HTMLTextAreaElement>(null)
  const appliedPromptKey = useRef("")

  const size = imageSizeFor(ratio, resolution)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const draft = await loadDraft()
      if (cancelled || !draft) return
      setPrompt(draft.slice(0, IMAGE_LIMITS.promptLength))
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!promptParam || !promptKey || appliedPromptKey.current === promptKey) return
    appliedPromptKey.current = promptKey
    setPrompt(promptParam.slice(0, IMAGE_LIMITS.promptLength))
  }, [promptParam, promptKey])

  useEffect(() => {
    if (!restore) return
    const record = restore.record
    setPrompt(record.prompt ?? "")
    if (record.params?.ratio && IMAGE_RATIOS.some((item) => item.value === record.params.ratio)) {
      setRatio(record.params.ratio)
    }
    if (
      record.params?.resolution &&
      IMAGE_RESOLUTIONS.includes(record.params.resolution as ImageResolution)
    ) {
      setResolution(record.params.resolution as ImageResolution)
    }
    if (record.params?.output_format === "jpeg" || record.params?.output_format === "png") {
      setOutputFormat(record.params.output_format)
    }
    if (record.params?.background) setBackground(record.params.background)
    if (typeof record.params?.watermark === "boolean") setWatermark(record.params.watermark)
    if (record.url) {
      setResult({
        url: record.url,
        size: record.size,
        outputFormat: record.output_format || record.params?.output_format || "png",
        background: record.background || record.params?.background || "auto",
      })
      setResultDims(null)
      setNotFoundToken(false)
    }
    setFormError("")
    setResultError("")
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

  function updatePrompt(value: string) {
    setPrompt(value)
    void saveDraft(value).catch(() => undefined)
  }

  function updateBackground(value: string) {
    setBackground(value)
    if (value === "transparent" && outputFormat !== "png") {
      setOutputFormat("png")
      toast("透明背景仅支持 PNG，已自动切换为 PNG。")
    }
  }

  function updateFormat(value: "png" | "jpeg") {
    if (value === "jpeg" && background === "transparent") {
      toast("透明背景仅支持 PNG，请先切换背景后再选择 JPEG。")
      return
    }
    setOutputFormat(value)
    setFormError("")
  }

  async function addFiles(files: FileList | File[]) {
    const incoming = Array.from(files)
    if (!incoming.length) return
    let count = references.length
    for (const file of incoming) {
      if (count >= IMAGE_LIMITS.references) {
        setReferenceError(`最多添加 ${IMAGE_LIMITS.references} 张参考图。`)
        break
      }
      if (!ALLOWED_TYPES.has(file.type)) {
        setReferenceError(`${file.name} 仅支持 JPG、PNG、WebP 格式。`)
        break
      }
      if (file.size > MAX_REFERENCE_BYTES) {
        setReferenceError(`${file.name} 超过 ${formatBytes(MAX_REFERENCE_BYTES)}。`)
        break
      }
      try {
        const preview = URL.createObjectURL(file)
        const dims = await imageDimensions(preview)
        validateImageReference(dims.width, dims.height, file.name)
        setReferences((prev) => [
          ...prev,
          {
            id: `ref-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
            kind: "file",
            name: file.name,
            size: file.size,
            width: dims.width,
            height: dims.height,
            preview,
            file,
          },
        ])
        count += 1
        setReferenceError("")
      } catch (error) {
        setReferenceError(errorMessage(error))
        break
      }
    }
  }

  async function addUrl() {
    const raw = urlInput.trim()
    if (!raw) return
    const url = safeMediaUrl(raw)
    if (!url) {
      setReferenceError("请输入 http(s) 图片链接。")
      return
    }
    if (references.some((item) => item.url === url)) {
      setReferenceError("该图片链接已添加。")
      return
    }
    if (references.length >= IMAGE_LIMITS.references) {
      setReferenceError(`最多添加 ${IMAGE_LIMITS.references} 张参考图。`)
      return
    }
    setAddingUrl(true)
    const name = referenceName(url)
    try {
      const dims = await imageDimensions(url)
      validateImageReference(dims.width, dims.height, name)
      setReferences((prev) => [
        ...prev,
        {
          id: `ref-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
          kind: "url",
          name,
          size: 0,
          width: dims.width,
          height: dims.height,
          preview: url,
          url,
        },
      ])
      setUrlInput("")
      setReferenceError("")
    } catch (error) {
      setReferenceError(errorMessage(error))
    } finally {
      setAddingUrl(false)
    }
  }

  function removeReference(id: string) {
    setReferences((prev) => prev.filter((item) => item.id !== id))
  }

  async function buildImagePayload(): Promise<string | string[] | undefined> {
    if (!references.length) return undefined
    const files = references.filter((item) => item.kind === "file" && item.file)
    let estimated = 0
    for (const item of files) {
      estimated += Math.ceil((item.file?.size ?? 0) * (4 / 3))
    }
    if (estimated > IMAGE_LIMITS.maxBodyBytes) {
      throw new Error(
        "参考图总大小超过本地 64 MB 请求上限，请减少图片数量、压缩后重试，或改用图片链接。"
      )
    }
    const values: string[] = []
    for (const item of references) {
      if (item.kind === "file" && item.file) {
        values.push(await fileAsDataUrl(item.file))
      } else if (item.url) {
        values.push(item.url)
      }
    }
    if (!values.length) return undefined
    return values.length === 1 ? values[0] : values
  }

  async function handleGenerate() {
    if (busy) return
    setFormError("")
    setResultError("")

    const trimmed = prompt.trim()
    if (!trimmed) {
      setFormError("请填写图片提示词。")
      return
    }
    if (!size) {
      setFormError("当前画幅与分辨率没有可用尺寸，请重新选择。")
      return
    }
    if (!hasKey) {
      openSettings()
      setFormError("请先配置 API Key，再使用图片创作。")
      return
    }

    setBusy(true)
    setStartedAt(Date.now())
    setElapsed(0)
    try {
      const image = await buildImagePayload()
      const model = config.imageModel || DEFAULT_IMAGE_MODEL
      const body: Record<string, unknown> = {
        model,
        prompt: trimmed,
        size,
        output_format: outputFormat,
        background,
        watermark,
        response_format: "url",
      }
      if (image) body.image = image

      const response = await apiRequest<ImageGenerationResult>("images/generations", {
        method: "POST",
        body,
        config,
        timeout: REQUEST_TIMEOUT,
      })
      const item = response.data?.find((entry) => safeMediaUrl(entry.url))
      const url = safeMediaUrl(item?.url)
      if (!item || !url) throw new Error("接口未返回有效的图片链接。")

      const record: ImageRecord = {
        kind: "image",
        id: `image-${Date.now()}`,
        created: Date.now(),
        status: "succeeded",
        prompt: trimmed,
        model,
        params: {
          ratio,
          resolution,
          size,
          output_format: outputFormat,
          background,
          watermark,
        },
        references: references.map((reference) => ({
          kind: reference.kind,
          name: reference.name,
          url: reference.kind === "url" ? reference.url : undefined,
        })),
        url,
        size: item.size,
        output_format: item.output_format || outputFormat,
        background: item.background || background,
      }

      setResult({
        url,
        size: item.size,
        outputFormat: record.output_format || outputFormat,
        background: record.background || background,
      })
      setResultDims(null)
      setNotFoundToken(false)
      setResultPrompt(trimmed)
      onRecord(record)
      toast("图片生成完成，链接 24 小时内有效。")
    } catch (error) {
      setResultError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  function handleReusePrompt() {
    const value = resultPrompt || prompt
    if (!value) {
      toast("当前没有可复用的提示词。")
      return
    }
    updatePrompt(value)
    setFormError("")
    promptRef.current?.focus()
    toast("已复用提示词，可修改后再次生成。")
  }

  function handleSendToLayers() {
    if (!result?.url) {
      setFormError("请先生成一张图片。")
      return
    }
    onSendToLayers(result.url)
  }

  async function handleDownload() {
    if (!result?.url) return
    setSaving(true)
    try {
      await saveToProject({
        kind: "image",
        filename: `image-${Date.now()}.${(result.outputFormat || "png").toLowerCase()}`,
        url: result.url,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)]">
      <Card size="sm" className="animate-rise">
        <CardHeader className="border-b">
          <CardTitle>图片参数</CardTitle>
          <CardDescription>文本生成图片，支持 0–10 张参考图。</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="space-y-2">
            <SectionTitle
              step={1}
              title="参考图"
              hint={`${references.length} / ${IMAGE_LIMITS.references} 张`}
            />
            <div
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/40 px-3 py-4 text-center"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault()
                void addFiles(event.dataTransfer.files)
              }}
            >
              <Upload className="size-5 text-brand-image" />
              <p className="text-xs text-muted-foreground">
                拖拽或选择本地 JPG / PNG / WebP，单图不超过 30 MB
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
                accept={ACCEPT}
                multiple
                className="hidden"
                onChange={(event) => {
                  if (event.target.files) void addFiles(event.target.files)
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
                aria-label="参考图链接"
              />
              <Button
                type="button"
                variant="secondary"
                size="default"
                onClick={() => void addUrl()}
                disabled={addingUrl}
              >
                {addingUrl ? <Loader2 className="animate-spin" /> : <Link2 />}
                添加
              </Button>
            </div>
            {referenceError ? (
              <p role="alert" className="text-xs text-destructive">
                {referenceError}
              </p>
            ) : null}
            {references.length ? (
              <div className="grid grid-cols-2 gap-2">
                {references.map((reference, index) => (
                  <div
                    key={reference.id}
                    className="group relative flex gap-2 rounded-lg border border-border bg-card p-1.5"
                  >
                    <img
                      src={reference.preview}
                      alt={reference.name}
                      className="size-12 shrink-0 rounded-md object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{reference.name}</p>
                      <p className="numeric text-[11px] text-muted-foreground">
                        {reference.width}×{reference.height}
                      </p>
                      <p className="numeric text-[11px] text-muted-foreground">
                        {reference.size ? formatBytes(reference.size) : "链接图片"}
                      </p>
                    </div>
                    <span className="numeric absolute top-1 left-1 flex size-4 items-center justify-center rounded-full bg-foreground/75 text-[10px] text-background">
                      {index + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeReference(reference.id)}
                      className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-background/90 text-muted-foreground opacity-0 ring-1 ring-foreground/10 transition-opacity group-hover:opacity-100 hover:text-foreground"
                      aria-label={`移除 ${reference.name}`}
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <Separator />

          <div className="space-y-2">
            <SectionTitle
              step={2}
              title="提示词"
              hint={`${prompt.length} / ${IMAGE_LIMITS.promptLength}`}
            />
            <Textarea
              ref={promptRef}
              value={prompt}
              onChange={(event) =>
                updatePrompt(event.target.value.slice(0, IMAGE_LIMITS.promptLength))
              }
              placeholder="描述画面主体、风格、光线与构图…"
              className="min-h-28 resize-y"
              maxLength={IMAGE_LIMITS.promptLength}
            />
          </div>

          <div className="space-y-2">
            <SectionTitle step={3} title="画幅与分辨率" />
            <div className="grid grid-cols-4 gap-1.5">
              {IMAGE_RATIOS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setRatio(item.value)}
                  className={cn(
                    "h-8 rounded-lg border text-xs font-medium transition-colors",
                    ratio === item.value
                      ? "border-brand-image bg-brand-image-soft text-foreground"
                      : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              {IMAGE_RESOLUTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setResolution(item)}
                  className={cn(
                    "h-8 flex-1 rounded-lg border text-xs font-medium transition-colors",
                    resolution === item
                      ? "border-brand-image bg-brand-image-soft text-foreground"
                      : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {item}
                </button>
              ))}
            </div>
            <p className="numeric rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground">
              输出尺寸 size = {size || "—"}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <SectionTitle step={4} title="输出格式" />
              <div className="flex gap-1.5">
                {(["png", "jpeg"] as const).map((format) => (
                  <button
                    key={format}
                    type="button"
                    onClick={() => updateFormat(format)}
                    className={cn(
                      "h-8 flex-1 rounded-lg border text-xs font-medium uppercase transition-colors",
                      outputFormat === format
                        ? "border-brand-image bg-brand-image-soft text-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    {format}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <SectionTitle step={5} title="背景" />
              <div className="flex flex-wrap gap-1.5">
                {IMAGE_BACKGROUNDS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => updateBackground(item.value)}
                    className={cn(
                      "h-8 flex-1 rounded-lg border px-2 text-xs font-medium whitespace-nowrap transition-colors",
                      background === item.value
                        ? "border-brand-image bg-brand-image-soft text-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
            <div>
              <Label htmlFor="watermark" className="text-sm">
                添加水印
              </Label>
              <p className="text-xs text-muted-foreground">在图片角落添加模型水印。</p>
            </div>
            <Switch
              id="watermark"
              checked={watermark}
              onCheckedChange={(checked) => setWatermark(checked === true)}
            />
          </div>

          {formError ? (
            <p
              role="alert"
              className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {formError}
            </p>
          ) : null}

          <Button
            type="button"
            size="lg"
            className="w-full bg-brand-image text-white hover:bg-brand-image/90"
            onClick={() => void handleGenerate()}
            disabled={busy}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {busy ? `生成中 · ${elapsed}s` : "开始生成"}
          </Button>
        </CardContent>
      </Card>

      <Card size="sm" className="animate-rise min-h-[460px]">
        <CardHeader className="border-b">
          <CardTitle>生成结果</CardTitle>
          <CardDescription>同步生成，链接 24 小时内有效。</CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          {busy ? (
            <div className="flex min-h-[380px] flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="size-7 animate-spin text-brand-image" />
              <p className="text-sm font-medium">图片生成中，正在同步处理</p>
              <p className="numeric text-xs text-muted-foreground">
                已等待 {elapsed} 秒，请保持页面打开。
              </p>
            </div>
          ) : result ? (
            <div className="flex flex-col gap-4">
              <div
                className={cn(
                  "overflow-hidden rounded-xl ring-1 ring-foreground/10",
                  result.background === "transparent" ? "checkerboard" : "bg-muted"
                )}
              >
                {notFoundToken ? (
                  <div className="flex min-h-56 items-center justify-center px-6 py-10 text-center text-sm text-muted-foreground">
                    图片加载失败，链接可能已过期，请重新生成。
                  </div>
                ) : (
                  <img
                    src={result.url}
                    alt={prompt || "图片生成结果"}
                    className="mx-auto max-h-[540px] w-full object-contain"
                    onLoad={(event) =>
                      setResultDims({
                        width: event.currentTarget.naturalWidth,
                        height: event.currentTarget.naturalHeight,
                      })
                    }
                    onError={() => setNotFoundToken(true)}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{imageModelLabel}</Badge>
                <Badge variant="secondary" className="numeric">
                  {resultDims ? `${resultDims.width}×${resultDims.height}` : result.size || size}
                </Badge>
                <Badge variant="secondary" className="uppercase">
                  {result.outputFormat}
                </Badge>
                <Badge variant="secondary">{backgroundLabel(result.background)}</Badge>
              </div>

              <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-3 text-xs sm:grid-cols-4">
                <div>
                  <dt className="text-muted-foreground">实际尺寸</dt>
                  <dd className="numeric mt-0.5 font-medium">
                    {resultDims ? `${resultDims.width}×${resultDims.height}` : result.size || size}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">格式</dt>
                  <dd className="mt-0.5 font-medium uppercase">{result.outputFormat}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">背景</dt>
                  <dd className="mt-0.5 font-medium">{backgroundLabel(result.background)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">画幅 / 分辨率</dt>
                  <dd className="mt-0.5 font-medium">
                    {ratio} · {resolution}
                  </dd>
                </div>
              </dl>

              <p className="text-xs text-muted-foreground">
                图片链接 24 小时内有效，请及时下载或另存。
              </p>

              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm">
                  <a href={result.url} target="_blank" rel="noreferrer">
                    <ExternalLink />
                    打开图片
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleDownload()}
                  disabled={saving}
                >
                  <Download />
                  下载
                </Button>
                <Button variant="ghost" size="sm" onClick={handleReusePrompt}>
                  <Copy />
                  复用提示词
                </Button>
                <Button
                  size="sm"
                  className="bg-brand-image text-white hover:bg-brand-image/90"
                  onClick={handleSendToLayers}
                >
                  <Layers />
                  送去图层分离
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[380px] flex-col items-center justify-center gap-2 text-center">
              <div className="flex size-12 items-center justify-center rounded-full bg-brand-image-soft text-brand-image">
                <ImageIcon className="size-6" />
              </div>
              <p className="text-sm font-medium">生成结果会显示在这里</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                填写提示词并选择画幅与分辨率后开始生成，支持查看实际像素与元信息。
              </p>
            </div>
          )}

          {resultError ? (
            <p
              role="alert"
              className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {resultError}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
