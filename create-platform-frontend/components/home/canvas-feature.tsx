"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  AudioLines,
  Clapperboard,
  Images,
  Play,
  Type,
  Workflow,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listCanvases, type CanvasIndexItem } from "@/lib/storage";
import { cn } from "@/lib/utils";

const MAX_RECENT = 3;

function formatRelativeTime(timestamp: number): string {
  if (!timestamp) return "时间未知";
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 30 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  return new Date(timestamp).toLocaleDateString("zh-CN");
}

/* ---------- 示意图：静态的迷你节点工作流 ---------- */

interface MiniNodeProps {
  icon: LucideIcon;
  title: string;
  tone: string;
  className: string;
  children: React.ReactNode;
}

function MiniNode({ icon: Icon, title, tone, className, children }: MiniNodeProps) {
  return (
    <div
      className={cn(
        "absolute flex flex-col gap-1.5 rounded-lg border bg-card p-2 shadow-sm ring-1 ring-foreground/5",
        className,
      )}
    >
      <div className="flex items-center gap-1.5">
        <span className={cn("flex size-4 items-center justify-center rounded", tone)}>
          <Icon className="size-2.5" />
        </span>
        <span className="truncate text-[11px] font-medium">{title}</span>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

// 节点位置与连线端点使用同一套百分比坐标（viewBox 0 0 100 100）。
const EDGES = [
  { d: "M27 50 C 32.5 50, 32.5 23, 38 23", color: "var(--muted-foreground)" },
  { d: "M27 50 C 32.5 50, 32.5 75, 38 75", color: "var(--muted-foreground)" },
  { d: "M62 23 C 67.5 23, 67.5 44, 73 44", color: "var(--brand-image)" },
  { d: "M62 75 C 67.5 75, 67.5 58, 73 58", color: "var(--brand-audio)" },
];

function FlowIllustration() {
  return (
    <div
      aria-hidden
      className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border bg-muted/40 bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:14px_14px]"
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full"
      >
        {EDGES.map((edge) => (
          <path
            key={edge.d}
            d={edge.d}
            fill="none"
            stroke={edge.color}
            strokeWidth={1.75}
            strokeOpacity={0.75}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>

      <MiniNode
        icon={Type}
        title="文本"
        tone="bg-muted text-foreground/70"
        className="top-[38%] left-[3%] h-[24%] w-[24%]"
      >
        <div className="grid gap-1 pt-0.5">
          <span className="h-1 w-full rounded-full bg-muted-foreground/25" />
          <span className="h-1 w-4/5 rounded-full bg-muted-foreground/25" />
          <span className="h-1 w-3/5 rounded-full bg-muted-foreground/25" />
        </div>
      </MiniNode>

      <MiniNode
        icon={Images}
        title="图片生成"
        tone="bg-brand-image-soft text-brand-image"
        className="top-[8%] left-[38%] h-[30%] w-[24%]"
      >
        <div className="size-full rounded bg-gradient-to-br from-brand-image/35 via-brand-image-soft to-brand-video/25" />
      </MiniNode>

      <MiniNode
        icon={AudioLines}
        title="语音合成"
        tone="bg-brand-audio-soft text-brand-audio"
        className="top-[62%] left-[38%] h-[26%] w-[24%]"
      >
        <div className="flex h-full items-center gap-[3px]">
          {[40, 75, 55, 90, 35, 65, 80, 45, 60, 30, 70, 50].map((height, index) => (
            <span
              key={index}
              className="w-[3px] rounded-full bg-brand-audio/60"
              style={{ height: `${height}%` }}
            />
          ))}
        </div>
      </MiniNode>

      <MiniNode
        icon={Clapperboard}
        title="视频生成"
        tone="bg-brand-video-soft text-brand-video"
        className="top-[30%] left-[73%] h-[40%] w-[24%]"
      >
        <div className="relative flex size-full items-center justify-center rounded bg-gradient-to-br from-brand-video/40 via-brand-video-soft to-brand-image/30">
          <span className="flex size-5 items-center justify-center rounded-full bg-card/90 shadow-sm">
            <Play className="ml-px size-2.5 fill-current text-brand-video" />
          </span>
        </div>
      </MiniNode>
    </div>
  );
}

/* ---------- 最近画布 ---------- */

function RecentCanvases() {
  const [items, setItems] = useState<CanvasIndexItem[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listCanvases()
      .then((list) => {
        if (!cancelled) setItems(list.slice(0, MAX_RECENT));
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (items === null) {
    return (
      <div className="grid gap-2">
        {Array.from({ length: 2 }).map((_, index) => (
          <Skeleton key={index} className="h-11 rounded-lg" />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <p className="rounded-lg border border-dashed bg-card/60 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
        还没有画布。新建后会自带「文本 → 图片 → 视频」示例，改改提示词就能运行。
      </p>
    );
  }

  return (
    <ul className="grid gap-1.5">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={`/canvas/${item.id}`}
            className="group/item flex items-center gap-3 rounded-lg border bg-card px-3 py-2 transition-colors hover:border-brand-video/40 hover:bg-brand-video-soft/40 focus-visible:ring-2 focus-visible:ring-brand-video/40 focus-visible:outline-none"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand-video-soft text-brand-video">
              <Workflow className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {item.nodeCount} 个节点 · {formatRelativeTime(item.updatedAt)}
            </span>
            <ArrowRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover/item:translate-x-0.5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ---------- 首页画布主推区 ---------- */

const STEPS = [
  { label: "写提示词", dot: "bg-muted-foreground" },
  { label: "生成图片", dot: "bg-brand-image" },
  { label: "图生视频", dot: "bg-brand-video" },
  { label: "配上旁白", dot: "bg-brand-audio" },
];

export function CanvasFeature() {
  return (
    <section
      aria-labelledby="canvas-title"
      className="relative mt-8 animate-rise overflow-hidden rounded-2xl border bg-card p-5 ring-1 ring-foreground/5 sm:mt-10 sm:p-7"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -top-24 -left-20 size-72 rounded-full bg-brand-video-soft opacity-70 blur-3xl"
      />

      <div className="relative grid items-center gap-7 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-10">
        <div className="flex min-w-0 flex-col gap-5">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-video-soft px-2.5 py-0.5 text-xs font-medium text-brand-video">
              <Workflow className="size-3.5" />
              节点工作流
            </span>
            <h2 id="canvas-title" className="mt-3 text-2xl font-semibold tracking-tight">
              创作画布
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              把提示词、参考素材和各项生成能力连成一条链路。上游的结果自动流向下游，改了哪一步就只重跑哪一步。
            </p>
          </div>

          <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-xs">
            {STEPS.map((step, index) => (
              <li key={step.label} className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1">
                  <span aria-hidden className={cn("size-1.5 rounded-full", step.dot)} />
                  {step.label}
                </span>
                {index < STEPS.length - 1 ? (
                  <ArrowRight aria-hidden className="size-3 text-muted-foreground" />
                ) : null}
              </li>
            ))}
          </ol>

          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xs font-medium text-muted-foreground">最近画布</h3>
              <Button size="sm" asChild>
                <Link href="/canvas">
                  打开画布
                  <ArrowRight />
                </Link>
              </Button>
            </div>
            <RecentCanvases />
          </div>
        </div>

        <div className="hidden min-w-0 sm:block">
          <FlowIllustration />
        </div>
      </div>
    </section>
  );
}
