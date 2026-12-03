"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  Clapperboard,
  Film,
  Images,
  Info,
  Layers,
  Loader2,
  Sparkles,
  Unlink,
} from "lucide-react";
import type { ComponentType } from "react";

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
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ImageCard,
  LayersCard,
  VideoCard,
} from "@/components/library/library-card";
import {
  isLibraryFilter,
  LIBRARY_FILTERS,
  recordKind,
  useLibraryData,
  type LibraryFilter,
} from "@/components/library/use-library-data";
import { cn } from "@/lib/utils";

const EMPTY_ICONS: Record<LibraryFilter, ComponentType<{ className?: string }>> = {
  all: Sparkles,
  video: Film,
  image: Images,
  layers: Layers,
};

function LibraryEmpty({
  filter,
  hasAny,
}: {
  filter: LibraryFilter;
  hasAny: boolean;
}) {
  const label =
    LIBRARY_FILTERS.find((item) => item.value === filter)?.label ?? "作品";
  const Icon = EMPTY_ICONS[filter];

  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card/60 px-6 py-20 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </span>
      <h2 className="text-base font-medium">
        {hasAny ? `还没有${label}记录` : "还没有生成作品"}
      </h2>
      <p className="max-w-md text-sm leading-6 text-muted-foreground">
        {hasAny
          ? "切换到其他分类，或开始一次新的创作。"
          : "作品与任务记录保存在本机后端（create-platform-backend/data），清除该目录后将无法找回。现在开始第一个创作，完成的作品会出现在这里。"}
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <Button size="sm" asChild>
          <Link href="/video">
            <Clapperboard />
            去视频创作
          </Link>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href="/image">
            <Images />
            去图片创作
          </Link>
        </Button>
      </div>
    </div>
  );
}

function LibrarySkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className="overflow-hidden rounded-xl border border-border/80 bg-card"
        >
          <Skeleton className="aspect-video w-full rounded-none" />
          <div className="grid gap-2.5 p-4">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-3/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function LibraryPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const rawFilter = searchParams.get("filter");
  const filter: LibraryFilter = isLibraryFilter(rawFilter) ? rawFilter : "all";
  const [cleanupOpen, setCleanupOpen] = useState(false);

  const {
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
  } = useLibraryData();

  const visible =
    filter === "all"
      ? items
      : items.filter((item) => recordKind(item) === filter);

  function handleFilterChange(value: string) {
    const next: LibraryFilter = isLibraryFilter(value) ? value : "all";
    const params = new URLSearchParams(searchParams.toString());
    if (next === "all") {
      params.delete("filter");
    } else {
      params.set("filter", next);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[0.7rem] font-medium tracking-[0.18em] text-muted-foreground uppercase">
              Creative Archive
            </span>
            <h1 className="text-2xl font-semibold sm:text-[1.75rem]">
              我的作品
            </h1>
            <p className="text-sm text-muted-foreground">
              每一次创作，都是想象留下的足迹。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {expiredCount > 0 ? (
              <Button
                variant="outline"
                size="sm"
                disabled={cleaning}
                onClick={() => setCleanupOpen(true)}
              >
                {cleaning ? <Loader2 className="animate-spin" /> : <Unlink />}
                {cleaning ? "清理中…" : `清理失效链接（${expiredCount}）`}
              </Button>
            ) : null}
            <Badge
              variant="outline"
              className="h-6 bg-card px-2.5 font-normal text-muted-foreground"
            >
              记录保存在本机
            </Badge>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-border/70 bg-card px-3.5 py-3 text-xs leading-5 text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-brand-video" />
          <p>
            作品与任务记录保存在本机后端。图片 / 视频链接由服务商临时提供，超过 24
            小时可能失效。点「清理失效链接」会把已下载到 outputs
            的记录直接改为本地链接；未下载的会先尝试保存到项目 outputs
            再改为本地链接；都无法恢复的记录才会被删除。图层记录不参与。
          </p>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={filter} onValueChange={handleFilterChange}>
          <TabsList>
            {LIBRARY_FILTERS.map((item) => (
              <TabsTrigger
                key={item.value}
                value={item.value}
                className="px-3 text-[0.8rem]"
              >
                {item.label}
                <Badge
                  variant="outline"
                  className={cn(
                    "h-4 min-w-4 rounded-full border-transparent bg-background px-1 text-[0.65rem] font-medium text-muted-foreground transition-colors numeric",
                    filter === item.value && "bg-foreground/10 text-foreground",
                  )}
                >
                  {counts[item.value]}
                </Badge>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <p className="numeric text-xs text-muted-foreground">
          共 {counts.all} 件作品 · 当前筛选 {visible.length} 件
        </p>
      </div>

      {!mounted ? (
        <LibrarySkeleton />
      ) : visible.length ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((item) => {
            const key = `${item.kind}-${item.id}`;
            if (item.kind === "video") {
              return (
                <VideoCard
                  key={key}
                  job={item}
                  querying={queryingId === item.id}
                  onQuery={() => void queryJob(item)}
                  onDelete={() => removeItem(item)}
                  onSaved={(path) => void linkLocal("video", item.id, path)}
                />
              );
            }
            if (item.kind === "image") {
              return (
                <ImageCard
                  key={key}
                  record={item}
                  onDelete={() => removeItem(item)}
                  onSaved={(path) => void linkLocal("image", item.id, path)}
                />
              );
            }
            return (
              <LayersCard
                key={key}
                record={item}
                onDelete={() => removeItem(item)}
              />
            );
          })}
        </div>
      ) : (
        <LibraryEmpty filter={filter} hasAny={counts.all > 0} />
      )}

      <Dialog open={cleanupOpen} onOpenChange={setCleanupOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>修复并清理失效链接？</DialogTitle>
            <DialogDescription>
              共 {expiredCount} 条记录的链接可能已失效。已下载到 outputs
              的记录会直接改为本地链接；未下载的会先尝试保存到项目 outputs
              再改为本地链接；两种方式都无法恢复的记录才会被删除。图层记录不参与。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCleanupOpen(false)}>
              取消
            </Button>
            <Button
              onClick={() => {
                setCleanupOpen(false);
                void repairBrokenLinks();
              }}
            >
              开始处理
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
