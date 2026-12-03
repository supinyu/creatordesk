"use client";

import Link from "next/link";
import { KeyRound, Library, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useStudioConfig } from "@/hooks/use-studio-config";
import { cn } from "@/lib/utils";

const STATUS_META = {
  loading: { label: "检测中", dot: "bg-muted-foreground animate-pulse" },
  online: { label: "在线", dot: "bg-success" },
  offline: { label: "离线", dot: "bg-destructive" },
} as const;

function ApiStatusBadge() {
  const { hasKey, status, openSettings } = useStudioConfig();
  const meta = STATUS_META[status];
  const keyLabel = hasKey ? "API 已配置" : "未配置 API Key";

  return (
    <Badge
      asChild
      variant="outline"
      className="h-7 cursor-pointer gap-1.5 rounded-full bg-card px-2.5 font-normal"
    >
      <button
        type="button"
        onClick={openSettings}
        title="打开 API 配置"
        aria-label={`${keyLabel}，服务${meta.label}，点击打开 API 配置`}
        className="transition-colors hover:bg-muted"
      >
        <KeyRound className="text-muted-foreground" />
        <span className="font-medium">
          <span className="sm:hidden">{hasKey ? "已配置" : "未配置"}</span>
          <span className="hidden sm:inline">{keyLabel}</span>
        </span>
        <span aria-hidden className="text-border">
          |
        </span>
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <span className={cn("size-1.5 rounded-full", meta.dot)} aria-hidden />
          {meta.label}
        </span>
      </button>
    </Badge>
  );
}

export function BrandHeader() {
  return (
    <header className="relative z-10">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Sparkles className="size-4" />
          </span>
          <span className="grid min-w-0 gap-0.5 leading-tight">
            <span className="truncate font-heading text-sm font-semibold">
              媒体创作工作台
            </span>
            <span className="hidden truncate text-[0.7rem] text-muted-foreground sm:block">
              视频与图片创作工作台
            </span>
          </span>
        </Link>

        <div className="ml-auto flex items-center gap-1.5">
          <ApiStatusBadge />
          <Button variant="ghost" size="sm" asChild>
            <Link href="/library">
              <Library />
              <span className="hidden sm:inline">我的作品</span>
              <span className="sr-only sm:hidden">我的作品</span>
            </Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
