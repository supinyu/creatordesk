import {
  IMAGE_LIMITS,
  IMAGE_SIZES,
  LAYER_LIMITS,
  VIDEO_LIMITS,
  type ImageResolution,
} from "@/lib/constants";
import { isLocalMediaUrl } from "@/lib/download";
import type { MediaType } from "@/lib/types";

export function formatBytes(bytes?: number): string {
  if (!Number.isFinite(bytes) || !bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function safeMediaUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const url = value.trim();
  if (isLocalMediaUrl(url)) return url;
  return /^https?:\/\//i.test(url) ? url : null;
}

export function isRemoteMedia(value: unknown): boolean {
  return typeof value === "string" && /^https?:\/\//i.test(value.trim());
}

export function normalizeBaseUrl(value: string): string {
  const raw = value.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("API 地址需为完整的 http(s) 地址，例如 https://ark.cn-beijing.volces.com/api/v3。");
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("API 地址需使用 http 或 https 协议。");
  }
  if (!parsed.pathname || parsed.pathname === "/") {
    throw new Error("API 地址需包含版本路径，例如 /api/v3。");
  }
  return raw;
}

export function classifyFile(name: string): MediaType | null {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (/^(jpg|jpeg|png|webp|gif|bmp|tiff|tif)$/.test(ext)) return "image";
  if (/^(mp3|wav)$/.test(ext)) return "audio";
  if (/^(mp4|mov)$/.test(ext)) return "video";
  return null;
}

export function mimeForFile(name: string, type: MediaType): string {
  const ext = name.split(".").pop()?.toLowerCase();
  if (type === "video") return ext === "mov" ? "video/quicktime" : "video/mp4";
  if (type === "audio") return ext === "mp3" ? "audio/mpeg" : "audio/wav";
  const imageMime: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    tif: "image/tiff",
    tiff: "image/tiff",
  };
  return imageMime[ext ?? ""] || `image/${ext || "jpeg"}`;
}

export function fileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("文件读取失败，请重试。"));
    reader.readAsDataURL(file);
  });
}

function loadImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(
      () => finish(new Error("图片读取超时，请换用 JPG / PNG 图片。")),
      15_000,
    );
    function finish(error?: Error, size?: { width: number; height: number }) {
      clearTimeout(timer);
      image.onload = image.onerror = null;
      image.removeAttribute("src");
      if (error) reject(error);
      else resolve(size as { width: number; height: number });
    }
    image.onload = () =>
      finish(undefined, { width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => finish(new Error("图片无法读取，请换用 JPG / PNG / WebP 图片。"));
    image.src = url;
  });
}

export function imageDimensions(source: File | string) {
  if (typeof source === "string") return loadImageDimensions(source);
  const url = URL.createObjectURL(source);
  return loadImageDimensions(url).finally(() => URL.revokeObjectURL(url));
}

function loadAudioDuration(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement("audio");
    const timer = setTimeout(
      () => finish(new Error("音频读取超时，请换用 MP3 / WAV。")),
      15_000,
    );
    function finish(error?: Error, duration?: number) {
      clearTimeout(timer);
      audio.onloadedmetadata = audio.onerror = null;
      audio.removeAttribute("src");
      if (error) reject(error);
      else resolve(duration as number);
    }
    audio.preload = "metadata";
    audio.onloadedmetadata = () => finish(undefined, audio.duration);
    audio.onerror = () => finish(new Error("音频格式无法读取，请换用 MP3 或 WAV。"));
    audio.src = url;
  });
}

function loadVideoMetadata(
  url: string,
): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const timer = setTimeout(
      () => finish(new Error("视频读取超时，请换用可播放的 MP4 / MOV。")),
      15_000,
    );
    function finish(
      error?: Error,
      metadata?: { duration: number; width: number; height: number },
    ) {
      clearTimeout(timer);
      video.onloadedmetadata = video.onerror = null;
      video.removeAttribute("src");
      video.load();
      if (error) reject(error);
      else resolve(metadata as { duration: number; width: number; height: number });
    }
    video.preload = "metadata";
    video.onloadedmetadata = () =>
      finish(undefined, {
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
      });
    video.onerror = () =>
      finish(new Error("视频无法读取，请换用 H.264 编码的 MP4 / MOV。"));
    video.src = url;
  });
}

export interface VideoFileMeta {
  type: MediaType;
  mime: string;
  size: number;
  duration?: number;
  width?: number;
  height?: number;
}

/**
 * Validates one local reference file against the Seedance reference limits.
 * Throws a Chinese message suitable for direct display.
 */
