"use client";

import { useState } from "react";
import { Download, ExternalLink, Film, Loader2, RotateCw } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TERMINAL_VIDEO_STATUSES, VIDEO_STATUS_LABELS } from "@/lib/constants";
import { saveToProject } from "@/lib/download";
import type { VideoJob } from "@/lib/types";
import { safeMediaUrl } from "@/lib/validate";
import { cn } from "@/lib/utils";

interface PreviewPanelProps {
  job: VideoJob | null;
  queryError: string;
  progressText: string;
  onRetry: () => void;
}

function ratioLabel(ratio?: string) {
  if (!ratio) return "—";
  if (ratio === "adaptive") return "自动画幅";
  return ratio;
}

function resolutionLabel(resolution?: string) {
  if (!resolution) return "—";
  return resolution === "4k" ? "4K" : resolution;
}

function durationLabel(duration?: number) {
  if (!duration || duration < 0) return "智能时长";
  return `${duration} 秒`;
}

export function PreviewPanel({
  job,
  queryError,
  progressText,
  onRetry,
}: PreviewPanelProps) {
  const [saving, setSaving] = useState(false);
  const videoUrl = job && job.status === "succeeded" ? safeMediaUrl(job.url) : null;
  const failed = Boolean(job && TERMINAL_VIDEO_STATUSES.has(job.status) && job.status !== "succeeded");
  const paused = Boolean(queryError);
  const statusLabel = paused
    ? "查询暂停"
    : job
      ? VIDEO_STATUS_LABELS[job.status] || "正在提交"
      : "待生成";

  const title = paused
    ? "暂时无法获取进度"
    : job?.status === "submitting"
      ? "正在准备素材"
      : (job && VIDEO_STATUS_LABELS[job.status]) || "等待你的第一个镜头";

  const description = paused
    ? queryError
    : job?.status === "submitting" && progressText
      ? progressText
      : failed
        ? (job?.error || "任务未完成，请调整提示词或参考素材后重新生成。")
        : job?.status === "succeeded"
          ? "任务已完成，但接口未返回可播放的视频地址，请到控制台查看结果。"
          : "视频生成中，任务状态每 10 秒自动更新。";

  function handlePlaybackError() {
    if (job?.resolution === "4k") {
      toast("4K 视频为 HEVC 编码，当前浏览器可能无法播放，请下载后使用支持 HEVC 的播放器。");
      return;
    }
    toast("视频链接可能已过期，可重新查询任务或到控制台查看。");
  }

  async function handleDownload() {
    if (!videoUrl || !job) return;
    setSaving(true);
    try {
      await saveToProject({
        kind: "video",
        filename: `video-${job.id}.mp4`,
        url: videoUrl,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle>作品预览</CardTitle>
        <CardDescription>提交后自动轮询生成进度</CardDescription>
        <CardAction>
          <Badge
            variant={failed || paused ? "destructive" : "outline"}
            className={cn(
              !failed && !paused && job && "border-brand-video/30 bg-brand-video-soft text-brand-video",
            )}
          >
            {statusLabel}
          </Badge>
        </CardAction>
      </CardHeader>

      <CardContent className="px-0">
        <div className="relative aspect-video w-full overflow-hidden bg-neutral-950">
          {videoUrl ? (
            <video
              key={videoUrl}
              src={videoUrl}
              controls
              playsInline
              preload="metadata"
              onError={handlePlaybackError}
              className="h-full w-full bg-black object-contain"
            />
          ) : job ? (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-muted/40 px-6 text-center">
              {failed || paused ? (
                <span className="grid size-11 place-items-center rounded-full bg-destructive/10 text-destructive">
                  <Film className="size-5" />
                </span>
              ) : (
                <Loader2 className="size-7 animate-spin text-brand-video" />
              )}
              <div className="grid gap-1">
                <p className="font-heading text-sm font-semibold text-foreground">
                  {title}
                </p>
                <p className="max-w-sm text-xs leading-relaxed text-balance text-muted-foreground">
                  {description}
                </p>
              </div>
              {job.id ? (
                <code className="rounded bg-background/80 px-2 py-1 font-mono text-[10px] text-muted-foreground">
                  任务 ID · {job.id}
                </code>
              ) : null}
              {paused && job.id ? (
                <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                  <RotateCw className="size-3.5" />
                  手动重试
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-muted/40 px-6 text-center">
              <span className="grid size-12 place-items-center rounded-2xl bg-background text-muted-foreground ring-1 ring-border">
                <Film className="size-5" />
              </span>
              <div className="grid gap-1">
                <p className="font-heading text-sm font-semibold text-foreground">
                  等待你的第一个镜头
                </p>
                <p className="max-w-xs text-xs leading-relaxed text-balance text-muted-foreground">
                  填写提示词或添加参考素材，生成的视频会在这里播放。
                </p>
              </div>
            </div>
          )}
        </div>

        {videoUrl && job ? (
          <div className="grid gap-3 border-t px-4 py-4">
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="outline">{ratioLabel(job.ratio)}</Badge>
              <Badge variant="outline">时长 · {durationLabel(job.duration)}</Badge>
              <Badge variant="outline">画质 · {resolutionLabel(job.resolution)}</Badge>
              <Badge variant="outline">
                {job.generate_audio ? "含同步音频" : "无音频"}
              </Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" className="bg-brand-video text-white hover:bg-brand-video/90">
                <a href={videoUrl} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-3.5" />
                  打开视频
                </a>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleDownload()}
                disabled={saving}
              >
                <Download className="size-3.5" />
                下载视频
              </Button>
            </div>
            {job.resolution === "4k" ? (
              <Alert className="border-amber-300/70 bg-amber-50 text-amber-900">
                <AlertDescription className="text-xs text-amber-900/80">
                  4K 结果为 10bit HEVC 编码，若页面无法播放请下载后用支持 HEVC
                  的播放器查看。
                </AlertDescription>
              </Alert>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
