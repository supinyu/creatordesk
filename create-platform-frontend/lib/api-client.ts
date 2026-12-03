import { DEFAULT_BASE_URL } from "@/lib/constants";
import type {
  AsrConfig,
  AsrProvider,
  AsrResult,
  AudioConfig,
  SpeechWordTiming,
  StudioConfig,
  TosConfig,
  TtsProvider,
} from "@/lib/types";

export class ApiError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "请求失败，请稍后重试。";
}

interface ApiOptions {
  method?: "GET" | "POST";
  body?: unknown;
  config?: StudioConfig;
  timeout?: number;
  signal?: AbortSignal;
}

/**
 * Calls the backend through the Next.js proxy.
 * The proxy adds the optional access token and forwards the Ark credentials.
 */
export async function apiRequest<T>(
  path: string,
  { method = "GET", body, config, timeout = 95_000, signal }: ApiOptions = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });

  try {
    const response = await fetch(`/api/${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config?.key || ""}`,
        "X-Seedance-Server-Key":
          !config?.key && config?.serverKey ? "1" : "0",
        "X-Ark-Base": config?.baseUrl || DEFAULT_BASE_URL,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new ApiError(
        "后端服务响应异常，请确认 FastAPI 后端已启动。",
        response.status,
      );
    }

    if (!response.ok) {
      const payload = data as {
        error?: { message?: string };
        message?: string;
      };
      throw new ApiError(
        payload.error?.message ||
          payload.message ||
          `请求失败（${response.status}）`,
        response.status,
      );
    }

    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(
        "请求超时。若刚刚提交了生成任务，请先到对应平台控制台确认任务是否已创建，再决定是否重试。",
      );
    }
    if (error instanceof TypeError) {
      throw new ApiError(
        "无法连接后端服务，请确认后端已启动（代理地址可通过 SEEDANCE_BACKEND_URL 配置）。",
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

export interface VideoUploadResult {
  url: string;
  expiresAt: number;
}

export async function loadAudioConfig(
  provider?: TtsProvider,
): Promise<AudioConfig> {
  const query = provider ? `?provider=${encodeURIComponent(provider)}` : "";
  return apiRequest<AudioConfig>(`audio/config${query}`, { timeout: 8_000 });
}

export async function loadAsrConfig(
  provider?: AsrProvider,
): Promise<AsrConfig | null> {
  const query = provider ? `?provider=${encodeURIComponent(provider)}` : "";
  try {
    return await apiRequest<AsrConfig>(`asr/config${query}`, {
      timeout: 8_000,
    });
  } catch {
    return null;
  }
}

export interface TranscribeOptions {
  provider?: AsrProvider;
  model?: string;
  /** 仅用于请求头 X-ASR-Key，不会写入请求体。 */
  asrKey?: string;
  signal?: AbortSignal;
}

const ASR_TIMEOUT = 180_000;

export async function transcribeAudio(
  file: File,
  { provider, model, asrKey, signal }: TranscribeOptions = {},
): Promise<AsrResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ASR_TIMEOUT);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });

  const params = new URLSearchParams();
  if (provider) params.set("provider", provider);
  const trimmedModel = model?.trim();
  if (trimmedModel) params.set("model", trimmedModel);
  const query = params.toString();

  const headers: Record<string, string> = {
    "Content-Type": file.type || "application/octet-stream",
  };
  const trimmedKey = asrKey?.trim();
  if (trimmedKey) headers["X-ASR-Key"] = trimmedKey;

  try {
    const response = await fetch(
      `/api/asr/transcribe${query ? `?${query}` : ""}`,
      {
        method: "POST",
        headers,
        body: file,
        signal: controller.signal,
      },
    );

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new ApiError(
        "语音识别服务响应异常，请确认 FastAPI 后端已启动。",
        response.status,
      );
    }

    if (!response.ok) {
      const payload = data as {
        error?: { message?: string };
        message?: string;
      };
      throw new ApiError(
        payload.error?.message ||
          payload.message ||
          `语音识别失败（${response.status}）`,
        response.status,
      );
    }

    return data as AsrResult;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("语音识别超时，请缩短音频后重试。");
    }
    if (error instanceof TypeError) {
      throw new ApiError("无法连接后端服务，请确认后端已启动。");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

export interface SpeechInput {
  text: string;
  voice: string;
  rate: number;
  volume: number;
  model?: string;
  provider?: TtsProvider;
  /** 仅用于请求头 X-TTS-Key，不会写入请求体。 */
  ttsKey?: string;
}

const SPEECH_TIMEOUT = 180_000;

export async function synthesizeSpeech(input: SpeechInput): Promise<Blob> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SPEECH_TIMEOUT);
  const { ttsKey, model, provider, ...payload } = input;
  const body: Record<string, unknown> = { ...payload };
  const trimmedModel = model?.trim();
  if (trimmedModel) body.model = trimmedModel;
  if (provider) body.provider = provider;
  try {
    const response = await fetch("/api/audio/speech", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-TTS-Key": ttsKey ?? "",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      let message = "";
      try {
        const data = (await response.json()) as { error?: { message?: string } };
        message = data.error?.message?.trim() || "";
      } catch {
        /* 非 JSON 错误响应，回退到状态码提示 */
      }
      throw new ApiError(
        message || `语音合成失败（${response.status}）`,
        response.status,
      );
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("audio/")) {
      throw new ApiError("语音服务未返回音频数据，请稍后重试。");
    }

    return await response.blob();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("语音合成超时，请缩短文本后重试。");
    }
    if (error instanceof TypeError) {
      throw new ApiError("无法连接后端服务，请确认后端已启动。");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export interface SpeechTimelineResult {
  blob: Blob;
  timeline: SpeechWordTiming[];
  durationMs: number;
}

/** 合成语音并同时返回字词级时间戳（仅豆包语音合成 3.0 支持）。 */
export async function synthesizeSpeechWithTimeline(
  input: SpeechInput,
): Promise<SpeechTimelineResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SPEECH_TIMEOUT);
  const { ttsKey, model, provider, ...payload } = input;
  const body: Record<string, unknown> = { ...payload };
  const trimmedModel = model?.trim();
  if (trimmedModel) body.model = trimmedModel;
  if (provider) body.provider = provider;
  try {
    const response = await fetch("/api/audio/speech/timeline", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-TTS-Key": ttsKey ?? "",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    let data: {
      audio?: string;
      mimeType?: string;
      timeline?: SpeechWordTiming[];
      durationMs?: number;
      error?: { message?: string };
    };
    try {
      data = (await response.json()) as typeof data;
    } catch {
      throw new ApiError("语音服务响应异常，请确认 FastAPI 后端已启动。", response.status);
    }

    if (!response.ok) {
      throw new ApiError(
        data.error?.message?.trim() || `语音合成失败（${response.status}）`,
        response.status,
      );
    }
    if (!data.audio) {
      throw new ApiError("语音服务未返回音频数据，请稍后重试。");
    }

    const bytes = Uint8Array.from(atob(data.audio), (ch) => ch.charCodeAt(0));
    return {
      blob: new Blob([bytes], { type: data.mimeType || "audio/mpeg" }),
      timeline: Array.isArray(data.timeline) ? data.timeline : [],
      durationMs: Number(data.durationMs) || 0,
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("语音合成超时，请缩短文本后重试。");
    }
    if (error instanceof TypeError) {
      throw new ApiError("无法连接后端服务，请确认后端已启动。");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function uploadVideoToTos(
  file: File,
  config: StudioConfig,
  tos: TosConfig,
  mime: string,
): Promise<VideoUploadResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12 * 60 * 1000);
  try {
    const response = await fetch("/api/uploads/video", {
      method: "POST",
      headers: {
        "Content-Type": mime,
        Authorization: `Bearer ${config.key || ""}`,
        "X-TOS-Config": JSON.stringify(tos),
      },
      body: file,
      signal: controller.signal,
    });

    let data: { url?: string; expiresAt?: number; error?: { message?: string } };
    try {
      data = await response.json();
    } catch {
      throw new ApiError("上传服务响应异常，请重新启动后端服务。");
    }

    if (!response.ok) {
      throw new ApiError(
        data.error?.message || `视频上传失败（${response.status}）`,
        response.status,
      );
    }
    if (
      !data.url ||
      !/^https?:\/\//i.test(data.url) ||
      !Number.isFinite(data.expiresAt) ||
      (data.expiresAt as number) <= Date.now() + 60 * 60 * 1000
    ) {
      throw new ApiError("上传服务未返回有效的视频链接。");
    }
    return { url: data.url, expiresAt: data.expiresAt as number };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("视频上传超时，请检查网络后重试。");
    }
    if (error instanceof TypeError) {
      throw new ApiError("无法连接上传服务，请确认后端已启动。");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
