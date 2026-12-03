"use client";

/* 生成结果来自任意 Ark 链接，无法为 next/image 预先声明 remotePatterns。 */
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  Clapperboard,
  Images,
  Layers,
  Play,
  Sparkles,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { loadImageRecords, loadJobs } from "@/lib/storage";
import { cn } from "@/lib/utils";

type WorkKind = "video" | "image" | "layers";

interface RecentWork {
  id: string;
  kind: WorkKind;
  created: number;
  prompt: string;
  videoUrl?: string;
  imageUrl?: string;
}

const MAX_ITEMS = 6;

const KIND_META: Record<
  WorkKind,
  { label: string; icon: LucideIcon; badge: string; placeholder: string }
> = {
  video: {
    label: "视频",
    icon: Clapperboard,
    badge: "bg-brand-video-soft text-brand-video",
    placeholder: "bg-brand-video-soft text-brand-video",
  },
  image: {
    label: "图片",
    icon: Images,
    badge: "bg-brand-image-soft text-brand-image",
    placeholder: "bg-brand-image-soft text-brand-image",
  },
  layers: {
    label: "图层",
    icon: Layers,
    badge: "bg-muted text-foreground/70",
    placeholder: "bg-muted text-muted-foreground",
  },
};

async function collectRecentWorks(): Promise<RecentWork[]> {
  const [jobs, records] = await Promise.all([loadJobs(), loadImageRecords()]);

  const videos: RecentWork[] = jobs.map((job) => ({
    id: job.id,
    kind: "video",
    created: Number(job.created) || 0,
    prompt: job.prompt?.trim() || "未填写提示词",
    videoUrl: job.url,
  }));

  const images: RecentWork[] = records.map((record) => {
    if (record.kind === "image") {
      return {
        id: record.id,
        kind: "image",
        created: Number(record.created) || 0,
        prompt: record.prompt?.trim() || "未填写提示词",
        imageUrl: record.url,
      };
    }
    const base =
      record.items?.find((item) => item.isBase) ?? record.items?.[0] ?? null;
    return {
      id: record.id,
      kind: "layers",
      created: Number(record.created) || 0,
      prompt:
        record.prompt?.trim() || record.source?.name || "图层分离结果",
      imageUrl: base?.url || record.source?.url,
    };
  });

  return [...videos, ...images]
    .sort((a, b) => b.created - a.created)
    .slice(0, MAX_ITEMS);
}

function formatRelativeTime(timestamp: number): string {
  if (!timestamp) return "时间未知";
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 30 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  return new Date(timestamp).toLocaleDateString("zh-CN");
}

function WorkPreview({ work }: { work: RecentWork }) {
  const [failed, setFailed] = useState(false);
  const meta = KIND_META[work.kind];
  const PlaceholderIcon = meta.icon;

  if (work.kind === "video" && work.videoUrl && !failed) {
    return (
      <>
        <video
          src={work.videoUrl}
          muted
          playsInline
          preload="metadata"
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex size-9 items-center justify-center rounded-full bg-card/90 text-foreground shadow-sm">
            <Play className="ml-0.5 size-4 fill-current" />
          </span>
        </span>
      </>
    );
  }

  if (work.kind !== "video" && work.imageUrl && !failed) {
    return (
      <img
        src={work.imageUrl}
        alt=""
        loading="lazy"
        className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.02] motion-reduce:transition-none"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <div className={cn("flex size-full items-center justify-center", meta.placeholder)}>
      <PlaceholderIcon className="size-6" />
    </div>
  );
}

function WorkCard({ work }: { work: RecentWork }) {
  const meta = KIND_META[work.kind];
  const BadgeIcon = meta.icon;

  return (
    <Link
      href="/library"
      className="group flex flex-col overflow-hidden rounded-xl border bg-card ring-1 ring-foreground/5 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-muted">
        <WorkPreview work={work} />
        <Badge
          variant="outline"
          className={cn(
            "absolute top-2.5 left-2.5 h-5 gap-1 border-transparent px-1.5 text-[0.7rem] backdrop-blur",
            meta.badge,
          )}
        >
          <BadgeIcon />
          {meta.label}
        </Badge>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <p className="line-clamp-2 text-sm leading-relaxed">{work.prompt}</p>
        <time
          className="mt-auto text-xs text-muted-foreground"
          dateTime={work.created ? new Date(work.created).toISOString() : undefined}
        >
          {formatRelativeTime(work.created)}
        </time>
      </div>
    </Link>
  );
}

function RecentWorksSkeleton() {
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="overflow-hidden rounded-xl border bg-card">
          <Skeleton className="aspect-[16/10] rounded-none" />
          <div className="grid gap-2 p-3">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function RecentWorks() {
  const [works, setWorks] = useState<RecentWork[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // 作品记录存放在本机后端，挂载后异步读取，避免 SSR 水合不一致。
      const recent = await collectRecentWorks();
      if (cancelled) return;
      setWorks(recent);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section aria-labelledby="recent-title" className="mt-12 animate-fade sm:mt-16">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 id="recent-title" className="text-lg font-semibold">
            最近作品
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            视频、图片与图层记录，按时间倒序排列。
          </p>
        </div>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/library">
            查看全部
            <ArrowRight />
          </Link>
        </Button>
      </div>

      {works === null ? (
        <RecentWorksSkeleton />
      ) : works.length === 0 ? (
        <div className="mt-4 flex flex-col items-start gap-4 rounded-2xl border border-dashed bg-card/60 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-video-soft text-brand-video">
              <Sparkles className="size-4" />
            </span>
            <div>
              <p className="text-sm font-medium">还没有作品</p>
              <p className="mt-1 text-sm text-muted-foreground">
                选择上方任一创作模式，生成结果会自动出现在这里。
              </p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/video">
                <Clapperboard />
                生成视频
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/image">
                <Images />
                生成图片
              </Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {works.map((work) => (
            <WorkCard key={`${work.kind}-${work.id}`} work={work} />
          ))}
        </div>
      )}
    </section>
  );
}