export async function inspectVideoReference(
  file: File,
  existing: VideoFileMeta[],
): Promise<VideoFileMeta> {
  const type = classifyFile(file.name);
  if (!type) throw new Error("支持图片、MP3 / WAV 音频和 MP4 / MOV 视频。");

  const count = existing.filter((item) => item.type === type).length;
  const max =
    type === "image"
      ? VIDEO_LIMITS.images
      : type === "audio"
        ? VIDEO_LIMITS.audios
        : VIDEO_LIMITS.videos;
  if (count >= max) {
    const label = type === "image" ? "参考图片" : type === "audio" ? "参考音频" : "参考视频";
    throw new Error(`${label}最多 ${max} 个，请先移除部分素材。`);
  }

  const limit =
    type === "video"
      ? VIDEO_LIMITS.videoBytes
      : type === "image"
        ? VIDEO_LIMITS.imageBytes
        : VIDEO_LIMITS.audioBytes;
  if (!file.size || (type === "video" ? file.size > limit : file.size >= limit)) {
    throw new Error(
      type === "video"
        ? "视频大小需大于 0 且不超过 200 MB。"
        : type === "image"
          ? "图片大小需大于 0 且小于 30 MB。"
          : "音频大小需大于 0 且小于 15 MB。",
    );
  }

  const inlineTotal =
    existing.reduce(
      (sum, item) => sum + (item.type !== "video" ? item.size : 0),
      0,
    ) + (type !== "video" ? file.size : 0);
  if (inlineTotal > VIDEO_LIMITS.inlineBytes) {
    throw new Error("本地图片与音频总量请保持在 45 MB 内；更多素材请使用公网链接。");
  }

  const mime = mimeForFile(file.name, type);
  const url = URL.createObjectURL(file);

  try {
    if (type === "image") {
      const { width, height } = await loadImageDimensions(url);
      if (Math.min(width, height) < 300 || Math.max(width, height) > 6000) {
        throw new Error("图片边长需为 300–6000 px，宽高比需为 0.4–2.5。");
      }
      const ratio = width / height;
      if (ratio < 0.4 || ratio > 2.5) {
        throw new Error("图片边长需为 300–6000 px，宽高比需为 0.4–2.5。");
      }
      return { type, mime, size: file.size, width, height };
    }

    if (type === "video") {
      const { duration, width, height } = await loadVideoMetadata(url);
      const sum = existing
        .filter((item) => item.type === "video")
        .reduce((total, item) => total + (item.duration || 0), 0);
      if (!Number.isFinite(duration) || duration < 2 || duration > 30 || sum + duration > 30.01) {
        throw new Error("视频需为 2–30 秒，所有参考视频总时长不得超过 30 秒。");
      }
      const ratio = width / height;
      const pixels = width * height;
      if (
        Math.min(width, height) < 300 ||
        Math.max(width, height) > 6000 ||
        ratio < 0.4 ||
        ratio > 2.5 ||
        pixels < 407_696 ||
        pixels > 8_295_044
      ) {
        throw new Error("视频边长需为 300–6000 px，宽高比 0.4–2.5，总像素 407696–8295044。");
      }
      return { type, mime, size: file.size, duration, width, height };
    }

    const duration = await loadAudioDuration(url);
    const sum = existing
      .filter((item) => item.type === "audio")
      .reduce((total, item) => total + (item.duration || 0), 0);
    if (!Number.isFinite(duration) || duration < 2 || duration > 30 || sum + duration > 30.1) {
      throw new Error("音频需为 2–30 秒，所有参考音频总时长不得超过 30 秒。");
    }
    return { type, mime, size: file.size, duration };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function parseAssetIds(value: string): string[] {
  const entries = value.split(/[\s,，;；]+/).filter(Boolean);
  const seen = new Set<string>();
  return entries.map((entry, index) => {
    const assetId = entry.replace(/^asset:\/\//, "");
    if (!/^asset-[a-zA-Z0-9_-]+$/.test(assetId)) {
      throw new Error(
        `第 ${index + 1} 项资产 ID 无效，请使用 asset-… 或 asset://asset-…，多个 ID 用换行或逗号分隔。`,
      );
    }
    if (seen.has(assetId)) throw new Error(`资产 ID 重复：${assetId}`);
    seen.add(assetId);
    return assetId;
  });
}

export function imageSizeFor(ratio: string, resolution: ImageResolution): string {
  const [width, height] = IMAGE_SIZES[resolution][ratio] ?? IMAGE_SIZES[resolution]["1:1"];
  return `${width}x${height}`;
}

export function validateImageReference(
  width: number,
  height: number,
  label: string,
): void {
  if (!(width > 14) || !(height > 14)) throw new Error(`${label} 宽高需大于 14 px。`);
  const ratio = width / height;
  if (ratio < 1 / 16 || ratio > 16) {
    throw new Error(`${label} 宽高比需在 1/16 到 16 之间。`);
  }
  const pixels = width * height;
  if (pixels < 196 || pixels > 36_000_000) {
    throw new Error(`${label} 总像素需在 196 到 3600 万之间。`);
  }
}

export function parsePixelSize(size: string): [number, number] | null {
  const match = /^([1-9][0-9]*)x([1-9][0-9]*)$/.exec(size.trim());
  return match ? [Number(match[1]), Number(match[2])] : null;
}

export function layerSourceIssue(width: number, height: number): string {
  if (!(width > 0) || !(height > 0)) return "图片尺寸无效。";
  const ratio = width / height;
  if (ratio < LAYER_LIMITS.minRatio || ratio > LAYER_LIMITS.maxRatio) {
    return "图片宽高比需在 1/16 到 16 之间。";
  }
  const pixels = width * height;
  if (pixels < LAYER_LIMITS.minPixels || pixels > LAYER_LIMITS.maxPixels) {
    return "总像素需在 512×512（262144）到 6000×6000（3600 万）之间。";
  }
  return "";
}

export function validateLayerSize(size: string): string {
  const pixels = parsePixelSize(size);
  if (!pixels) return "尺寸格式无效，请使用 宽x高。";
  return layerSourceIssue(pixels[0], pixels[1]);
}

export function checkImageBodySize(files: File[]): void {
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > IMAGE_LIMITS.maxBodyBytes) {
    throw new Error("参考图总量过大，请减少图片数量或改用公网链接。");
  }
}

export function formatDuration(seconds?: number): string {
  if (!Number.isFinite(seconds) || !seconds || seconds <= 0) return "—";
  const whole = Math.round(seconds * 10) / 10;
  return `${whole}s`;
}

export function formatDate(timestamp?: number): string {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
