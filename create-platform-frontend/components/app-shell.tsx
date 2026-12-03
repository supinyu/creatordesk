"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import {
  ArrowLeft,
  AudioLines,
  Captions,
  Clapperboard,
  Images,
  KeyRound,
  Library,
  Menu,
  Settings2,
  Sparkles,
  Workflow,
} from "lucide-react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NAV_ITEMS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useStudioConfig } from "@/hooks/use-studio-config";

const NAV_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  "/": Sparkles,
  "/video": Clapperboard,
  "/image": Images,
  "/audio": AudioLines,
  "/asr": Captions,
  "/canvas": Workflow,
  "/library": Library,
};

const NAV_ACCENTS: Record<string, string> = {
  "/": "text-foreground",
  "/video": "text-brand-video",
  "/image": "text-brand-image",
  "/audio": "text-brand-audio",
  "/asr": "text-brand-audio",
  "/canvas": "text-brand-video",
  "/library": "text-muted-foreground",
};

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function activeItem(pathname: string) {
  return (
    NAV_ITEMS.find((item) => isActive(pathname, item.href)) ?? NAV_ITEMS[0]
  );
}

function NavItems({
  pathname,
  onNavigate,
}: {
  pathname: string | null;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="创作导航" className="grid gap-1">
      {NAV_ITEMS.map((item) => {
        const active = pathname !== null && isActive(pathname, item.href);
        const Icon = NAV_ICONS[item.href] ?? Sparkles;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors",
              active
                ? "bg-secondary text-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon
              className={cn(
                "mt-0.5 size-4 shrink-0",
                active ? NAV_ACCENTS[item.href] : "text-muted-foreground",
              )}
            />
            <span className="grid gap-0.5">
              <span className="text-sm font-medium leading-none">{item.label}</span>
              <span className="text-xs text-muted-foreground">
                {item.description}
              </span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function PathAwareNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname() ?? "/";
  return <NavItems pathname={pathname} onNavigate={onNavigate} />;
}

/**
 * usePathname 是运行时数据：动态路由（如 /canvas/[id]）预渲染时必须在 Suspense 内读取，
 * 回退内容先渲染不带高亮的导航，水合后立即替换。
 */
function NavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Suspense fallback={<NavItems pathname={null} onNavigate={onNavigate} />}>
      <PathAwareNav onNavigate={onNavigate} />
    </Suspense>
  );
}

function CurrentPageTitle() {
  const pathname = usePathname() ?? "/";
  const current = activeItem(pathname);
  return (
    <>
      <nav aria-label="面包屑" className="truncate text-[0.7rem] text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          创作台
        </Link>
        <span className="mx-1.5">/</span>
        <span className="text-foreground">{current.label}</span>
      </nav>
      <p className="truncate text-sm font-medium">{current.description}</p>
    </>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-3">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Sparkles className="size-4" />
      </span>
      <span className="grid gap-0.5 leading-tight">
        <span className="font-heading text-sm font-semibold">媒体创作工作台</span>
        <span className="text-[0.7rem] text-muted-foreground">
          视频生成 · 图片生成 · 语音合成
        </span>
      </span>
    </Link>
  );
}

function KeyStatusCard({ onBeforeOpen }: { onBeforeOpen?: () => void }) {
  const { hasKey, openSettings } = useStudioConfig();
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-center gap-1.5 text-xs font-medium">
        <KeyRound className="size-3.5 text-muted-foreground" />
        API 状态
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {hasKey ? "已配置 API Key，可直接生成。" : "尚未配置 API Key。"}
      </p>
      <Button
        variant="outline"
        size="sm"
        className="mt-2.5 w-full"
        onClick={() => {
          onBeforeOpen?.();
          openSettings();
        }}
      >
        {hasKey ? "管理配置" : "配置 API Key"}
      </Button>
    </div>
  );
}

function ServiceStatusBadge() {
  const { status } = useStudioConfig();
  const config =
    status === "online"
      ? { label: "后端服务在线", dot: "bg-success" }
      : status === "offline"
        ? { label: "后端服务离线", dot: "bg-destructive" }
        : { label: "服务检测中", dot: "bg-muted-foreground animate-pulse" };
  return (
    <Badge
      variant="outline"
      title={config.label}
      className="h-6 gap-1.5 bg-card px-2 font-normal"
    >
      <span className={cn("size-1.5 rounded-full", config.dot)} aria-hidden />
      <span className="hidden sm:inline">{config.label}</span>
      <span className="sr-only sm:hidden">{config.label}</span>
    </Badge>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { openSettings } = useStudioConfig();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-svh bg-background">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-border/70 bg-sidebar lg:flex">
        <div className="flex h-14 items-center">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2">
          <NavList />
        </div>
        <div className="grid gap-2 p-3">
          <KeyStatusCard />
          <p className="px-1 text-[0.7rem] text-muted-foreground">
            配置仅保存在本地浏览器
          </p>
        </div>
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 max-w-[82vw] bg-sidebar p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>站点导航</SheetTitle>
            <SheetDescription>在视频、图片、语音与作品页面之间切换</SheetDescription>
          </SheetHeader>
          <div className="flex h-full flex-col">
            <div className="flex h-14 items-center">
              <Brand />
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-2">
              <NavList onNavigate={() => setMobileOpen(false)} />
            </div>
            <div className="p-3">
              <KeyStatusCard onBeforeOpen={() => setMobileOpen(false)} />
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <div className="flex min-h-svh flex-col lg:pl-60">
        <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
          <div className="flex h-14 items-center gap-2 px-4 lg:px-8">
            <Button
              variant="ghost"
              size="icon-sm"
              className="lg:hidden"
              aria-label="打开导航菜单"
              onClick={() => setMobileOpen(true)}
            >
              <Menu />
            </Button>

            <div className="min-w-0 flex-1">
              <Suspense fallback={<p className="h-8" aria-hidden />}>
                <CurrentPageTitle />
              </Suspense>
            </div>

            <ServiceStatusBadge />

            <Button
              variant="outline"
              size="sm"
              onClick={openSettings}
              aria-label="打开 API 配置"
            >
              <Settings2 />
              <span className="hidden sm:inline">API 配置</span>
            </Button>

            <Button variant="ghost" size="sm" asChild>
              <Link href="/" aria-label="返回选择页">
                <ArrowLeft />
                <span className="hidden sm:inline">返回选择页</span>
              </Link>
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
