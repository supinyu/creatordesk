"use client";

import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";
import {
  Clock,
  Download,
  ExternalLink,
  Film,
  ImageOff,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { TERMINAL_VIDEO_STATUSES, VIDEO_STATUS_LABELS } from "@/lib/constants";
import { saveToProject, type DownloadKind } from "@/lib/download";
import type { ImageRecord, LayersRecord, VideoStatus } from "@/lib/types";
import { formatDate, isRemoteMedia, safeMediaUrl } from "@/lib/validate";
import {
  isLinkExpired,
  type VideoRecord,
} from "@/components/library/use-library-data";

function CardShell({ children }: { children: ReactNode }) {
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs transition-shadow hover:shadow-md">
      {children}
    </article>
  );
}

/** 由创作画布生成的记录：点击回到对应画布。 */
function CanvasSourceBadge({ canvasId }: { canvasId?: string }) {
  if (!canvasId) return null;
  return (
    <Badge variant="outline" asChild>
      <Link href={`/canvas/${canvasId}`} title="打开生成它的画布">
        来自画布
      </Link>
    </Badge>
  );
}

function ExpiryBadge() {
  return (
    <Badge
      variant="outline"
      className="gap-1 border-amber-300/80 bg-amber-50 text-[0.7rem] font-normal text-amber-700"
    >
      <Clock />
      链接可能已过期
    </Badge>
  );
}

function openInNewTab(url: string | null) {
  if (!url) return;
  window.open(url, "_blank", "noopener,noreferrer");
}

function DownloadAction({
  kind,
  url,
  filename,
  onSaved,
}: {
  kind: DownloadKind;
  url: string | null;
  filename: string;
  onSaved?: (path: string) => void;
}) {
  const [saving, setSaving] = useState(false);

  async function handleDownload() {
    if (!url) return;
    setSaving(true);
    try {
      const saved = await saveToProject({ kind, url, filename });
      if (saved) onSaved?.(saved);
    } finally {
      setSaving(false);
    }
  }

  if (!url) {
    return (
      <Button variant="ghost" size="sm" disabled>
        <Download />
        下载
      </Button>
    );
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={saving}
      onClick={() => void handleDownload()}
    >
      <Download />
      下载
    </Button>
  );
}

function ReuseAction({ href }: { href: string }) {
  return (
    <Button variant="ghost" size="sm" asChild>
      <Link href={href}>
        <Sparkles />
        复用提示词
      </Link>
    </Button>
  );
}

function DeleteRecordButton({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="删除这条记录"
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>删除这条记录？</DialogTitle>
          <DialogDescription>
            仅从当前浏览器移除记录，已生成的媒体链接不会失效。此操作无法撤销。
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            取消
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm();
              setOpen(false);
            }}
          >
            删除
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function statusBadgeClass(status: VideoStatus): string {
  if (status === "succeeded") {
    return "border-transparent bg-success/10 text-success";
  }
  if (status === "failed" || status === "cancelled" || status === "expired") {
    return "border-transparent bg-destructive/10 text-destructive";
  }
  return "border-transparent bg-brand-video-soft text-brand-video";
}

function videoHint(job: VideoRecord, mediaFailed: boolean): string {
  if (mediaFailed) {
    return "视频链接可能已过期，可重新查询任务或到控制台查看。";
  }
  switch (job.status) {
    case "failed":
      return job.error || "任务未完成，请调整提示词或参考素材后重新生成。";
    case "cancelled":
      return "任务已取消，可复用提示词重新生成。";
    case "expired":
      return "任务已过期，请重新提交生成。";
    case "succeeded":
      return "任务已完成，但接口未返回可播放的视频地址。";
    default:
      return "任务正在处理中，可点击「查询进度」获取最新状态。";
  }
}

function videoMeta(job: VideoRecord): string {
  const duration =
    job.duration === -1
      ? "智能时长"
      : job.duration
        ? `${job.duration} 秒`
        : "时长未知";
  return [job.ratio || "画幅未知", job.resolution || "分辨率未知", duration, formatDate(job.created)].join(
    " · ",
  );
}

