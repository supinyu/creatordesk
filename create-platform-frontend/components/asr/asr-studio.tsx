"use client"

import { useEffect, useRef, useState } from "react"
import type { ChangeEvent, DragEvent } from "react"
import {
  AudioLines,
  Copy,
  Download,
  FileText,
  Loader2,
  Upload,
  X,
} from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { useStudioConfig } from "@/hooks/use-studio-config"
import {
  errorMessage,
  loadAsrConfig,
  transcribeAudio,
} from "@/lib/api-client"
import { saveToProject } from "@/lib/download"
import {
  ASR_ACCEPT,
  ASR_MAX_BYTES,
  ASR_PROVIDERS,
  DEFAULT_ASR_MODEL,
  DEFAULT_ASR_PROVIDER,
} from "@/lib/constants"
import type { AsrConfig, AsrProvider, AsrResult } from "@/lib/types"
import { formatBytes } from "@/lib/validate"
import { cn } from "@/lib/utils"

const FORMAT_HINT = "WAV / MP3 / M4A / AAC / OGG / FLAC / WEBM"

function providerLabel(provider: AsrProvider): string {
  return ASR_PROVIDERS.find((item) => item.value === provider)?.label ?? provider
}

function pad(value: number): string {
  return String(value).padStart(2, "0")
}

