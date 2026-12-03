import { toast } from "sonner";

export type DownloadKind =
  | "video"
  | "image"
  | "layers"
  | "audio"
  | "subtitle";

export interface SaveToProjectInput {
  kind: DownloadKind;
  filename: string;
  url?: string;
  blob?: Blob;
  text?: string;
}

interface SavedFile {
  path: string;
  size: number;
}

async function responseMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as {
      error?: { message?: string };
      detail?: string;
      message?: string;
    };
    return (
      data.error?.message ||
      data.detail ||
      data.message ||
      `请求失败（${response.status}）`
    );
  } catch {
    return `请求失败（${response.status}）`;
  }
}

function triggerAnchorDownload(href: string, filename: string) {
  if (typeof document === "undefined") return;
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = "noreferrer";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/** 后端保存失败时退回浏览器原生下载。 */
function fallbackDownload({ url, blob, text, filename }: SaveToProjectInput) {
  if (url) {
    triggerAnchorDownload(url, filename);
    return;
  }
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return;
  }
  const payload =
    blob ?? new Blob([text ?? ""], { type: "text/plain;charset=utf-8" });
  const objectUrl = URL.createObjectURL(payload);
  triggerAnchorDownload(objectUrl, filename);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
}

export interface SaveToProjectOptions {
  /** 批量场景：不弹 toast，失败时也不回退浏览器下载。 */
  silent?: boolean;
}

/**
 * 把生成结果保存到项目 outputs/<kind>/ 目录。
 * 仅传 url、blob、text 之一；成功返回 saved.path，失败时回退浏览器下载并返回 null。
 */
export async function saveToProject(
  input: SaveToProjectInput,
  options: SaveToProjectOptions = {},
): Promise<string | null> {
  const { silent = false } = options;
  const { kind, filename, url, blob, text } = input;
  if (url && isLocalMediaUrl(url)) {
    if (!silent) fallbackDownload({ kind, url, blob, text, filename });
    return null;
  }
  const sourceCount = [url, blob, text].filter(
    (value) => value !== undefined && value !== null && value !== "",
  ).length;
  if (sourceCount !== 1) {
    if (!silent) toast("保存参数有误，请稍后重试。");
    return null;
  }

  try {
    let payload: Blob | null = blob ?? null;
    if (!payload && url?.startsWith("blob:")) {
      payload = await (await fetch(url)).blob();
    }

    let response: Response;
    if (payload) {
      response = await fetch(
        `/api/files/upload?kind=${encodeURIComponent(kind)}&filename=${encodeURIComponent(filename)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": payload.type || "application/octet-stream",
          },
          body: payload,
        },
      );
    } else if (url) {
      response = await fetch("/api/files/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, url, filename }),
      });
    } else {
      response = await fetch("/api/files/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, text, filename }),
      });
    }

    if (!response.ok) {
      throw new Error(await responseMessage(response));
    }

    const saved = (await response.json()) as SavedFile;
    if (!silent) toast(`已保存到 ${saved.path}`);
    return saved.path;
  } catch (error) {
    if (silent) return null;
    const message =
      error instanceof Error && error.message ? error.message : "网络异常";
    toast(`保存到本地失败：${message}，已回退浏览器下载`);
    fallbackDownload(input);
    return null;
  }
}

export interface LocalFile {
  kind: DownloadKind;
  path: string;
  name: string;
  size: number;
  mtime: number;
}

export const LOCAL_MEDIA_PREFIX = "/api/files/media?path=";

export function mediaUrlFor(path: string): string {
  return `${LOCAL_MEDIA_PREFIX}${encodeURIComponent(path)}`;
}

export function isLocalMediaUrl(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(LOCAL_MEDIA_PREFIX);
}

export async function listLocalFiles(): Promise<LocalFile[]> {
  const response = await fetch("/api/files/index", { cache: "no-store" });
  if (!response.ok) throw new Error(await responseMessage(response));
  const data = (await response.json()) as { files?: LocalFile[] };
  return Array.isArray(data.files) ? data.files : [];
}

export function findLocalFile(
  files: LocalFile[],
  kind: DownloadKind,
  id: string,
): LocalFile | null {
  const matches = files.filter(
    (file) => file.kind === kind && file.name.includes(id),
  );
  if (!matches.length) return null;
  return matches.reduce((latest, file) =>
    file.mtime > latest.mtime ? file : latest,
  );
}

/** 文件名里由下载时间生成的毫秒时间戳（如 image-1795167795450）。 */
function filenameTimestamp(name: string): number | null {
  const stamps = name.match(/\d{13,}/g);
  if (!stamps?.length) return null;
  return Math.max(...stamps.map((stamp) => Number(stamp)));
}

/**
 * 图片表单下载的文件名用的是下载时刻（比记录 id 晚几秒），
 * 记录 id 无法直接命中时，按创建时间就近匹配一个未被占用的同类型文件。
 */
export function findNearbyLocalFile(
  files: LocalFile[],
  kind: DownloadKind,
  created: number,
  claimed: Set<string>,
  windowMs = 180_000,
): LocalFile | null {
  if (!created) return null;
  let best: LocalFile | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const file of files) {
    if (file.kind !== kind || claimed.has(file.path)) continue;
    const stamp = filenameTimestamp(file.name);
    if (stamp === null) continue;
    const diff = stamp - created;
    if (diff < -2_000 || diff > windowMs) continue;
    if (diff < bestDiff) {
      best = file;
      bestDiff = diff;
    }
  }
  return best;
}
