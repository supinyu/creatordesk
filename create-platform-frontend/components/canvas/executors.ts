import { synthesizeSpeech } from "@/lib/api-client";
import {
  AUDIO_TEXT_LIMIT,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_VIDEO_MODEL,
  IMAGE_LIMITS,
  TERMINAL_VIDEO_STATUSES,
  VIDEO_LIMITS,
  VIDEO_POLL_INTERVAL,
  VIDEO_POLL_MAX_MS,
  VIDEO_STATUS_LABELS,
  type ImageResolution,
} from "@/lib/constants";
import { generateImage } from "@/lib/generation/image";
import {
  ARK_RESULT_TTL,
  persistRemote,
  resolveForArk,
  uploadToOutputs,
  type MediaRef,
} from "@/lib/generation/media";
import {
  applyTaskResponse,
  queryVideoTask,
  submitVideoTask,
  toStoredJob,
} from "@/lib/generation/video";
import { prependImageRecord, upsertJob } from "@/lib/storage";
import type { StudioConfig, TosConfig, VideoJob } from "@/lib/types";
import { imageSizeFor } from "@/lib/validate";
import { composePrompt, type CollectedInputs, type InputMedia } from "./graph";
import type {
  CanvasNode,
  MediaKind,
  PendingTask,
  SeedanceParams,
  SeedreamParams,
  TtsParams,
} from "./types";

export interface ExecContext {
  canvasId: string;
  config: StudioConfig;
  tos: TosConfig;
  signal: AbortSignal;
  onProgress: (text: string) => void;
  onTask: (task: PendingTask | undefined) => void;
  /** 把解析出的新远程地址回写到上游节点，下次运行可直接复用。 */
  patchSource: (sourceId: string, outputIndex: number, patch: Partial<MediaRef>) => void;
}

