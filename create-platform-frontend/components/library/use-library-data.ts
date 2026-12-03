"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useStudioConfig } from "@/hooks/use-studio-config";
import { apiRequest, errorMessage } from "@/lib/api-client";
import { VIDEO_STATUS_LABELS } from "@/lib/constants";
import {
  findLocalFile,
  findNearbyLocalFile,
  isLocalMediaUrl,
  listLocalFiles,
  mediaUrlFor,
  saveToProject,
  type LocalFile,
} from "@/lib/download";
import {
  loadImageRecords,
  loadJobs,
  saveImageRecords,
  saveJobs,
} from "@/lib/storage";
import type {
  ImageRecord,
  LayersRecord,
  TaskResponse,
  VideoJob,
} from "@/lib/types";
import { isRemoteMedia } from "@/lib/validate";

export type LibraryFilter = "all" | "video" | "image" | "layers";

export type VideoRecord = VideoJob & { kind: "video" };

export type LibraryItem = VideoRecord | ImageRecord | LayersRecord;

export const LIBRARY_FILTERS: ReadonlyArray<{
  value: LibraryFilter;
  label: string;
}> = [
  { value: "all", label: "全部" },
  { value: "video", label: "视频" },
  { value: "image", label: "图片" },
  { value: "layers", label: "图层" },
];

/** 服务商返回的临时链接通常 24 小时后失效。 */
export const LINK_TTL_MS = 24 * 60 * 60 * 1000;

const KNOWN_RESOLUTIONS = new Set(["480p", "720p", "1080p", "4k"]);

export function isLibraryFilter(
  value: string | null | undefined,
): value is LibraryFilter {
  return (
    value === "all" ||
    value === "video" ||
    value === "image" ||
    value === "layers"
  );
}

export function recordKind(item: LibraryItem): Exclude<LibraryFilter, "all"> {
  if (item.kind === "image" || item.kind === "layers") return item.kind;
  return "video";
}

export function isLinkExpired(created?: number): boolean {
  return Boolean(created) && Date.now() - (created as number) > LINK_TTL_MS;
}

interface CleanupTarget {
  kind: "video" | "image";
  id: string;
  created: number;
  url: string;
  filename: string;
}

/** 可自动修复的失效记录：视频/图片，且链接仍是服务商远程地址。 */
function cleanupTarget(item: LibraryItem): CleanupTarget | null {
  if (item.kind === "layers") return null;
  if (!isLinkExpired(item.created)) return null;
  const rawUrl = item.url;
  if (typeof rawUrl !== "string") return null;
  const url = rawUrl.trim();
  // 本地链接已是可长期访问的地址，不再作为待修复目标。
  if (isLocalMediaUrl(url) || !isRemoteMedia(url)) return null;
  if (item.kind === "video") {
    return {
      kind: "video",
      id: item.id,
      created: item.created ?? 0,
      url,
      filename: `video-${item.id}.mp4`,
    };
  }
  const format = (
    item.output_format ||
    item.params?.output_format ||
    "png"
  ).toLowerCase();
  return {
    kind: "image",
    id: item.id,
    created: item.created ?? 0,
    url,
    filename: `${item.id}.${format}`,
  };
}

async function readLibrary(): Promise<LibraryItem[]> {
  const [jobs, records] = await Promise.all([loadJobs(), loadImageRecords()]);
  const videos: VideoRecord[] = jobs.map((job) => ({
    ...job,
    kind: "video",
  }));
  const images: LibraryItem[] = records.map((record) =>
    record.kind === "layers"
      ? { ...record, kind: "layers" as const }
      : { ...record, kind: "image" as const },
  );
  const items: LibraryItem[] = [...videos, ...images];
  return items.sort((a, b) => (b.created || 0) - (a.created || 0));
}

/** 与老站 updateJob 一致：只覆盖接口真正返回的字段。 */
function applyTaskResponse(job: VideoJob, response: TaskResponse): VideoJob {
  const next: VideoJob = { ...job };
  if (response.status) next.status = response.status;
  if (response.content?.video_url) next.url = response.content.video_url;
  if (response.error) {
    next.error = response.error.message || response.error.code || "模型生成失败";
  }
  if (response.duration) next.duration = response.duration;
  if (response.ratio) next.ratio = response.ratio;
  if (
    response.resolution &&
    KNOWN_RESOLUTIONS.has(response.resolution)
  ) {
    next.resolution = response.resolution;
  }
  return next;
}

export interface LibraryData {
  items: LibraryItem[];
  counts: Record<LibraryFilter, number>;
  /** 客户端读取作品记录完成前为 false，避免闪现空状态。 */
  mounted: boolean;
  queryingId: string | null;
  /** 可修复的失效链接数（视频/图片，且链接仍是服务商远程地址）。 */
  expiredCount: number;
  cleaning: boolean;
  queryJob: (job: VideoRecord) => Promise<void>;
  removeItem: (item: LibraryItem) => void;
  repairBrokenLinks: () => Promise<void>;
  linkLocal: (
    kind: "video" | "image",
    id: string,
    path: string,
  ) => Promise<void>;
}

