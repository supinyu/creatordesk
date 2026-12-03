import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight } from "lucide-react";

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

export interface ModeCardProps {
  href: string;
  label: string;
  title: string;
  description: string;
  points: string[];
  accent: Accent;
  icon: LucideIcon;
}

export function ModeCard({
  href,
  label,
  title,
  description,
  points,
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

      <div className="relative flex items-start justify-between gap-4">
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
