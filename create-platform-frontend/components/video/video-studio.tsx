"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useStudioConfig } from "@/hooks/use-studio-config";
import { apiRequest, errorMessage, uploadVideoToTos } from "@/lib/api-client";
import {
  DEFAULT_VIDEO_MODEL,
  TERMINAL_VIDEO_STATUSES,
  VIDEO_EXAMPLE_PROMPTS,
  VIDEO_LIMITS,
  VIDEO_POLL_INTERVAL,
  VIDEO_POLL_MAX_MS,
  VIDEO_RESOLUTIONS,
} from "@/lib/constants";
import { loadDraft, loadJobs, saveDraft, saveJobs } from "@/lib/storage";
import type {
  Attachment,
  MediaType,
  StudioConfig,
  TaskResponse,
  TosConfig,
  VideoJob,
} from "@/lib/types";
import {
  classifyFile,
  fileAsDataUrl,
  inspectVideoReference,
  parseAssetIds,
  safeMediaUrl,
} from "@/lib/validate";
import { cn } from "@/lib/utils";
import { GenerationSettings } from "./generation-settings";
import { PortraitAssets } from "./portrait-assets";
import { PreviewPanel } from "./preview-panel";
import { ReferenceUploader } from "./reference-uploader";
import type { PortraitEntry, StudioMode } from "./types";

const IMAGE_OVERFLOW_MESSAGE =
  "参考图片最多 30 张，包含虚拟人像。请减少图片或资产 ID。";

function countType(
  type: MediaType,
  attachments: Attachment[],
  portraitIds: string[],
) {
  if (type === "image") {
    const images = attachments.filter((item) => item.type === "image");
    const extraIds = portraitIds.filter(
      (assetId) => !images.some((item) => item.url === `asset://${assetId}`),
    );
    return images.length + extraIds.length;
  }
  return attachments.filter((item) => item.type === type).length;
}

function limitMessage(type: MediaType) {
  return type === "image"
    ? "最多添加 30 张参考图片。"
    : "同一类型最多添加 10 个音频或视频。";
}

function hasTosConfig(tos: TosConfig) {
  return ["bucket", "region", "accessKey", "secretKey"].every((field) =>
    Boolean(tos[field as keyof TosConfig]),
  );
}