export function useLibraryData(): LibraryData {
  const { config, hasKey, openSettings } = useStudioConfig();
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [mounted, setMounted] = useState(false);
  const [queryingId, setQueryingId] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // 记录存放在本机后端，挂载后异步读取，避免 SSR 水合不一致。
      const stored = await readLibrary();
      if (cancelled) return;
      setItems(stored);
      setMounted(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const counts = useMemo(() => {
    const next = { all: items.length, video: 0, image: 0, layers: 0 };
    for (const item of items) next[recordKind(item)] += 1;
    return next;
  }, [items]);

  const expiredCount = useMemo(
    () => items.filter((item) => cleanupTarget(item) !== null).length,
    [items],
  );

  const queryJob = useCallback(
    async (job: VideoRecord) => {
      if (!hasKey) {
        openSettings();
        toast.error("请先配置 API Key，再查询任务进度。");
        return;
      }
      setQueryingId(job.id);
      try {
        const response = await apiRequest<TaskResponse>(
          `tasks/${encodeURIComponent(job.id)}`,
          { config },
        );
        const jobs = await loadJobs();
        await saveJobs(
          jobs.map((item) =>
            item.id === job.id ? applyTaskResponse(item, response) : item,
          ),
        );
        setItems(await readLibrary());
        const status = response.status ?? job.status;
        toast.success(
          `任务状态：${VIDEO_STATUS_LABELS[status] ?? status}`,
        );
      } catch (error) {
        toast.error(errorMessage(error));
      } finally {
        setQueryingId(null);
      }
    },
    [config, hasKey, openSettings],
  );

  const removeItem = useCallback((item: LibraryItem) => {
    void (async () => {
      if (item.kind === "video") {
        const jobs = await loadJobs();
        await saveJobs(jobs.filter((job) => job.id !== item.id));
      } else {
        const records = await loadImageRecords();
        await saveImageRecords(records.filter((record) => record.id !== item.id));
      }
      setItems(await readLibrary());
    })();
    toast.success("已从本地记录中删除。");
  }, []);

  /** 把单条记录的链接改写为已落盘的本地媒体地址。 */
  const linkLocal = useCallback(
    async (kind: "video" | "image", id: string, path: string) => {
      const url = mediaUrlFor(path);
      if (kind === "video") {
        const jobs = await loadJobs();
        if (!jobs.some((job) => job.id === id)) return;
        await saveJobs(
          jobs.map((job) => (job.id === id ? { ...job, url } : job)),
        );
      } else {
        const records = await loadImageRecords();
        const exists = records.some(
          (record) => record.kind === "image" && record.id === id,
        );
        if (!exists) return;
        await saveImageRecords(
          records.map((record) =>
            record.kind === "image" && record.id === id
              ? { ...record, url }
              : record,
          ),
        );
      }
      setItems(await readLibrary());
    },
    [],
  );

  /**
   * 修复失效链接：优先复用 outputs 里的同名文件，其次重新下载落盘，
   * 两种方式都失败的记录才删除。图层记录不参与。
   */
  const repairBrokenLinks = useCallback(async () => {
    setCleaning(true);
    try {
      const current = await readLibrary();
      const targets = current
        .map((item) => cleanupTarget(item))
        .filter((target): target is CleanupTarget => target !== null);

      if (!targets.length) {
        toast("没有可清理的失效链接。");
        return;
      }

      let files: LocalFile[];
      try {
        files = await listLocalFiles();
      } catch (error) {
        toast.error(`读取本地文件列表失败：${errorMessage(error)}`);
        return;
      }

      const links = new Map<string, string>();
      const removed = new Set<string>();
      const claimed = new Set<string>();
      let linked = 0;
      let downloaded = 0;
      let failed = 0;

      for (const target of targets) {
        const key = `${target.kind}-${target.id}`;
        try {
          const local =
            findLocalFile(
              files.filter((file) => !claimed.has(file.path)),
              target.kind,
              target.id,
            ) ?? findNearbyLocalFile(files, target.kind, target.created, claimed);
          if (local) {
            claimed.add(local.path);
            links.set(key, mediaUrlFor(local.path));
            linked += 1;
            continue;
          }
          const saved = await saveToProject(
            { kind: target.kind, url: target.url, filename: target.filename },
            { silent: true },
          );
          if (saved) {
            links.set(key, mediaUrlFor(saved));
            downloaded += 1;
          } else {
            removed.add(key);
          }
        } catch {
          failed += 1;
        }
      }

      if (links.size || removed.size) {
        const [jobs, records] = await Promise.all([
          loadJobs(),
          loadImageRecords(),
        ]);
        await Promise.all([
          saveJobs(
            jobs
              .filter((job) => !removed.has(`video-${job.id}`))
              .map((job) => {
                const url = links.get(`video-${job.id}`);
                return url ? { ...job, url } : job;
              }),
          ),
          saveImageRecords(
            records
              .filter(
                (record) =>
                  !(
                    record.kind === "image" &&
                    removed.has(`image-${record.id}`)
                  ),
              )
              .map((record) => {
                if (record.kind !== "image") return record;
                const url = links.get(`image-${record.id}`);
                return url ? { ...record, url } : record;
              }),
          ),
        ]);
      }

      setItems(await readLibrary());

      if (linked + downloaded + removed.size > 0) {
        toast.success(
          `已改为本地链接 ${linked} 条，重新下载并改为本地 ${downloaded} 条，清理失效 ${removed.size} 条`,
        );
      }
      if (failed > 0) {
        toast.error(`${failed} 条处理失败，已保留记录。`);
      }
    } finally {
      setCleaning(false);
    }
  }, []);

  return {
    items,
    counts,
    mounted,
    queryingId,
    expiredCount,
    cleaning,
    queryJob,
    removeItem,
    repairBrokenLinks,
    linkLocal,
  };
}