/** 毫秒转时间轴：一小时内用 mm:ss.mmm，超过一小时用 hh:mm:ss,mmm。 */
function formatTimestamp(ms: number): string {
  const total = Math.max(0, Math.round(Number.isFinite(ms) ? ms : 0))
  const hours = Math.floor(total / 3_600_000)
  const minutes = Math.floor(total / 60_000) % 60
  const seconds = Math.floor(total / 1000) % 60
  const millis = String(total % 1000).padStart(3, "0")
  return hours > 0
    ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${millis}`
    : `${pad(minutes)}:${pad(seconds)}.${millis}`
}

function fileStamp(timestamp: number): string {
  const date = new Date(timestamp)
  return [
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`,
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`,
  ].join("-")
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
        <span className="numeric flex size-5 items-center justify-center rounded-full bg-brand-audio-soft text-[11px] font-semibold text-brand-audio">
          {step}
        </span>
        <h3 className="text-sm font-medium">{title}</h3>
      </div>
      {hint ? <span className="numeric text-xs text-muted-foreground">{hint}</span> : null}
    </div>
  )
}

export function AsrStudio() {
  const {
    config: studioConfig,
    hasAsrKey,
    saveConfig,
  } = useStudioConfig()
  const [providerOverride, setProviderOverride] = useState<AsrProvider | null>(
    null,
  )
  const [config, setConfig] = useState<AsrConfig | null>(null)
  const [model, setModel] = useState<string>(
    studioConfig.asrModel ?? DEFAULT_ASR_MODEL,
  )
  const [file, setFile] = useState<File | null>(null)
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<AsrResult | null>(null)
  const [savingSrt, setSavingSrt] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const objectUrlRef = useRef<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  // 配置页指定的默认服务商优先；用户手动切换后用本地选择，未接入的服务商回退 Qwen。
  const preferredProvider =
    providerOverride ?? studioConfig.asrProvider ?? DEFAULT_ASR_PROVIDER
  const provider: AsrProvider = ASR_PROVIDERS.find(
    (item) => item.value === preferredProvider,
  )?.available
    ? preferredProvider
    : DEFAULT_ASR_PROVIDER
  const activeConfig = config?.provider === provider ? config : null
  const maxBytes = activeConfig?.maxBytes ?? ASR_MAX_BYTES
  const maxMb = Math.round(maxBytes / (1024 * 1024))
  const acceptedTypes = activeConfig?.acceptedTypes?.length
    ? activeConfig.acceptedTypes
    : ASR_ACCEPT.split(",")
  const serverModel = activeConfig?.model?.trim() ?? ""
  const baseModels = activeConfig?.models?.length
    ? activeConfig.models
    : [{ value: DEFAULT_ASR_MODEL, label: "Qwen Audio 3.1 ASR Flash" }]
  const modelOptions =
    serverModel && !baseModels.some((item) => item.value === serverModel)
      ? [...baseModels, { value: serverModel, label: serverModel }]
      : baseModels
  const label = providerLabel(provider)

  useEffect(() => {
    let cancelled = false
    loadAsrConfig(provider)
      .then((value) => {
        if (cancelled || !value) return
        setConfig(value)
        setModel((prev) =>
          value.models?.some((item) => item.value === prev)
            ? prev
            : value.model || DEFAULT_ASR_MODEL,
        )
      })
      .catch(() => {
        /* 配置读取失败时保持本地默认值，不阻塞页面 */
      })
    return () => {
      cancelled = true
    }
  }, [provider])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
    }
  }, [])

  function releaseObjectUrl() {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
    setObjectUrl(null)
  }

  function handleProviderChange(next: AsrProvider) {
    if (next === provider) return
    const entry = ASR_PROVIDERS.find((item) => item.value === next)
    if (!entry?.available) return
    abortRef.current?.abort()
    abortRef.current = null
    setBusy(false)
    setResult(null)
    setError("")
    setProviderOverride(next)
    saveConfig({ ...studioConfig, asrProvider: next })
  }

  function acceptFile(next: File) {
    const trimmed = next.size
    if (!trimmed) {
      setError("音频文件为空，请重新选择。")
      return
    }
    if (trimmed > maxBytes) {
      setError(`音频不能超过 ${maxMb} MB。`)
      return
    }
    if (!acceptedTypes.includes(next.type)) {
      setError(`音频格式暂不支持，请上传 ${FORMAT_HINT}。`)
      return
    }

    abortRef.current?.abort()
    abortRef.current = null
    setBusy(false)
    releaseObjectUrl()
    const url = URL.createObjectURL(next)
    objectUrlRef.current = url
    setObjectUrl(url)
    setFile(next)
    setResult(null)
    setError("")
  }

  function handleInput(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0]
    event.target.value = ""
    if (next) acceptFile(next)
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    const next = event.dataTransfer.files?.[0]
    if (next) acceptFile(next)
  }

  function handleClear() {
    abortRef.current?.abort()
    abortRef.current = null
    setBusy(false)
    releaseObjectUrl()
    setFile(null)
    setResult(null)
    setError("")
  }

  async function handleTranscribe() {
    if (busy) return
    if (!file) {
      toast.error("请先选择需要识别的音频")
      return
    }
    if (!hasAsrKey) {
      toast.error(
        "请先在「API 配置 → 语音识别」中填写 DashScope API Key，或在后端 .env 配置",
      )
      return
    }
    if (file.size > maxBytes) {
      setError(`音频不能超过 ${maxMb} MB。`)
      return
    }

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true)
    setError("")

    try {
      const value = await transcribeAudio(file, {
        provider,
        model,
        asrKey: studioConfig.asrKey,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (!value.text?.trim() && !value.segments?.length) {
        throw new Error("未识别到语音内容，请更换音频后重试。")
      }
      setResult(value)
      toast.success("识别完成")
    } catch (transcribeError) {
      if (controller.signal.aborted) return
      toast.error(errorMessage(transcribeError))
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setBusy(false)
      }
    }
  }

  async function handleCopy() {
    if (!result?.text) return
    try {
      await navigator.clipboard.writeText(result.text)
      toast.success("文本已复制")
    } catch {
      toast.error("复制失败，请手动选择文本复制。")
    }
  }

  async function handleDownload() {
    if (!result?.srt) return
    setSavingSrt(true)
    try {
      await saveToProject({
        kind: "subtitle",
        filename: `subtitle-${fileStamp(Date.now())}.srt`,
        text: result.srt,
      })
    } finally {
      setSavingSrt(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-brand-audio-soft text-brand-audio">
              <AudioLines className="size-4" />
            </span>
            <h1 className="text-2xl font-semibold tracking-tight">语音识别</h1>
            <Badge variant="outline" className="border-brand-audio/30 text-brand-audio">
              {label}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            上传音频，生成带时间戳的 SRT 字幕
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          支持 {FORMAT_HINT}，单个文件不超过 {maxMb} MB
        </p>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        <Card size="sm" className="animate-rise">
          <CardHeader className="border-b">
            <CardTitle>识别参数</CardTitle>
            <CardDescription>
              选择服务商与模型，上传音频后开始识别。
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            {!hasAsrKey ? (
              <Alert variant="destructive">
                <AlertTitle>未配置语音识别密钥</AlertTitle>
                <AlertDescription>
                  请先在「API 配置 → 语音识别」中填写 DashScope API Key，或在后端
                  .env 配置。
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="space-y-2">
              <SectionTitle step={1} title="服务商" hint={label} />
              <Select
                value={provider}
                onValueChange={(value) =>
                  handleProviderChange(value as AsrProvider)
                }
              >
                <SelectTrigger className="w-full" aria-label="选择语音识别服务商">
                  <SelectValue placeholder="选择服务商" />
                </SelectTrigger>
                <SelectContent>
                  {ASR_PROVIDERS.map((item) => (
                    <SelectItem
                      key={item.value}
                      value={item.value}
                      disabled={!item.available}
                    >
                      {item.available ? item.label : `${item.label}（即将支持）`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Separator />

            <div className="space-y-2">
              <SectionTitle step={2} title="模型" hint={model} />
              <Select value={model} onValueChange={setModel}>
                <SelectTrigger className="w-full" aria-label="选择语音识别模型">
                  <SelectValue placeholder="选择模型" />
                </SelectTrigger>
                <SelectContent>
                  {modelOptions.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Separator />

            <div className="space-y-2">
              <SectionTitle
                step={3}
                title="音频"
                hint={file ? formatBytes(file.size) : `不超过 ${maxMb} MB`}
              />
              <input
                ref={inputRef}
                id="asr-audio-file"
                type="file"
                accept={ASR_ACCEPT}
                className="sr-only"
                onChange={handleInput}
              />
              {file ? (
                <div className="rounded-xl border border-border bg-background p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate text-sm font-medium" title={file.name}>
                        {file.name}
                      </p>
                      <p className="numeric text-[11px] text-muted-foreground">
                        {formatBytes(file.size)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="清除已选音频"
                      className="shrink-0 text-muted-foreground hover:text-destructive"
                      onClick={handleClear}
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                  {objectUrl ? (
                    <audio
                      controls
                      src={objectUrl}
                      className="mt-2.5 w-full"
                      aria-label="试听待识别音频"
                    />
                  ) : null}
                  <div className="mt-2 flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => inputRef.current?.click()}
                    >
                      <Upload />
                      重新选择
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground"
                      onClick={handleClear}
                    >
                      清除
                    </Button>
                  </div>
                </div>
              ) : (
                <label
                  htmlFor="asr-audio-file"
                  onDragOver={(event) => {
                    event.preventDefault()
                    setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  className={cn(
                    "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed bg-muted/20 px-4 py-8 text-center transition-colors",
                    "hover:border-brand-audio/50 hover:bg-brand-audio-soft/40",
                    dragging && "border-brand-audio bg-brand-audio-soft",
                  )}
                >
                  <span className="grid size-8 place-items-center rounded-full bg-background text-brand-audio ring-1 ring-border">
                    <Upload className="size-4" />
                  </span>
                  <span className="text-xs font-medium text-foreground">
                    拖拽音频到这里，或点击选择文件
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {FORMAT_HINT} · 不超过 {maxMb} MB
                  </span>
                </label>
              )}
              {error ? (
                <p role="alert" className="text-xs text-destructive">
                  {error}
                </p>
              ) : null}
            </div>

            <Button
              type="button"
              size="lg"
              className="w-full bg-brand-audio text-white hover:bg-brand-audio/90 dark:text-neutral-950"
              onClick={() => void handleTranscribe()}
              disabled={busy || !hasAsrKey || !file}
            >
              {busy ? <Loader2 className="animate-spin" /> : <AudioLines />}
              {busy ? "识别中…" : "开始识别"}
            </Button>
          </CardContent>
        </Card>

        <Card size="sm" className="animate-rise min-h-[460px]">
          <CardHeader className="border-b">
            <CardTitle>识别结果</CardTitle>
            {result ? (
              <CardAction className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleCopy()}
                >
                  <Copy />
                  复制
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleDownload()}
                  disabled={!result.srt || savingSrt}
                >
                  <Download />
                  下载 SRT
                </Button>
              </CardAction>
            ) : null}
            <CardDescription>
              {result
                ? `${result.model} · ${result.segments?.length ?? 0} 段 · 总时长 ${formatTimestamp(result.durationMs ?? 0)}`
                : "仅保留在当前会话，刷新页面后清空。"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {busy ? (
              <div className="mb-3 flex items-center gap-2 rounded-lg bg-brand-audio-soft px-3 py-2 text-xs text-brand-audio">
                <Loader2 className="size-3.5 animate-spin" />
                正在识别音频，请稍候…
              </div>
            ) : null}

            {result ? (
              <div className="flex flex-col gap-4">
                <div className="space-y-1.5">
                  <h3 className="text-xs font-medium text-muted-foreground">
                    完整文本
                  </h3>
                  <p className="max-h-48 overflow-y-auto rounded-lg border border-border bg-muted/20 p-3 text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {result.text || "—"}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-medium text-muted-foreground">
                      分段时间轴
                    </h3>
                    <Badge variant="secondary" className="font-normal">
                      {result.segments?.length ?? 0} 段
                    </Badge>
                  </div>
                  {result.segments?.length ? (
                    <ul className="flex max-h-[420px] flex-col gap-1.5 overflow-y-auto pr-1">
                      {result.segments.map((segment) => (
                        <li
                          key={segment.index}
                          className="rounded-lg border border-border bg-background p-2.5"
                        >
                          <p className="numeric text-[11px] text-muted-foreground">
                            <span className="font-semibold text-brand-audio">
                              {segment.index}
                            </span>
                            {" · "}
                            {formatTimestamp(segment.startMs)} –{" "}
                            {formatTimestamp(segment.endMs)}
                          </p>
                          <p className="mt-1 text-sm leading-relaxed">
                            {segment.text}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      该音频没有返回分段，可下载完整文本对应的 SRT。
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex min-h-[380px] flex-col items-center justify-center gap-2 text-center">
                <div className="flex size-12 items-center justify-center rounded-full bg-brand-audio-soft text-brand-audio">
                  <FileText className="size-6" />
                </div>
                <p className="text-sm font-medium">识别结果会显示在这里</p>
                <p className="max-w-xs text-xs text-muted-foreground">
                  上传音频并开始识别，可查看全文、分段时间轴并下载 SRT 字幕。
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