export function VideoCard({
  job,
  querying,
  onQuery,
  onDelete,
  onSaved,
}: {
  job: VideoRecord;
  querying: boolean;
  onQuery: () => void;
  onDelete: () => void;
  onSaved: (path: string) => void;
}) {
  const url = safeMediaUrl(job.url);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const mediaFailed = Boolean(url) && failedUrl === url;
  const playable = Boolean(url) && !mediaFailed;
  const expired = isRemoteMedia(job.url) && isLinkExpired(job.created);
  const terminal = TERMINAL_VIDEO_STATUSES.has(job.status);
  const statusLabel = VIDEO_STATUS_LABELS[job.status] ?? "状态待查询";
  const prompt = job.prompt?.trim();

  return (
    <CardShell>
      <div className="relative aspect-video w-full overflow-hidden bg-neutral-950">
        {playable ? (
          <video
            className="absolute inset-0 size-full object-contain"
            src={url ?? undefined}
            controls
            playsInline
            preload="metadata"
            onError={() => setFailedUrl(url)}
          />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-1.5 px-6 text-center">
            <Film className="size-5 text-neutral-500" />
            <p className="text-sm font-medium text-neutral-200">{statusLabel}</p>
            <p className="text-xs leading-5 text-neutral-400">
              {videoHint(job, mediaFailed)}
            </p>
          </div>
        )}
        {expired ? (
          <div className="absolute right-2 top-2">
            <ExpiryBadge />
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            variant="outline"
            className="border-transparent bg-brand-video-soft text-brand-video"
          >
            视频
          </Badge>
          <Badge variant="outline" className={statusBadgeClass(job.status)}>
            {statusLabel}
          </Badge>
          <CanvasSourceBadge canvasId={job.canvasId} />
        </div>

        <p className="line-clamp-3 text-sm leading-6 break-words text-foreground/90">
          {prompt || "参考素材创作"}
        </p>
        <p className="numeric text-xs text-muted-foreground">{videoMeta(job)}</p>

        <div className="mt-auto flex flex-wrap items-center gap-1 border-t border-border/60 pt-2.5">
          {!terminal ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onQuery}
              disabled={querying}
            >
              {querying ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              {querying ? "查询中…" : "查询进度"}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            disabled={!url}
            onClick={() => openInNewTab(url)}
          >
            <ExternalLink />
            打开
          </Button>
          <DownloadAction
            kind="video"
            url={url}
            filename={`video-${job.id}.mp4`}
            onSaved={onSaved}
          />
          {prompt ? (
            <ReuseAction href={`/video?prompt=${encodeURIComponent(prompt)}`} />
          ) : null}
          <span className="ml-auto">
            <DeleteRecordButton onConfirm={onDelete} />
          </span>
        </div>
      </div>
    </CardShell>
  );
}

function imageMeta(record: ImageRecord): string {
  const format = (
    record.output_format ||
    record.params?.output_format ||
    ""
  ).toUpperCase();
  return [
    record.params?.ratio,
    record.params?.resolution,
    format,
    formatDate(record.created),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function ImageCard({
  record,
  onDelete,
  onSaved,
}: {
  record: ImageRecord;
  onDelete: () => void;
  onSaved: (path: string) => void;
}) {
  const url = safeMediaUrl(record.url);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const broken = Boolean(url) && failedUrl === url;
  const expired = isRemoteMedia(record.url) && isLinkExpired(record.created);
  const prompt = record.prompt?.trim();
  const alt = prompt || "图片生成";

  const reuseParams = new URLSearchParams();
  if (prompt) reuseParams.set("prompt", prompt);
  if (record.params?.ratio) reuseParams.set("ratio", record.params.ratio);
  if (record.params?.resolution) {
    reuseParams.set("resolution", record.params.resolution);
  }
  const reuseQuery = reuseParams.toString();
  const reuseHref = reuseQuery ? `/image?${reuseQuery}` : "/image";

  return (
    <CardShell>
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted/40">
        {url && !broken ? (
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="group block size-full cursor-zoom-in"
            aria-label="放大查看图片"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={alt}
              loading="lazy"
              decoding="async"
              className="checkerboard size-full object-contain"
              onError={() => setFailedUrl(url)}
            />
            <span className="pointer-events-none absolute bottom-2 right-2 rounded-md bg-foreground/70 px-1.5 py-0.5 text-[0.65rem] text-background opacity-0 transition-opacity group-hover:opacity-100">
              点击放大
            </span>
          </button>
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-1.5 text-muted-foreground">
            <ImageOff className="size-5" />
            <span className="text-xs">
              {broken ? "链接可能已过期" : "暂无图片链接"}
            </span>
          </div>
        )}
        {expired ? (
          <div className="absolute right-2 top-2">
            <ExpiryBadge />
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            variant="outline"
            className="border-transparent bg-brand-image-soft text-brand-image"
          >
            图片
          </Badge>
          <CanvasSourceBadge canvasId={record.canvasId} />
          <span className="numeric text-xs text-muted-foreground">
            {imageMeta(record)}
          </span>
        </div>

        <p className="line-clamp-3 text-sm leading-6 break-words text-foreground/90">
          {prompt || "图片"}
        </p>

        <div className="mt-auto flex flex-wrap items-center gap-1 border-t border-border/60 pt-2.5">
          <Button
            variant="ghost"
            size="sm"
            disabled={!url}
            onClick={() => openInNewTab(url)}
          >
            <ExternalLink />
            打开
          </Button>
          <DownloadAction
            kind="image"
            url={url}
            filename={`${record.id}.${(record.output_format || record.params?.output_format || "png").toLowerCase()}`}
            onSaved={onSaved}
          />
          <ReuseAction href={reuseHref} />
          <span className="ml-auto">
            <DeleteRecordButton onConfirm={onDelete} />
          </span>
        </div>
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] gap-3 sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="pr-8 text-sm font-medium">
              图片预览
            </DialogTitle>
            <DialogDescription className="line-clamp-2 text-xs">
              {alt}
            </DialogDescription>
          </DialogHeader>
          {url ? (
            <div className="checkerboard overflow-hidden rounded-lg border border-border/70">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={alt}
                className="max-h-[70vh] w-full object-contain"
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </CardShell>
  );
}

function layersMeta(record: LayersRecord, layerCount: number): string {
  return [
    record.params?.size || "尺寸未知",
    `${layerCount} 个图层`,
    formatDate(record.created),
  ].join(" · ");
}

export function LayersCard({
  record,
  onDelete,
}: {
  record: LayersRecord;
  onDelete: () => void;
}) {
  const items = Array.isArray(record.items) ? record.items : [];
  const base = items.find((item) => item.isBase) ?? items[0];
  const thumbUrl = safeMediaUrl(base?.url);
  const layerCount = items.filter((item) => !item.isBase).length;
  const sourceUrl = safeMediaUrl(record.source?.url) ?? thumbUrl;
  const expired = Boolean(thumbUrl) && isLinkExpired(record.created);
  const prompt = record.prompt?.trim();
  const viewHref = sourceUrl
    ? `/image?tab=layers&source=${encodeURIComponent(sourceUrl)}`
    : null;

  return (
    <CardShell>
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted/40">
        {thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbUrl}
            alt={prompt || "图层分离底图"}
            loading="lazy"
            decoding="async"
            className="checkerboard size-full object-contain"
          />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-1.5 text-muted-foreground">
            <ImageOff className="size-5" />
            <span className="text-xs">暂无底图链接</span>
          </div>
        )}
        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-foreground/75 px-1.5 py-0.5 text-[0.65rem] text-background">
          <Layers className="size-3" />
          {layerCount} 个图层
        </span>
        {expired ? (
          <div className="absolute right-2 top-2">
            <ExpiryBadge />
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary">图层</Badge>
          <span className="numeric text-xs text-muted-foreground">
            {layersMeta(record, layerCount)}
          </span>
        </div>

        <p className="line-clamp-3 text-sm leading-6 break-words text-foreground/90">
          {prompt || "自动识别主体并拆分图层"}
        </p>

        <div className="mt-auto flex flex-wrap items-center gap-1 border-t border-border/60 pt-2.5">
          {viewHref ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={viewHref}>
                <Layers />
                查看
              </Link>
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled>
              <Layers />
              查看
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            disabled={!sourceUrl}
            onClick={() => openInNewTab(sourceUrl)}
          >
            <ExternalLink />
            打开
          </Button>
          <span className="ml-auto">
            <DeleteRecordButton onConfirm={onDelete} />
          </span>
        </div>
      </div>
    </CardShell>
  );
}
