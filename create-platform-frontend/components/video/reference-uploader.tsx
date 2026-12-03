"use client";

import { useEffect, useState } from "react";
import type { ChangeEvent, DragEvent, FormEvent } from "react";
import { Film, ImageIcon, Loader2, Music, Plus, Upload, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { errorMessage } from "@/lib/api-client";
import { VIDEO_ACCEPT, VIDEO_LIMITS } from "@/lib/constants";
import type { Attachment, MediaType } from "@/lib/types";
import { formatBytes, formatDuration, safeMediaUrl } from "@/lib/validate";
import { cn } from "@/lib/utils";

const TYPE_LABELS: Record<MediaType, string> = {
  image: "图片",
  audio: "音频",
  video: "视频",
};

const TYPE_HINTS: Record<MediaType, string> = {
  image: "JPG / PNG / WebP",
  audio: "MP3 / WAV",
  video: "MP4 / MOV",
};

interface ReferenceUploaderProps {
  step: string;
  attachments: Attachment[];
  disabled: boolean;
  inspecting: boolean;
  totalCount: number;
  imageCount: number;
  storageVersion: number;
  onAddFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
  onAddLink: (type: MediaType, url: string) => void;
}

function videoUploadState(item: Attachment, version: number) {
  if (item.uploadStatus === "error") {
    return { label: "上传失败", tone: "text-destructive" };
  }
  if (item.uploadStatus === "uploading") {
    return { label: "上传中", tone: "text-brand-video" };
  }
  if (item.uploadedUrl) {
    const valid =
      item.storageVersion === version &&
      (item.expiresAt ?? 0) > Date.now() + 3_600_000;
    return valid
      ? { label: "已上传", tone: "text-success" }
      : { label: "需重传", tone: "text-amber-600" };
  }
  return { label: "待上传", tone: "text-muted-foreground" };
}

function AttachmentThumb({ item }: { item: Attachment }) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!item.file) return;
    const url = URL.createObjectURL(item.file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 预览地址来自浏览器外部资源，需在挂载后生成并随卸载释放。
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [item.file]);

  const remoteImage =
    !item.file && item.type === "image" ? safeMediaUrl(item.url) : null;
  const imageUrl = objectUrl ?? remoteImage;

  if (item.type === "image" && imageUrl) {
    return (
      <div
        role="img"
        aria-label={item.name}
        className="size-11 shrink-0 rounded-md bg-muted bg-cover bg-center ring-1 ring-border"
        style={{ backgroundImage: `url("${imageUrl}")` }}
      />
    );
  }

  if (item.type === "video" && objectUrl) {
    return (
      <div className="relative size-11 shrink-0 overflow-hidden rounded-md bg-neutral-900 ring-1 ring-border">
        <video
          src={objectUrl}
          muted
          playsInline
          preload="metadata"
          className="size-full object-cover"
        />
        <span className="absolute inset-0 grid place-items-center bg-black/25">
          <Film className="size-4 text-white" />
        </span>
      </div>
    );
  }

  const Icon =
    item.type === "audio" ? Music : item.type === "video" ? Film : ImageIcon;

  return (
    <span className="grid size-11 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground ring-1 ring-border">
      <Icon className="size-4" />
    </span>
  );
}

