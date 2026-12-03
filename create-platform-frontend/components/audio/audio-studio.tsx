"use client"

/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useRef, useState } from "react"
import { AudioLines, Download, Loader2, Sparkles, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import { useStudioConfig } from "@/hooks/use-studio-config"
import { errorMessage, loadAudioConfig, synthesizeSpeech, synthesizeSpeechWithTimeline } from "@/lib/api-client"
import {
  AUDIO_RATE,
  AUDIO_SAMPLE_TEXTS,
  AUDIO_TEXT_LIMIT,
  AUDIO_VOICES,
  AUDIO_VOLUME,
  DEFAULT_DOUBAO3_SPEAKER,
  DEFAULT_DOUBAO_SPEAKER,
  DEFAULT_TTS_PROVIDER,
  DEFAULT_TTS_VOICE,
  DOUBAO3_VOICES,
  DOUBAO_VOICES,
  TTS_PROVIDERS,
} from "@/lib/constants"
import { loadAudioDraft, saveAudioDraft } from "@/lib/storage"
import { saveToProject } from "@/lib/download"
import type { AudioConfig, AudioVoice, SpeechRecord, SpeechWordTiming, TtsProvider } from "@/lib/types"
import { formatBytes, formatDate } from "@/lib/validate"

const MAX_RECORDS = 6
const CUSTOM_VOICE = "custom"

function createRecordId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }
  return `speech-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
}

function providerLabel(provider: TtsProvider): string {
  return TTS_PROVIDERS.find((item) => item.value === provider)?.label ?? provider
}

function fallbackVoices(provider: TtsProvider): readonly AudioVoice[] {
  if (provider === "doubao3") return DOUBAO3_VOICES
  return provider === "doubao" ? DOUBAO_VOICES : AUDIO_VOICES
}

function defaultVoiceFor(provider: TtsProvider): string {
  if (provider === "doubao3") return DEFAULT_DOUBAO3_SPEAKER
  return provider === "doubao" ? DEFAULT_DOUBAO_SPEAKER : DEFAULT_TTS_VOICE
}

function voiceLabel(value: string, options: readonly AudioVoice[]): string {
  return (
    options.find((item) => item.value === value)?.label ??
    AUDIO_VOICES.find((item) => item.value === value)?.label ??
    DOUBAO_VOICES.find((item) => item.value === value)?.label ??
    DOUBAO3_VOICES.find((item) => item.value === value)?.label ??
    value
  )
}

function formatMs(ms: number): string {
  const total = Math.max(0, Math.round(ms))
  const minutes = Math.floor(total / 60000)
  const seconds = (total % 60000) / 1000
  return `${String(minutes).padStart(2, "0")}:${seconds.toFixed(2).padStart(5, "0")}`
}

function createSpeechRecord(
  blob: Blob,
  input: {
    text: string
    voice: string
    rate: number
    volume: number
    provider: TtsProvider
    timeline?: SpeechWordTiming[]
  },
): SpeechRecord {
  return {
    id: createRecordId(),
    text: input.text,
    voice: input.voice,
    rate: input.rate,
    volume: input.volume,
    createdAt: Date.now(),
    url: URL.createObjectURL(blob),
    bytes: blob.size,
    provider: input.provider,
    timeline: input.timeline,
  }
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

export function AudioStudio() {
  const { config: studioConfig, saveConfig } = useStudioConfig()
  const [provider, setProvider] = useState<TtsProvider>(
    studioConfig.ttsProvider ?? DEFAULT_TTS_PROVIDER,
  )
  const [config, setConfig] = useState<AudioConfig | null>(null)
  const [text, setText] = useState("")
  const [voice, setVoice] = useState<string>(defaultVoiceFor(studioConfig.ttsProvider ?? DEFAULT_TTS_PROVIDER))
  const [customVoice, setCustomVoice] = useState("")
  const [rate, setRate] = useState<number>(AUDIO_RATE.default)
  const [volume, setVolume] = useState<number>(AUDIO_VOLUME.default)
  const [busy, setBusy] = useState(false)
  const [records, setRecords] = useState<SpeechRecord[]>([])
  const [savingId, setSavingId] = useState<string | null>(null)
  const recordsRef = useRef<SpeechRecord[]>([])
  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({})
  const voiceTouchedRef = useRef(false)
  const preferredVoiceRef = useRef("")

  const activeConfig = config?.provider === provider ? config : null
  const voiceOptions: readonly AudioVoice[] = activeConfig?.voices?.length
    ? activeConfig.voices
    : fallbackVoices(provider)
  const textLimit = activeConfig?.textLimit ?? AUDIO_TEXT_LIMIT
  const rateRange = activeConfig?.rate ?? AUDIO_RATE
  const volumeRange = activeConfig?.volume ?? AUDIO_VOLUME
  const providerKey =
    provider === "doubao3"
      ? studioConfig.doubao3Key
      : provider === "doubao"
        ? studioConfig.doubaoKey
        : studioConfig.ttsKey
  const hasTtsKey =
    Boolean(providerKey?.trim()) || activeConfig?.hasKey !== false
  const label = providerLabel(provider)

  const effectiveVoice =
    voice === CUSTOM_VOICE ? customVoice.trim() || defaultVoiceFor(provider) : voice

  // 服务端默认服务商补齐后同步到页面（用户切换时会先写入配置，因此不会覆盖用户选择）。
  useEffect(() => {
    if (studioConfig.ttsProvider) setProvider(studioConfig.ttsProvider)
  }, [studioConfig.ttsProvider])

  useEffect(() => {
    let cancelled = false
    loadAudioConfig(provider)
      .then((value) => {
        if (cancelled || !value) return
        setConfig(value)
        // 配置页指定了默认音色时，不再使用服务端音频配置里的音色。
        if (!preferredVoiceRef.current) {
          const preset = value.voices?.some((item) => item.value === value.voice)
          if (preset) {
            setVoice(value.voice)
            setCustomVoice("")
          } else if (value.voice) {
            setCustomVoice(value.voice)
            setVoice(CUSTOM_VOICE)
          }
        }
        if (Number.isFinite(value.rate?.default)) setRate(value.rate.default)
        if (Number.isFinite(value.volume?.default)) setVolume(value.volume.default)
      })
      .catch(() => {
        /* 配置读取失败时保持本地默认值 */
      })
    return () => {
      cancelled = true
    }
  }, [provider])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const draft = await loadAudioDraft()
      if (cancelled) return
      setText(draft.slice(0, AUDIO_TEXT_LIMIT))
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const preferredVoice = (
    provider === "doubao3"
      ? studioConfig.doubao3Speaker
      : provider === "doubao"
        ? studioConfig.doubaoSpeaker
        : studioConfig.ttsVoice
  )?.trim() ?? ""

  // 配置页里的默认音色优先；用户手动改过音色后不再跟随。
  useEffect(() => {
    preferredVoiceRef.current = preferredVoice
    if (voiceTouchedRef.current || !preferredVoice) return
    if (voiceOptions.some((item) => item.value === preferredVoice)) {
      setVoice(preferredVoice)
      setCustomVoice("")
    } else {
      setCustomVoice(preferredVoice)
      setVoice(CUSTOM_VOICE)
    }
    // voiceOptions 每次渲染都是新引用，这里只按服务商与偏好音色触发。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferredVoice, provider])

  function handleProviderChange(next: TtsProvider) {
    if (next === provider) return
    setProvider(next)
    voiceTouchedRef.current = false
    preferredVoiceRef.current = ""
    saveConfig({ ...studioConfig, ttsProvider: next })
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void saveAudioDraft(text).catch(() => undefined)
    }, 400)
    return () => window.clearTimeout(timer)
  }, [text])

  useEffect(() => {
    return () => {
      recordsRef.current.forEach((record) => URL.revokeObjectURL(record.url))
      recordsRef.current = []
    }
  }, [])

  function commitRecords(next: SpeechRecord[]) {
    recordsRef.current = next
    setRecords(next)
  }

  function handleRemove(id: string) {
    const target = recordsRef.current.find((record) => record.id === id)
    if (target) URL.revokeObjectURL(target.url)
    commitRecords(recordsRef.current.filter((record) => record.id !== id))
  }

  async function handleDownload(record: SpeechRecord) {
    setSavingId(record.id)
    try {
      await saveToProject({
        kind: "audio",
        filename: `speech-${record.id}.mp3`,
        url: record.url,
      })
    } finally {
      setSavingId(null)
    }
  }

  function seekTo(recordId: string, startMs: number) {
    const audio = audioRefs.current[recordId]
    if (!audio) return
    audio.currentTime = Math.max(0, startMs) / 1000
    void audio.play().catch(() => undefined)
  }

  async function handleSynthesize() {
    if (busy) return
    const trimmed = text.trim()
    if (!trimmed) {
      toast.error("请先输入需要合成的文本")
      return
    }
    if (trimmed.length > textLimit) {
      toast.error(`文本不能超过 ${textLimit} 字`)
      return
    }
    if (!hasTtsKey) {
      toast.error(
        provider === "doubao3"
          ? "请先在「API 配置 → 语音合成」中填写豆包语音合成 3.0 API Key"
          : provider === "doubao"
            ? "请先在「API 配置 → 语音合成」中填写豆包语音合成 API Key"
            : "请先在「API 配置 → 语音合成」中填写 DashScope API Key",
      )
      return
    }

    setBusy(true)
    try {
      const request = {
        text: trimmed,
        voice: effectiveVoice,
        rate,
        volume,
        model:
          provider === "doubao3"
            ? studioConfig.doubao3Model
            : provider === "doubao"
              ? studioConfig.doubaoModel
              : studioConfig.ttsModel,
        provider,
        ttsKey: providerKey,
      }
      // 豆包语音合成 3.0 支持 enable_subtitle，可同时取回字词级时间戳。
      const withTimeline = activeConfig?.supportsTimeline ?? provider === "doubao3"
      const result = withTimeline
        ? await synthesizeSpeechWithTimeline(request)
        : null
      const blob = result ? result.blob : await synthesizeSpeech(request)
      if (!blob.size) throw new Error("语音服务返回了空音频，请稍后重试。")

      const record = createSpeechRecord(blob, {
        text: trimmed,
        voice: effectiveVoice,
        rate,
        volume,
        provider,
        timeline: result?.timeline,
      })
      const next = [record, ...recordsRef.current]
      const dropped = next.splice(MAX_RECORDS)
      dropped.forEach((item) => URL.revokeObjectURL(item.url))
      commitRecords(next)
      toast.success("语音已生成")
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setBusy(false)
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
            <h1 className="text-2xl font-semibold tracking-tight">语音合成</h1>
            <Badge variant="outline" className="border-brand-audio/30 text-brand-audio">
              {label}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            把文案、旁白与口播稿合成可直接使用的语音音频。
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          由服务端 {label} 合成，密钥保存在后端 .env
        </p>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <Card size="sm" className="animate-rise">
          <CardHeader className="border-b">
            <CardTitle>合成参数</CardTitle>
            <CardDescription>
              {textLimit} 字以内文本，预设或自定义音色，可切换服务商。
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            {!hasTtsKey ? (
              <Alert variant="destructive">
                <AlertTitle>未配置语音密钥</AlertTitle>
                <AlertDescription>
                  {provider === "doubao3" ? (
                    <>
                      请在「API 配置 → 语音合成」中填写豆包语音合成 3.0 API Key，或在项目根目录
                      .env 中配置 DOUBAO_TTS3_API_KEY 后重启后端服务。
                    </>
                  ) : provider === "doubao" ? (
                    <>
                      请在「API 配置 → 语音合成」中填写豆包语音合成 API Key，或在项目根目录
                      .env 中配置 DOUBAO_TTS_API_KEY 后重启后端服务。
                    </>
                  ) : (
                    <>
                      请在「API 配置 → 语音合成」中填写 DashScope API Key，或在项目根目录
                      .env 中配置 DASHSCOPE_API_KEY 后重启后端服务。
                    </>
                  )}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="space-y-2">
              <SectionTitle step={1} title="服务商" hint={label} />
              <Select
                value={provider}
                onValueChange={(value) => handleProviderChange(value as TtsProvider)}
              >
                <SelectTrigger className="w-full" aria-label="选择语音合成服务商">
                  <SelectValue placeholder="选择服务商" />
                </SelectTrigger>
                <SelectContent>
                  {TTS_PROVIDERS.map((item) => (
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
                step={2}
                title="文本"
                hint={`${text.length} / ${textLimit}`}
              />
              <Textarea
                value={text}
                onChange={(event) =>
                  setText(event.target.value.slice(0, textLimit))
                }
                placeholder="输入旁白、口播稿或产品文案…"
                aria-label="需要合成的文本"
                className="min-h-36 resize-y"
                maxLength={textLimit}
              />
              <div className="flex flex-wrap gap-1.5">
                {AUDIO_SAMPLE_TEXTS.map((sample, index) => (
                  <Button
                    key={sample}
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setText(sample.slice(0, textLimit))}
                    title={sample}
                  >
                    示例 {index + 1}
                  </Button>
                ))}
              </div>
            </div>

            <Separator />

            <div className="space-y-2">
              <SectionTitle step={3} title="音色" hint={effectiveVoice} />
              <Select
                value={voice}
                onValueChange={(value) => {
                  voiceTouchedRef.current = true
                  setVoice(value)
                }}
              >
                <SelectTrigger className="w-full" aria-label="选择音色">
                  <SelectValue placeholder="选择音色" />
                </SelectTrigger>
                <SelectContent>
                  {voiceOptions.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                  <SelectItem value={CUSTOM_VOICE}>自定义音色</SelectItem>
                </SelectContent>
              </Select>
              {voice === CUSTOM_VOICE ? (
                <>
                  <Input
                    value={customVoice}
                    onChange={(event) => {
                      voiceTouchedRef.current = true
                      setCustomVoice(event.target.value)
                    }}
                    placeholder={
                      provider === "doubao3"
                        ? "输入音色 ID，例如 multi_female_tuanzi_v3_uranus_bigtts"
                        : provider === "doubao"
                          ? "输入音色 ID，例如 zh_female_vv_uranus_bigtts"
                          : "输入音色 ID，例如 longanhuan_v3.1"
                    }
                    aria-label="自定义音色 ID"
                  />
                  <p className="text-xs text-muted-foreground">
                    留空则回退默认音色 {defaultVoiceFor(provider)}。
                  </p>
                </>
              ) : null}
            </div>

            <div className="space-y-2">
              <SectionTitle step={4} title="语速" hint={`${rate.toFixed(1)}×`} />
              <input
                type="range"
                min={rateRange.min}
                max={rateRange.max}
                step={rateRange.step}
                value={rate}
                onChange={(event) => setRate(Number(event.target.value))}
                aria-label="语速"
                className="w-full cursor-pointer accent-brand-audio"
              />
            </div>

            <div className="space-y-2">
              <SectionTitle step={5} title="音量" hint={`${volume}`} />
              <input
                type="range"
                min={volumeRange.min}
                max={volumeRange.max}
                step={volumeRange.step}
                value={volume}
                onChange={(event) => setVolume(Number(event.target.value))}
                aria-label="音量"
                className="w-full cursor-pointer accent-brand-audio"
              />
            </div>

            <Button
              type="button"
              size="lg"
              className="w-full bg-brand-audio text-white hover:bg-brand-audio/90 dark:text-neutral-950"
              onClick={() => void handleSynthesize()}
              disabled={busy || !hasTtsKey}
            >
              {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
              {busy ? "合成中…" : "开始合成"}
            </Button>
          </CardContent>
        </Card>

        <Card size="sm" className="animate-rise min-h-[460px]">
          <CardHeader className="border-b">
            <CardTitle>本次结果</CardTitle>
            <CardDescription>
              仅保留在当前会话，刷新页面后清空。
              {provider === "doubao3" ? "豆包 3.0 会同时返回字词时间戳。" : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {busy ? (
              <div className="mb-3 flex items-center gap-2 rounded-lg bg-brand-audio-soft px-3 py-2 text-xs text-brand-audio">
                <Loader2 className="size-3.5 animate-spin" />
                正在合成语音，请稍候…
              </div>
            ) : null}

            {records.length ? (
              <ul className="flex flex-col gap-3">
                {records.map((record) => (
                  <li
                    key={record.id}
                    className="rounded-xl border border-border bg-background p-3"
                  >
                    <p className="line-clamp-2 text-sm leading-relaxed">
                      {record.text}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                      <span>{voiceLabel(record.voice, voiceOptions)}</span>
                      <span aria-hidden>·</span>
                      <span className="numeric">语速 {record.rate.toFixed(1)}×</span>
                      <span aria-hidden>·</span>
                      <span className="numeric">音量 {record.volume}</span>
                      <span aria-hidden>·</span>
                      <span className="numeric">{formatBytes(record.bytes)}</span>
                      <span className="numeric ml-auto">{formatDate(record.createdAt)}</span>
                    </div>
                    <audio
                      controls
                      src={record.url}
                      ref={(element) => {
                        audioRefs.current[record.id] = element
                      }}
                      className="mt-2.5 w-full"
                      aria-label="试听生成的语音"
                    />
                    {record.timeline?.length ? (
                      <div className="mt-2.5 rounded-lg border border-border/70 bg-muted/40 p-2">
                        <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span>字词时间戳</span>
                          <span className="numeric">
                            {record.timeline.length} 段 · 共{" "}
                            {formatMs(record.timeline[record.timeline.length - 1].endMs)}
                          </span>
                        </div>
                        <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto">
                          {record.timeline.map((word, index) => (
                            <button
                              key={`${record.id}-${index}`}
                              type="button"
                              onClick={() => seekTo(record.id, word.startMs)}
                              title={`${formatMs(word.startMs)} – ${formatMs(word.endMs)}`}
                              className="inline-flex items-baseline gap-1 rounded-md border border-border/60 bg-background px-1.5 py-0.5 text-xs transition-colors hover:border-brand-audio/50 hover:text-brand-audio"
                            >
                              <span className="numeric text-[10px] text-muted-foreground">
                                {formatMs(word.startMs)}
                              </span>
                              <span>{word.text}</span>
                            </button>
                          ))}
                        </div>
                        <p className="mt-1.5 text-[10px] text-muted-foreground">
                          时间戳由接口返回，点击可跳转到对应位置试听。
                        </p>
                      </div>
                    ) : record.timeline ? (
                      <p className="mt-2 rounded-lg border border-dashed border-border/70 px-2 py-1.5 text-[11px] text-muted-foreground">
                        接口未返回时间戳，当前语种或音色可能不支持字幕对齐。
                      </p>
                    ) : null}
                    <div className="mt-2 flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleDownload(record)}
                        disabled={savingId === record.id}
                      >
                        <Download />
                        下载
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => handleRemove(record.id)}
                      >
                        <Trash2 />
                        删除
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex min-h-[380px] flex-col items-center justify-center gap-2 text-center">
                <div className="flex size-12 items-center justify-center rounded-full bg-brand-audio-soft text-brand-audio">
                  <AudioLines className="size-6" />
                </div>
                <p className="text-sm font-medium">生成的语音会显示在这里</p>
                <p className="max-w-xs text-xs text-muted-foreground">
                  输入文本并选择音色后开始合成，可逐条试听并下载 MP3。
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
