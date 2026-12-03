"use client";

import { UserRound, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_VIDEO_MODEL } from "@/lib/constants";
import type { PortraitEntry } from "./types";

interface PortraitAssetsProps {
  step: string;
  text: string;
  entries: PortraitEntry[];
  hint: string;
  error: string;
  disabled: boolean;
  onTextChange: (value: string) => void;
  onRemove: (assetId: string) => void;
}

export function PortraitAssets({
  step,
  text,
  entries,
  hint,
  error,
  disabled,
  onTextChange,
  onRemove,
}: PortraitAssetsProps) {
  return (
    <section className="grid gap-2">
      <div className="flex items-center gap-2">
        <span className="grid size-6 place-items-center rounded-full bg-brand-video-soft text-[11px] font-semibold text-brand-video">
          {step}
        </span>
        <h2 className="font-heading text-sm font-semibold">虚拟人像资产</h2>
        <span className="text-xs text-muted-foreground">可选</span>
        <a
          href={`https://ark.volcengine.com/region:cn-beijing/experience/gen_video?model=${DEFAULT_VIDEO_MODEL}`}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto text-[11px] text-brand-video hover:underline"
        >
          打开人像库 ↗
        </a>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="portrait-assets">人像素材 ID</Label>
        <Textarea
          id="portrait-assets"
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
          placeholder={"asset://asset-2026xxxx\nasset://asset-2026yyyy"}
          rows={3}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          className="min-h-20 resize-y bg-background font-mono text-xs"
        />
        <p className="text-[11px] text-muted-foreground">{hint}</p>
      </div>

      {entries.length ? (
        <ul className="grid gap-1.5">
          {entries.map((entry) => (
            <li
              key={entry.assetId}
              className="flex items-center gap-2 rounded-lg border bg-background px-2 py-1.5"
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-video-soft text-brand-video">
                <UserRound className="size-3.5" />
              </span>
              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                图片{entry.number || "-"}
              </span>
              <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-foreground">
                {entry.assetId}
              </code>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`移除资产 ${entry.assetId}`}
                disabled={disabled}
                onClick={() => onRemove(entry.assetId)}
                className="shrink-0 text-muted-foreground"
              >
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