function AddLinkDialog({
  disabled,
  onAddLink,
}: {
  disabled: boolean;
  onAddLink: (type: MediaType, url: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<MediaType>("image");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (!url.trim()) {
        throw new Error("请输入完整的 http(s) 链接或有效的 asset:// 素材 ID。");
      }
      onAddLink(type, url);
      setUrl("");
      setError("");
      setOpen(false);
    } catch (submitError) {
      setError(errorMessage(submitError));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError("");
      }}
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Plus className="size-3.5" />
        添加链接
      </Button>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>添加素材链接</DialogTitle>
            <DialogDescription>
              支持公网 http(s) 的图片、音频、视频，或已上传到素材库的
              asset:// 资产 ID。
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="link-type">素材类型</Label>
              <Select
                value={type}
                onValueChange={(value) => setType(value as MediaType)}
              >
                <SelectTrigger id="link-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="image">图片</SelectItem>
                  <SelectItem value="audio">音频</SelectItem>
                  <SelectItem value="video">视频</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="link-url">素材链接</Label>
              <Input
                id="link-url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://example.com/clip.mp4 或 asset://asset-xxxx"
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                公网链接需可被火山方舟直接访问；asset:// 需先在素材库完成上传。
              </p>
            </div>

            {error ? (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button type="submit" className="bg-brand-video text-white hover:bg-brand-video/90">
              添加
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ReferenceUploader({
  step,
  attachments,
  disabled,
  inspecting,
  totalCount,
  imageCount,
  storageVersion,
  onAddFiles,
  onRemove,
  onAddLink,
}: ReferenceUploaderProps) {
  const [dragging, setDragging] = useState(false);
  const counts = { image: 0, audio: 0, video: 0 };

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    onAddFiles(Array.from(event.dataTransfer.files));
  }

  function handleInput(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length) onAddFiles(files);
  }

  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-6 place-items-center rounded-full bg-brand-video-soft text-[11px] font-semibold text-brand-video">
            {step}
          </span>
          <h2 className="font-heading text-sm font-semibold">参考素材</h2>
          <Badge variant="secondary" className="font-normal">
            {totalCount} 个
          </Badge>
        </div>
        <AddLinkDialog disabled={disabled} onAddLink={onAddLink} />
      </div>

      <label
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed bg-muted/20 px-4 py-5 text-center transition-colors",
          "hover:border-brand-video/50 hover:bg-brand-video-soft/40",
          dragging && "border-brand-video bg-brand-video-soft",
          disabled && "pointer-events-none opacity-60",
        )}
      >
        <input
          type="file"
          multiple
          accept={VIDEO_ACCEPT}
          className="sr-only"
          disabled={disabled}
          onChange={handleInput}
        />
        <span className="grid size-8 place-items-center rounded-full bg-background text-brand-video ring-1 ring-border">
          {inspecting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Upload className="size-4" />
          )}
        </span>
        <span className="text-xs font-medium text-foreground">
          {inspecting ? "正在校验素材…" : "拖拽素材到这里，或点击选择文件"}
        </span>
        <span className="text-[11px] text-muted-foreground">
          图片 &lt; 30 MB · 视频 ≤ 200 MB · 音频 &lt; 15 MB · 参考音视频各 ≤ 30 秒
        </span>
      </label>

      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
        <span>
          图片 {imageCount} / {VIDEO_LIMITS.images} · 视频{" "}
          {attachments.filter((item) => item.type === "video").length} /{" "}
          {VIDEO_LIMITS.videos} · 音频{" "}
          {attachments.filter((item) => item.type === "audio").length} /{" "}
          {VIDEO_LIMITS.audios}
        </span>
        <span>本地图片与音频合计 ≤ 45 MB</span>
      </div>

      {attachments.length ? (
        <ul className="grid gap-1.5">
          {attachments.map((item) => {
            counts[item.type] += 1;
            const label = `${TYPE_LABELS[item.type]}${counts[item.type]}`;
            const detail = [
              label,
              item.file ? formatBytes(item.size) : "链接参考",
            ];
            if (item.duration) detail.push(formatDuration(item.duration));
            const uploadState =
              item.type === "video" && item.file
                ? videoUploadState(item, storageVersion)
                : null;

            return (
              <li
                key={item.id}
                className="flex items-center gap-2.5 rounded-lg border bg-background p-2"
              >
                <AttachmentThumb item={item} />
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <p className="truncate text-xs font-medium" title={item.name}>
                    {item.name}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {detail.join(" · ")}
                    {uploadState ? (
                      <>
                        {" · "}
                        <span className={uploadState.tone}>
                          {uploadState.label}
                        </span>
                      </>
                    ) : null}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`移除 ${item.name}`}
                  disabled={disabled || item.uploadStatus === "uploading"}
                  onClick={() => onRemove(item.id)}
                  className="shrink-0 text-muted-foreground"
                >
                  <X className="size-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <p className="text-[11px] text-muted-foreground">
        {TYPE_HINTS.image} · {TYPE_HINTS.audio} · {TYPE_HINTS.video}
        ；参考图中的“图片序号”会按上传顺序编号，供虚拟人像与提示词引用。
      </p>
    </section>
  );
}