/** 视频任务已提交但还没拿到结果（停止、超时或查询失败），任务保留在节点上可继续查询。 */
export class TaskPendingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TaskPendingError";
  }
}

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("已停止", "AbortError");
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("已停止", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("已停止", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function resolveAll(items: InputMedia[], ctx: ExecContext): Promise<string[]> {
  const urls: string[] = [];
  for (const [index, item] of items.entries()) {
    throwIfAborted(ctx.signal);
    ctx.onProgress(`正在准备参考${item.ref.kind === "image" ? "图" : "素材"} ${index + 1}/${items.length}…`);
    const resolved = await resolveForArk(item.ref, ctx);
    if (resolved.patch && item.outputIndex >= 0) {
      ctx.patchSource(item.sourceId, item.outputIndex, resolved.patch);
    }
    urls.push(resolved.url);
  }
  return urls;
}

/* ------------------------------- Seedream ------------------------------- */

async function runSeedream(
  node: CanvasNode,
  inputs: CollectedInputs,
  ctx: ExecContext,
): Promise<MediaRef> {
  const p = node.data.params as unknown as SeedreamParams;
  const prompt = composePrompt(inputs, p.prompt).slice(0, IMAGE_LIMITS.promptLength);
  if (!prompt) throw new Error("请填写提示词，或连接一个文本节点。");
  if (inputs.media.image.length > IMAGE_LIMITS.references) {
    throw new Error(`参考图最多 ${IMAGE_LIMITS.references} 张。`);
  }

  const images = await resolveAll(inputs.media.image, ctx);
  const inlineBytes = images.reduce((sum, url) => sum + (url.startsWith("data:") ? url.length : 0), 0);
  if (inlineBytes > IMAGE_LIMITS.maxBodyBytes) {
    throw new Error("参考图总大小超过 64 MB 请求上限，请减少参考图数量。");
  }

  const outputFormat = p.background === "transparent" ? "png" : p.outputFormat;
  const size = imageSizeFor(p.ratio, p.resolution as ImageResolution);
  const model = ctx.config.imageModel || DEFAULT_IMAGE_MODEL;
  ctx.onProgress("正在生成图片…");
  const result = await generateImage(
    {
      model,
      prompt,
      size,
      output_format: outputFormat,
      background: p.background,
      watermark: p.watermark === true,
      response_format: "url",
      ...(images.length ? { image: images.length === 1 ? images[0] : images } : {}),
    },
    ctx.config,
    ctx.signal,
  );

  const created = Date.now();
  const id = `image-${created}`;
  const format = result.output_format || outputFormat;
  const ext = format === "jpeg" ? "jpg" : format;
  ctx.onProgress("正在保存到本地…");
  const localPath = await persistRemote("image", result.url, `${id}.${ext}`);

  void prependImageRecord({
    kind: "image",
    id,
    created,
    status: "succeeded",
    prompt,
    model,
    params: {
      ratio: p.ratio,
      resolution: p.resolution,
      size,
      output_format: outputFormat,
      background: p.background,
      watermark: p.watermark === true,
    },
    references: inputs.media.image.map((item, index) => ({
      kind: "url",
      name: item.ref.name || `图片${index + 1}`,
    })),
    url: result.url,
    size: result.size,
    output_format: format,
    background: result.background || p.background,
    source: "canvas",
    canvasId: ctx.canvasId,
  }).catch(() => undefined);

  return {
    kind: "image",
    remoteUrl: result.url,
    remoteExpiresAt: created + ARK_RESULT_TTL,
    localPath: localPath ?? undefined,
    name: `${id}.${ext}`,
    size: result.size,
    createdAt: created,
  };
}

/* ------------------------------- Seedance ------------------------------- */

function jobFromTask(task: PendingTask, params: SeedanceParams, canvasId: string): VideoJob {
  return {
    id: task.id,
    type: "video",
    prompt: task.prompt,
    created: task.startedAt,
    status: "queued",
    model: task.model,
    ratio: params.ratio,
    duration: params.duration,
    resolution: params.resolution,
    generate_audio: params.generateAudio,
    source: "canvas",
    canvasId,
  };
}

/** 轮询视频任务直到出结果；停止、超时或连续查询失败时抛 TaskPendingError，任务保留。 */
export async function pollVideoTask(
  task: PendingTask,
  params: SeedanceParams,
  ctx: ExecContext,
): Promise<MediaRef> {
  let job = jobFromTask(task, params, ctx.canvasId);
  let failures = 0;
  const pollStart = Date.now();
  for (;;) {
    if (ctx.signal.aborted) {
      throw new TaskPendingError("已停止查询，任务仍在方舟处理中，可点击「继续查询」。");
    }
    try {
      const response = await queryVideoTask(task.id, ctx.config, ctx.signal);
      failures = 0;
      const next = applyTaskResponse(job, response);
      if (next.status !== job.status || next.url !== job.url) {
        void upsertJob(toStoredJob(next)).catch(() => undefined);
      }
      job = next;
    } catch (error) {
      if (ctx.signal.aborted) {
        throw new TaskPendingError("已停止查询，任务仍在方舟处理中，可点击「继续查询」。");
      }
      failures += 1;
      if (failures >= 3) {
        throw new TaskPendingError(
          `查询任务失败：${error instanceof Error ? error.message : "网络异常"}。任务可能仍在处理中，可稍后「继续查询」。`,
        );
      }
    }

    if (job.status === "succeeded" && job.url) {
      ctx.onProgress("正在保存视频到本地…");
      const localPath = await persistRemote("video", job.url, `${job.id}.mp4`);
      return {
        kind: "video",
        remoteUrl: job.url,
        remoteExpiresAt: Date.now() + ARK_RESULT_TTL,
        localPath: localPath ?? undefined,
        name: `${job.id}.mp4`,
        duration: job.duration > 0 ? job.duration : undefined,
        createdAt: Date.now(),
      };
    }
    if (TERMINAL_VIDEO_STATUSES.has(job.status)) {
      ctx.onTask(undefined);
      throw new Error(job.error || VIDEO_STATUS_LABELS[job.status] || "视频生成失败。");
    }
    ctx.onProgress(`${VIDEO_STATUS_LABELS[job.status] ?? "处理中"}… 每 10 秒自动查询`);
    if (Date.now() - pollStart > VIDEO_POLL_MAX_MS) {
      throw new TaskPendingError("自动查询已暂停（超过 30 分钟），任务可能仍在处理中，可点击「继续查询」。");
    }
    try {
      await sleep(VIDEO_POLL_INTERVAL, ctx.signal);
    } catch {
      throw new TaskPendingError("已停止查询，任务仍在方舟处理中，可点击「继续查询」。");
    }
  }
}

async function runSeedance(
  node: CanvasNode,
  inputs: CollectedInputs,
  ctx: ExecContext,
): Promise<MediaRef> {
  const p = node.data.params as unknown as SeedanceParams;
  const prompt = composePrompt(inputs, p.prompt).slice(0, 3000);
  const refCount =
    inputs.media.image.length + inputs.media.video.length + inputs.media.audio.length;
  if (!prompt && !refCount) throw new Error("请填写提示词，或连接参考素材。");
  if (inputs.media.image.length > VIDEO_LIMITS.images) throw new Error("参考图片最多 30 张。");
  if (inputs.media.video.length > VIDEO_LIMITS.videos) throw new Error("参考视频最多 10 个。");
  if (inputs.media.audio.length > VIDEO_LIMITS.audios) throw new Error("参考音频最多 10 段。");

  const content: Array<Record<string, unknown>> = [];
  if (prompt) content.push({ type: "text", text: prompt });
  for (const kind of ["image", "video", "audio"] as MediaKind[]) {
    const urls = await resolveAll(inputs.media[kind], ctx);
    for (const url of urls) {
      const type = `${kind}_url`;
      content.push({ type, [type]: { url }, role: `reference_${kind}` });
    }
  }
  throwIfAborted(ctx.signal);

  const model = ctx.config.model || DEFAULT_VIDEO_MODEL;
  ctx.onProgress("正在提交视频任务…");
  // 提交请求不接入停止信号：请求一旦发出，任务可能已在方舟创建，中途取消会丢失任务 ID。
  const response = await submitVideoTask(
    {
      model,
      content,
      ratio: p.ratio,
      duration: p.duration,
      resolution: p.resolution,
      generate_audio: p.generateAudio,
    },
    ctx.config,
  );
  if (!response.id) throw new Error("接口未返回任务 ID，请到火山方舟控制台确认是否已创建任务。");

  const task: PendingTask = {
    id: response.id,
    startedAt: Date.now(),
    prompt: prompt || "参考素材创作",
    model,
  };
  ctx.onTask(task);
  void upsertJob(
    toStoredJob({ ...jobFromTask(task, p, ctx.canvasId), status: response.status || "queued" }),
  ).catch(() => undefined);
  return pollVideoTask(task, p, ctx);
}

/* --------------------------------- TTS ---------------------------------- */

async function runTts(
  node: CanvasNode,
  inputs: CollectedInputs,
  ctx: ExecContext,
): Promise<MediaRef> {
  const p = node.data.params as unknown as TtsParams;
  const text = composePrompt(inputs, p.text);
  if (!text) throw new Error("请填写文本，或连接一个文本节点。");
  if (text.length > AUDIO_TEXT_LIMIT) throw new Error(`文本不能超过 ${AUDIO_TEXT_LIMIT} 字。`);

  const { config } = ctx;
  const key =
    p.provider === "doubao3" ? config.doubao3Key : p.provider === "doubao" ? config.doubaoKey : config.ttsKey;
  const model =
    p.provider === "doubao3"
      ? config.doubao3Model
      : p.provider === "doubao"
        ? config.doubaoModel
        : config.ttsModel;

  ctx.onProgress("正在合成语音…");
  const blob = await synthesizeSpeech({
    text,
    voice: p.voice,
    rate: p.rate,
    volume: p.volume,
    model,
    provider: p.provider,
    ttsKey: key,
  });
  if (!blob.size) throw new Error("语音服务返回了空音频，请稍后重试。");
  throwIfAborted(ctx.signal);

  const created = Date.now();
  const name = `speech-${created}.mp3`;
  ctx.onProgress("正在保存到本地…");
  const localPath = await uploadToOutputs("audio", blob, name);
  return { kind: "audio", localPath, name, mime: blob.type || "audio/mpeg", createdAt: created };
}

export const EXECUTORS: Partial<
  Record<CanvasNode["type"], (node: CanvasNode, inputs: CollectedInputs, ctx: ExecContext) => Promise<MediaRef>>
> = {
  seedream: runSeedream,
  seedance: runSeedance,
  tts: runTts,
};
