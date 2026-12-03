import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, Play } from "lucide-react";

import { cn } from "@/lib/utils";

type Accent = "video" | "image" | "audio" | "asr";

const ACCENT: Record<
  Accent,
  {
    border: string;
    icon: string;
    label: string;
    dot: string;
    arrow: string;
    wash: string;
  }
> = {
  video: {
    border:
      "hover:border-brand-video/40 focus-visible:ring-brand-video/40",
    icon: "bg-brand-video-soft text-brand-video",
    label: "text-brand-video",
    dot: "bg-brand-video",
    arrow: "group-hover:bg-brand-video group-hover:border-brand-video",
    wash: "bg-brand-video-soft",
  },
  image: {
    border:
      "hover:border-brand-image/40 focus-visible:ring-brand-image/40",
    icon: "bg-brand-image-soft text-brand-image",
    label: "text-brand-image",
    dot: "bg-brand-image",
    arrow: "group-hover:bg-brand-image group-hover:border-brand-image",
    wash: "bg-brand-image-soft",
  },
  audio: {
    border:
      "hover:border-brand-audio/40 focus-visible:ring-brand-audio/40",
    icon: "bg-brand-audio-soft text-brand-audio",
    label: "text-brand-audio",
    dot: "bg-brand-audio",
    arrow: "group-hover:bg-brand-audio group-hover:border-brand-audio",
    wash: "bg-brand-audio-soft",
  },
  asr: {
    border:
      "hover:border-brand-audio/40 focus-visible:ring-brand-audio/40",
    icon: "bg-brand-audio-soft text-brand-audio",
    label: "text-brand-audio",
    dot: "bg-brand-audio",
    arrow: "group-hover:bg-brand-audio group-hover:border-brand-audio",
    wash: "bg-brand-audio-soft",
  },
};

/* 卡片顶部的示意图：纯装饰，不读取任何数据。 */

const WAVE = [30, 55, 40, 75, 95, 60, 45, 80, 65, 35, 50, 85, 70, 40, 60, 90, 55, 35, 65, 45, 75, 50, 30, 60, 80, 45, 35, 55];

function ModePreview({ accent }: { accent: Accent }) {
  const frame =
    "relative flex h-28 overflow-hidden rounded-xl border border-border/70 bg-muted/40";

  if (accent === "video") {
    return (
      <div aria-hidden className={cn(frame, "flex-col gap-2 p-3")}>
        <div className="relative flex flex-1 items-center justify-center rounded-lg bg-gradient-to-br from-brand-video/45 via-brand-video-soft to-brand-image/30">
          <span className="flex size-8 items-center justify-center rounded-full bg-card/90 shadow-sm">
            <Play className="ml-0.5 size-3.5 fill-current text-brand-video" />
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="h-1 flex-1 rounded-full bg-border">
            <span className="block h-full w-2/5 rounded-full bg-brand-video" />
          </span>
          <span className="text-[10px] tabular-nums text-muted-foreground">00:04 / 00:10</span>
        </div>
      </div>
    );
  }

  if (accent === "image") {
    return (
      <div aria-hidden className={cn(frame, "gap-2 p-3")}>
        <div className="flex-[1.4] rounded-lg bg-gradient-to-br from-brand-image/45 via-brand-image-soft to-brand-video/25" />
        <div className="grid flex-1 grid-rows-2 gap-2">
          <div className="rounded-lg bg-gradient-to-tr from-brand-image-soft to-brand-image/35" />
          <div className="relative rounded-lg border border-dashed border-brand-image/40 bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] [background-size:10px_10px]" />
        </div>
      </div>
    );
  }

  if (accent === "audio") {
    return (
      <div aria-hidden className={cn(frame, "flex-col justify-center gap-3 px-4")}>
        <div className="flex h-12 items-center justify-between">
          {WAVE.map((height, index) => (
            <span
              key={index}
              className={cn(
                "w-1 rounded-full",
                index < 11 ? "bg-brand-audio" : "bg-brand-audio/30",
              )}
              style={{ height: `${height}%` }}
            />
          ))}
        </div>
        <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
          <span className="flex size-5 items-center justify-center rounded-full bg-brand-audio text-card">
            <Play className="ml-px size-2.5 fill-current" />
          </span>
          <span className="tabular-nums">00:06 / 00:15</span>
          <span className="ml-auto rounded-full border bg-card px-1.5 py-px">语速 1.0x</span>
        </div>
      </div>
    );
  }

  return (
    <div aria-hidden className={cn(frame, "flex-col justify-center gap-1.5 px-4 font-mono text-[10px]")}>
      {[
        ["00:00:01,200", "大家好，欢迎来到今天的节目。", "w-4/5"],
        ["00:00:03,850", "接下来我们聊聊创作工作流。", "w-3/4"],
        ["00:00:06,400", "先从一句提示词开始。", "w-1/2"],
      ].map(([time, text, width], index) => (
        <div key={time} className="flex items-center gap-2">
          <span className="shrink-0 text-brand-audio">{time}</span>
          <span
            className={cn(
              "truncate rounded bg-card px-1.5 py-0.5 font-sans text-foreground/80 ring-1 ring-border",
              width,
              index === 2 && "opacity-60",
            )}
          >
            {text}
          </span>
        </div>
      ))}
    </div>
  );
}

export interface ModeCardProps {
  href: string;
  label: string;
  title: string;
  description: string;
  points?: string[];
  accent: Accent;
  icon: LucideIcon;
}

export function ModeCard({
  href,
  label,
  title,
  description,
  points = [],
  accent,
  icon: Icon,
}: ModeCardProps) {
  const styles = ACCENT[accent];


  return (
    <Link
      href={href}
      className={cn(
        "group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card p-6 ring-1 ring-foreground/5 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        styles.border,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute -top-16 -right-12 size-40 rounded-full opacity-40 blur-3xl transition-opacity duration-500 group-hover:opacity-70 motion-reduce:transition-none",
          styles.wash,
        )}
      />

      <ModePreview accent={accent} />

      <div className="relative mt-5 flex items-start justify-between gap-4">
        <span
          className={cn(
            "flex size-11 items-center justify-center rounded-xl",
            styles.icon,
          )}
        >
          <Icon className="size-5" />
        </span>
        <span className={cn("text-xs font-medium", styles.label)}>{label}</span>
      </div>

      <div className="relative mt-5">
        <h3 className="text-xl font-semibold leading-snug">{title}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>

      <ul className="relative mt-5 grid gap-2.5">
        {points.map((point) => (
          <li key={point} className="flex items-start gap-2.5 text-sm">
            <span
              aria-hidden
              className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", styles.dot)}
            />
            <span className="leading-relaxed text-foreground/85">{point}</span>
          </li>
        ))}
      </ul>

      <div className="relative mt-auto flex items-center justify-between pt-6">
        <span className="text-sm font-medium">进入创作</span>
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-full border border-border transition-all duration-300 group-hover:translate-x-0.5 group-hover:text-primary-foreground motion-reduce:transition-none",
            styles.arrow,
          )}
        >
          <ArrowRight className="size-4" />
        </span>
      </div>
    </Link>
  );
}