function parsePortraitIds(value: string) {
  const normalized = value
    .split(/[\s,，;；]+/)
    .filter(Boolean)
    .map((entry) => entry.replace(/^asset:\/\//, ""));
  return parseAssetIds(Array.from(new Set(normalized)).join("\n"));
}

function toStoredJob(job: VideoJob): VideoJob {
  return {
    id: job.id,
    type: "video",
    prompt: job.prompt,
    created: job.created,
    status: job.status,
    model: job.model,
    ratio: job.ratio,
    resolution: job.resolution,
    duration: job.duration,
    generate_audio: job.generate_audio,
    url: job.url,
    error: job.error,
  };
}

function applyResponse(job: VideoJob, response: TaskResponse): VideoJob {
  const next: VideoJob = { ...job, status: response.status || job.status };
  const url = response.content?.video_url;
  if (typeof url === "string" && url) next.url = url;
  if (VIDEO_RESOLUTIONS.some((item) => item.value === response.resolution)) {
    next.resolution = response.resolution as string;
  }
  if (typeof response.duration === "number" && response.duration > 0) {
    next.duration = response.duration;
  }
  if (typeof response.ratio === "string" && response.ratio) {
    next.ratio = response.ratio;
  }
  if (response.error) {
    next.error =
      response.error.message || response.error.code || "模型生成失败，请稍后重试。";
  }
  return next;
}

interface VideoStudioProps {
  initialPrompt: string;
}

export function VideoStudio({ initialPrompt }: VideoStudioProps) {
  const {
    config,
    hasKey,
    status,
    openSettings,
    tos,
    videoStorageVersion,
    mounted,
    videoModelLabel,
  } = useStudioConfig();

  const [mode, setMode] = useState<StudioMode>("reference");
  const [prompt, setPrompt] = useState(initialPrompt);
  const [promptReady, setPromptReady] = useState(Boolean(initialPrompt));
  const [ratio, setRatio] = useState("16:9");
  const [duration, setDuration] = useState(10);
  const [resolution, setResolution] = useState("720p");
  const [generateAudio, setGenerateAudio] = useState(true);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [portraitText, setPortraitText] = useState("");
  const [inspecting, setInspecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [progressText, setProgressText] = useState("");
  const [job, setJob] = useState<VideoJob | null>(null);
  const [queryError, setQueryError] = useState("");
  const [exampleIndex, setExampleIndex] = useState(0);

  const attachmentsRef = useRef<Attachment[]>([]);
  const inspectingRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollStartRef = useRef(0);
  const jobsRef = useRef<VideoJob[]>([]);
  const restoredRef = useRef(false);
  const jobRef = useRef<VideoJob | null>(null);
  const configRef = useRef(config);
  const pollRef = useRef<((target: VideoJob) => Promise<void>) | null>(null);

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    if (initialPrompt) return;
    let cancelled = false;
    void (async () => {
      const stored = await loadDraft();
      if (cancelled) return;
      if (stored) setPrompt(stored);
      setPromptReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [initialPrompt]);

  useEffect(() => {
    if (promptReady) void saveDraft(prompt).catch(() => undefined);
  }, [prompt, promptReady]);

  const setTask = useCallback((next: VideoJob | null, error = "") => {
    jobRef.current = next;
    setJob(next);
    setQueryError(error);
  }, []);

  const persistJob = useCallback((target: VideoJob) => {
    const stored = toStoredJob(target);
    const list = [...jobsRef.current];
    const index = list.findIndex((item) => item.id === stored.id);
    if (index >= 0) list[index] = stored;
    else list.unshift(stored);
    jobsRef.current = list;
    // 轮询回写异步落盘，不阻塞下一轮轮询。
    void saveJobs(list).catch(() => undefined);
  }, []);

  const poll = useCallback(
    async (target: VideoJob) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (jobRef.current?.id !== target.id) return;

      try {
        const response = await apiRequest<TaskResponse>(
          `tasks/${encodeURIComponent(target.id)}`,
          { config: configRef.current },
        );
        if (jobRef.current?.id !== target.id) return;

        const updated = applyResponse(target, response);
        persistJob(updated);
        jobRef.current = updated;
        setJob(updated);
        setQueryError("");

        if (!TERMINAL_VIDEO_STATUSES.has(updated.status)) {
          if (Date.now() - pollStartRef.current > VIDEO_POLL_MAX_MS) {
            setQueryError(
              "自动查询已暂停。任务可能仍在处理中，你可以稍后手动查询。",
            );
          } else {
            timerRef.current = setTimeout(() => {
              void pollRef.current?.(updated);
            }, VIDEO_POLL_INTERVAL);
          }
        }
      } catch (error) {
        if (jobRef.current?.id === target.id) {
          setQueryError(errorMessage(error));
        }
      }
    },
    [persistJob],
  );

  useEffect(() => {
    pollRef.current = poll;
  }, [poll]);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  // 恢复本地未完成任务：等待配置与服务端能力判定完成后再决定是否继续轮询。
  useEffect(() => {
    if (!mounted || status === "loading" || restoredRef.current) return;
    restoredRef.current = true;

    void (async () => {
      const stored = await loadJobs();
      jobsRef.current = stored;
      const pending = stored.find(
        (item) =>
          (!item.type || item.type === "video") &&
          !TERMINAL_VIDEO_STATUSES.has(item.status),
      );
      if (!pending) return;

      setTask(pending);
      if (hasKey) {
        pollStartRef.current = Date.now();
        void pollRef.current?.(pending);
      } else {
        setQueryError("配置 API Key 后，可以继续查询这个任务。");
      }
    })();
  }, [mounted, status, hasKey, setTask]);

  const portraitState = useMemo(() => {
    try {
      return { ids: parsePortraitIds(portraitText), error: "" };
    } catch (error) {
      return { ids: [] as string[], error: errorMessage(error) };
    }
  }, [portraitText]);

  const referenceItems = useMemo(() => {
    if (mode !== "reference") return [];
    const portraits: Attachment[] = portraitState.ids
      .filter(
        (assetId) =>
          !attachments.some(
            (item) => item.type === "image" && item.url === `asset://${assetId}`,
          ),
      )
      .map((assetId) => ({
        id: `asset-${assetId}`,
        type: "image" as const,
        name: `asset://${assetId}`,
        mime: "image/*",
        size: 0,
        url: `asset://${assetId}`,
      }));
    return [...attachments, ...portraits];
  }, [mode, attachments, portraitState.ids]);

  const portraitEntries = useMemo<PortraitEntry[]>(() => {
    const images = referenceItems.filter((item) => item.type === "image");
    return portraitState.ids.map((assetId) => ({
      assetId,
      number: images.findIndex((item) => item.url === `asset://${assetId}`) + 1,
    }));
  }, [portraitState.ids, referenceItems]);

  const imageCount = referenceItems.filter((item) => item.type === "image").length;
  const portraitError =
    portraitState.error ||
    (imageCount > VIDEO_LIMITS.images ? IMAGE_OVERFLOW_MESSAGE : "");

  function updateAttachment(id: string, patch: Partial<Attachment>) {
    setAttachments((prev) => {
      const next = prev.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      );
      attachmentsRef.current = next;
      return next;
    });
  }

  async function handleAddFiles(files: File[]) {
    if (busy || inspectingRef.current) {
      toast("请等待当前操作完成。");
      return;
    }
    if (!files.length) return;

    inspectingRef.current += 1;
    setInspecting(true);
    let next = [...attachmentsRef.current];

    try {
      for (const file of files) {
        try {
          const type = classifyFile(file.name);
          if (!type) throw new Error("支持图片、MP3 / WAV 音频和 MP4 / MOV 视频。");

          if (
            countType(type, next, portraitState.ids) >=
            (type === "image"
              ? VIDEO_LIMITS.images
              : type === "audio"
                ? VIDEO_LIMITS.audios
                : VIDEO_LIMITS.videos)
          ) {
            throw new Error(limitMessage(type));
          }

          const meta = await inspectVideoReference(
            file,
            next
              .filter((item) => item.file)
              .map((item) => ({
                type: item.type,
                mime: item.mime,
                size: item.size,
                duration: item.duration,
                width: item.width,
                height: item.height,
              })),
          );
          next = [
            ...next,
            {
              id: crypto.randomUUID(),
              type,
              name: file.name,
              mime: meta.mime,
              size: file.size,
              file,
              width: meta.width,
              height: meta.height,
              duration: meta.duration,
            },
          ];
          attachmentsRef.current = next;
          setAttachments(next);
          if (type === "video") {
            setRatio("adaptive");
            setDuration(-1);
          }
        } catch (error) {
          toast(`${file.name}：${errorMessage(error)}`);
        }
      }
    } finally {
      inspectingRef.current -= 1;
      setInspecting(false);
    }
  }

  function handleRemoveAttachment(id: string) {
    if (busy) return;
    setAttachments((prev) => {
      const next = prev.filter((item) => item.id !== id);
      attachmentsRef.current = next;
      return next;
    });
  }

  function handleAddLink(type: MediaType, rawUrl: string) {
    if (busy || inspectingRef.current) {
      throw new Error("请等待当前操作完成。");
    }
    const url = rawUrl.trim();
    if (!safeMediaUrl(url) && !/^asset:\/\/[a-zA-Z0-9_-]+$/.test(url)) {
      throw new Error("请输入完整的 http(s) 链接或有效的 asset:// 素材 ID。");
    }
    const max =
      type === "image"
        ? VIDEO_LIMITS.images
        : type === "audio"
          ? VIDEO_LIMITS.audios
          : VIDEO_LIMITS.videos;
    if (countType(type, attachmentsRef.current, portraitState.ids) >= max) {
      throw new Error(limitMessage(type));
    }

    let name = url;
    const safe = safeMediaUrl(url);
    if (safe) {
      const parsed = new URL(safe);
      name = decodeURIComponent(parsed.pathname.split("/").pop() || "") || parsed.hostname;
    }

    const next = [
      ...attachmentsRef.current,
      {
        id: crypto.randomUUID(),
        type,
        name,
        mime:
          type === "video"
            ? "video/mp4"
            : type === "audio"
              ? "audio/mpeg"
              : "image/*",
        size: 0,
        url,
      },
    ];
    attachmentsRef.current = next;
    setAttachments(next);
    if (type === "video") {
      setRatio("adaptive");
      setDuration(-1);
      toast("已选择自动比例与智能时长，兼容参考视频的编辑或延长。");
    }
  }

  function handleRemovePortrait(assetId: string) {
    setPortraitText(portraitState.ids.filter((id) => id !== assetId).join("\n"));
  }

  function handlePromptChange(value: string) {
    setPrompt(value.slice(0, 3000));
  }

  function handleExample() {
    if (prompt.trim()) {
      toast("请先清空提示词，再填入示例。");
      return;
    }
    const example =
      VIDEO_EXAMPLE_PROMPTS[exampleIndex % VIDEO_EXAMPLE_PROMPTS.length];
    setPrompt(example);
    setExampleIndex((index) => index + 1);
  }

  async function ensureVideoUpload(
    item: Attachment,
    snapshotConfig: StudioConfig,
    snapshotTos: TosConfig,
    storageVersion: number,
  ) {
    if (
      item.uploadedUrl &&
      (item.expiresAt ?? 0) > Date.now() + 3_600_000 &&
      item.storageVersion === storageVersion
    ) {
      return item.uploadedUrl;
    }
    updateAttachment(item.id, { uploadStatus: "uploading" });
    setProgressText(`正在上传 ${item.name}…`);
    try {
      const result = await uploadVideoToTos(
        item.file as File,
        snapshotConfig,
        snapshotTos,
        item.mime,
      );
      updateAttachment(item.id, {
        uploadedUrl: result.url,
        expiresAt: result.expiresAt,
        storageVersion,
        uploadedAt: Date.now(),
        uploadStatus: "uploaded",
      });
      return result.url;
    } catch (error) {
      updateAttachment(item.id, { uploadStatus: "error" });
      throw error;
    }
  }

  async function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFormError("");

    if (inspectingRef.current) {
      setFormError("素材正在校验，请稍后再生成。");
      return;
    }

    const items = mode === "reference" ? referenceItems : [];
    if (mode === "reference" && portraitState.error) {
      setFormError(portraitState.error);
      return;
    }
    if (items.filter((item) => item.type === "image").length > VIDEO_LIMITS.images) {
      setFormError(IMAGE_OVERFLOW_MESSAGE);
      return;
    }

    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt && items.length === 0) {
      setFormError("请输入提示词，或添加至少一个参考素材。");
      return;
    }
    if (!hasKey) {
      openSettings();
      setFormError("请先配置 API Key，再提交生成任务。");
      return;
    }
    if (
      items.some((item) => item.type === "video" && item.file) &&
      !hasTosConfig(tos)
    ) {
      openSettings();
      toast("首次上传视频文件，请填写 TOS 存储配置，保存后再次点击生成。");
      return;
    }

    const snapshotConfig = { ...config };
    const snapshotTos = { ...tos };
    const storageVersion = videoStorageVersion;
    const model = snapshotConfig.model || DEFAULT_VIDEO_MODEL;

    setBusy(true);
    setTask({
      id: "",
      type: "video",
      prompt: trimmedPrompt || "参考素材创作",
      created: Date.now(),
      status: "submitting",
      model,
      ratio,
      duration,
      resolution,
      generate_audio: generateAudio,
    });

    try {
      const content: Array<Record<string, unknown>> = [];
      if (trimmedPrompt) content.push({ type: "text", text: trimmedPrompt });

      for (const item of items) {
        const type = `${item.type}_url`;
        let url: string;
        if (!item.file) {
          if (!item.url) throw new Error(`附件 ${item.name} 缺少可用链接。`);
          url = item.url;
        } else if (item.type === "video") {
          url = await ensureVideoUpload(
            item,
            snapshotConfig,
            snapshotTos,
            storageVersion,
          );
        } else {
          setProgressText(`正在读取 ${item.name}…`);
          url = await fileAsDataUrl(item.file);
        }
        if (!url) throw new Error(`无法读取附件：${item.name}`);
        content.push({ type, [type]: { url }, role: `reference_${item.type}` });
      }

      setProgressText("正在提交生成任务…");
      const body = {
        model,
        content,
        ratio,
        duration,
        resolution,
        generate_audio: generateAudio,
      };
      const response = await apiRequest<TaskResponse>("tasks", {
        method: "POST",
        body,
        config: snapshotConfig,
      });

      if (!response.id) {
        throw new Error(
          "接口未返回任务 ID，请到火山方舟控制台确认是否已创建任务。",
        );
      }

      const created: VideoJob = {
        id: response.id,
        type: "video",
        prompt: trimmedPrompt || "参考素材创作",
        created: Date.now(),
        status: response.status || "queued",
        model,
        ratio,
        duration,
        resolution,
        generate_audio: generateAudio,
      };
      persistJob(created);
      setTask(created);
      pollStartRef.current = Date.now();
      void pollRef.current?.(created);
      toast("任务已提交，可在「我的作品」查看。");
    } catch (error) {
      const message = errorMessage(error);
      setFormError(message);
      setTask({
        id: "",
        type: "video",
        prompt: trimmedPrompt || "参考素材创作",
        created: Date.now(),
        status: "failed",
        model,
        ratio,
        duration,
        resolution,
        generate_audio: generateAudio,
        error: message,
      });
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  function handleRetry() {
    const target = jobRef.current;
    if (!target?.id) return;
    pollStartRef.current = Date.now();
    setQueryError("");
    void pollRef.current?.(target);
  }

  // 参考生视频有「素材」「人像资产」两步，提示词/生成设置顺延为 03/04；文生视频从 01 开始。
  const stepOffset = mode === "reference" ? 2 : 0;

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <div className="flex items-center gap-2">
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              视频创作
            </h1>
            <Badge
              variant="outline"
              className="border-brand-video/30 bg-brand-video-soft text-brand-video"
            >
              {videoModelLabel}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            写下你的想法，让 {videoModelLabel} 把它变成画面。
          </p>
        </div>
        <span className="text-xs text-muted-foreground">提示词自动保存为草稿</span>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,430px)] xl:grid-cols-[minmax(0,1fr)_minmax(0,500px)]">
        <Card className="gap-0 py-0">
          <form onSubmit={handleGenerate}>
            <CardContent className="grid gap-5 px-4 py-4 sm:px-5 sm:py-5">
            <Tabs
              value={mode}
              onValueChange={(value) => setMode(value as StudioMode)}
            >
              <TabsList className="grid h-9 w-full grid-cols-2">
                <TabsTrigger value="reference">参考生视频</TabsTrigger>
                <TabsTrigger value="text">文生视频</TabsTrigger>
              </TabsList>
            </Tabs>

            {mode === "reference" ? (
              <>
                <ReferenceUploader
                  step="01"
                  attachments={attachments}
                  disabled={busy}
                  inspecting={inspecting}
                  totalCount={referenceItems.length}
                  imageCount={imageCount}
                  storageVersion={videoStorageVersion}
                  onAddFiles={handleAddFiles}
                  onRemove={handleRemoveAttachment}
                  onAddLink={handleAddLink}
                />

                <div className="h-px bg-border" />

                <PortraitAssets
                  step="02"
                  text={portraitText}
                  entries={portraitEntries}
                  hint={
                    portraitState.ids.length
                      ? `已设置 ${portraitState.ids.length} 个图片资产，提示词请按下方“图片序号”引用；重复资产自动合并。`
                      : "每行一个 ID，也可用逗号分隔；重复资产自动合并，与其他参考图片合计最多 30 张。"
                  }
                  error={portraitError}
                  disabled={busy}
                  onTextChange={setPortraitText}
                  onRemove={handleRemovePortrait}
                />

                <div className="h-px bg-border" />
              </>
            ) : null}

            <section className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="grid size-6 place-items-center rounded-full bg-brand-video-soft text-[11px] font-semibold text-brand-video">
                    {String(stepOffset + 1).padStart(2, "0")}
                  </span>
                  <Label htmlFor="video-prompt" className="font-heading text-sm font-semibold">
                    提示词
                  </Label>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleExample}
                  disabled={busy}
                >
                  <Sparkles className="size-3.5" />
                  示例
                </Button>
              </div>
              <Textarea
                id="video-prompt"
                value={prompt}
                onChange={(event) => handlePromptChange(event.target.value)}
                placeholder="描述画面主体、动作、镜头运动、光线与氛围。也可以只添加参考素材，让模型自由发挥。"
                rows={6}
                maxLength={3000}
                disabled={busy}
                className="min-h-32 resize-y bg-background"
              />
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>支持中文；越具体越稳定，建议包含主体、场景与镜头。</span>
                <span className={cn(prompt.length >= 3000 && "text-destructive")}>
                  {prompt.length} / 3000
                </span>
              </div>
            </section>

            <div className="h-px bg-border" />

            <GenerationSettings
              step={String(stepOffset + 2).padStart(2, "0")}
              disabled={busy}
              ratio={ratio}
              duration={duration}
              resolution={resolution}
              generateAudio={generateAudio}
              onRatioChange={setRatio}
              onDurationChange={setDuration}
              onResolutionChange={setResolution}
              onGenerateAudioChange={setGenerateAudio}
            />

            {formError ? (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}

              <Button
                type="submit"
                disabled={busy}
                className="h-10 w-full bg-brand-video text-white hover:bg-brand-video/90"
              >
                {busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    {progressText || "正在提交…"}
                  </>
                ) : (
                  <>
                    <Sparkles className="size-4" />
                    生成视频
                  </>
                )}
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                任务提交后每 10 秒自动查询一次，最长自动查询 30 分钟。
              </p>
            </CardContent>
          </form>
        </Card>

        <div className="lg:sticky lg:top-20">
          <PreviewPanel
            job={job}
            queryError={queryError}
            progressText={progressText}
            onRetry={handleRetry}
          />
        </div>
      </div>
    </div>
  );
}
