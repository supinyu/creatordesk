import { uploadVideoToTos } from "@/lib/api-client";
import { mediaUrlFor, type DownloadKind } from "@/lib/download";
import type { StudioConfig, TosConfig } from "@/lib/types";
import { hasTosConfig } from "./video";

export type MediaKind = "image" | "video" | "audio";

/**
 * 一份媒体的所有可用地址。
 * - remoteUrl：方舟返回或用户填写的 http(s) 链接，方舟结果 24 小时内有效。
 * - localPath：已落盘到 outputs/ 的相对路径，经 /api/files/media 长期可访问，但方舟访问不到。
 * - assetId：asset://… 素材，只能原样传给方舟。
 */
export interface MediaRef {
  kind: MediaKind;
  remoteUrl?: string;
  remoteExpiresAt?: number;
  localPath?: string;
  assetId?: string;
  name?: string;
  mime?: string;
  size?: string;
  duration?: number;
  createdAt?: number;
}

/** 方舟生成结果链接的有效期。 */
export const ARK_RESULT_TTL = 24 * 60 * 60 * 1000;
/** 链接剩余有效期低于该值时不再直接交给方舟，避免任务执行中途失效。 */
const REMOTE_SAFETY_MS = 60 * 60 * 1000;
/** 单张图片或单段音频以 Base64 提交时的原始大小上限。 */
const INLINE_LIMITS: Record<MediaKind, number> = {
  image: 30 * 1024 * 1024,
  audio: 15 * 1024 * 1024,
  video: 0,
};

export function displayUrl(ref: MediaRef | null | undefined): string | null {
  if (!ref) return null;
  if (ref.localPath) return mediaUrlFor(ref.localPath);
  return ref.remoteUrl ?? null;
}

export function remoteUsable(ref: MediaRef, now = Date.now()): boolean {
  if (!ref.remoteUrl) return false;
  return !ref.remoteExpiresAt || ref.remoteExpiresAt - now > REMOTE_SAFETY_MS;
}

/** 本次送给方舟前是否需要先把本地视频上传到 TOS。 */
export function needsTosUpload(ref: MediaRef, now = Date.now()): boolean {
  return ref.kind === "video" && !ref.assetId && !remoteUsable(ref, now) && Boolean(ref.localPath);
}

/** 媒体的稳定标识，用于判断输入是否变化（不受链接刷新影响）。 */
export function mediaIdentity(ref: MediaRef): string {
  return ref.localPath || ref.assetId || ref.remoteUrl || "";
}

async function fetchLocalBlob(localPath: string, signal?: AbortSignal): Promise<Blob> {
  const response = await fetch(mediaUrlFor(localPath), { signal });
  if (!response.ok) throw new Error(`本地文件 ${localPath} 读取失败，可能已被删除。`);
  return response.blob();
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("文件读取失败，请重试。"));
    reader.readAsDataURL(blob);
  });
}

export interface ArkResolveContext {
  config: StudioConfig;
  tos: TosConfig;
  signal?: AbortSignal;
}

export interface ArkResolved {
  url: string;
  /** 本次解析产生的新远程地址（如 TOS 签名链接），调用方可回写到来源节点以便复用。 */
  patch?: Partial<MediaRef>;
}

/**
 * 把媒体转换成方舟可访问的地址：
 * asset → 原样；远程链接有效 → 直接用；图片/音频 → 本地文件转 Base64；视频 → 上传 TOS。
 */
export async function resolveForArk(ref: MediaRef, ctx: ArkResolveContext): Promise<ArkResolved> {
  if (ref.assetId) return { url: `asset://${ref.assetId}` };
  if (remoteUsable(ref)) return { url: ref.remoteUrl as string };
  if (!ref.localPath) {
    throw new Error(`${ref.name || "素材"} 的链接已过期且没有本地副本，请重新生成或重新上传。`);
  }

  const blob = await fetchLocalBlob(ref.localPath, ctx.signal);
  if (ref.kind === "video") {
    if (!hasTosConfig(ctx.tos)) {
      throw new Error("本地视频需要先上传到 TOS，请在「API 配置 → 视频文件上传」中填写存储配置。");
    }
    const mime = blob.type || ref.mime || "video/mp4";
    const file = new File([blob], ref.name || "reference.mp4", { type: mime });
    const result = await uploadVideoToTos(file, ctx.config, ctx.tos, mime);
    return {
      url: result.url,
      patch: { remoteUrl: result.url, remoteExpiresAt: result.expiresAt },
    };
  }

  const limit = INLINE_LIMITS[ref.kind];
  if (blob.size > limit) {
    throw new Error(
      `${ref.name || "素材"} 超过 ${Math.round(limit / 1024 / 1024)} MB，无法以 Base64 提交。`,
    );
  }
  return { url: await blobToDataUrl(blob) };
}

async function readSaved(response: Response): Promise<string> {
  let data: { path?: string; error?: { message?: string } } = {};
  try {
    data = await response.json();
  } catch {
    /* 非 JSON 响应 */
  }
  if (!response.ok || !data.path) {
    throw new Error(data.error?.message || `保存到本地失败（${response.status}）`);
  }
  return data.path;
}

/** 把远程结果下载到 outputs/<kind>/，返回本地相对路径；失败返回 null，不影响生成结果本身。 */
export async function persistRemote(
  kind: DownloadKind,
  url: string,
  filename: string,
): Promise<string | null> {
  try {
    const response = await fetch("/api/files/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, url, filename }),
    });
    return await readSaved(response);
  } catch {
    return null;
  }
}

/** 把本地文件或生成的二进制写入 outputs/<kind>/，返回本地相对路径；失败时抛错。 */
export async function uploadToOutputs(
  kind: DownloadKind,
  data: Blob,
  filename: string,
): Promise<string> {
  const response = await fetch(
    `/api/files/upload?kind=${encodeURIComponent(kind)}&filename=${encodeURIComponent(filename)}`,
    {
      method: "POST",
      headers: { "Content-Type": data.type || "application/octet-stream" },
      body: data,
    },
  );
  return readSaved(response);
}
