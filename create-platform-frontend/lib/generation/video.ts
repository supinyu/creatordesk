import { apiRequest } from "@/lib/api-client";
import { VIDEO_RESOLUTIONS } from "@/lib/constants";
import type { StudioConfig, TaskResponse, TosConfig, VideoJob } from "@/lib/types";

/** Seedance 任务请求体，与视频工作台提交的字段一致。 */
export interface VideoTaskBody {
  model: string;
  content: Array<Record<string, unknown>>;
  ratio: string;
  duration: number;
  resolution: string;
  generate_audio: boolean;
}

export function hasTosConfig(tos: TosConfig): boolean {
  return ["bucket", "region", "accessKey", "secretKey"].every((field) =>
    Boolean(tos[field as keyof TosConfig]),
  );
}

/** 作品记录只保留可序列化的必要字段。 */
export function toStoredJob(job: VideoJob): VideoJob {
  const stored: VideoJob = {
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
  if (job.source) stored.source = job.source;
  if (job.canvasId) stored.canvasId = job.canvasId;
  return stored;
}

/** 把任务查询结果合并进本地任务记录。 */
export function applyTaskResponse(job: VideoJob, response: TaskResponse): VideoJob {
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

export function submitVideoTask(
  body: VideoTaskBody,
  config: StudioConfig,
  signal?: AbortSignal,
): Promise<TaskResponse> {
  return apiRequest<TaskResponse>("tasks", {
    method: "POST",
    body,
    config,
    signal,
  });
}

export function queryVideoTask(
  id: string,
  config: StudioConfig,
  signal?: AbortSignal,
): Promise<TaskResponse> {
  return apiRequest<TaskResponse>(`tasks/${encodeURIComponent(id)}`, {
    config,
    signal,
  });
}
