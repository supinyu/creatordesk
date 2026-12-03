"use client";

import { Info } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  VIDEO_DURATIONS,
  VIDEO_RATIOS,
  VIDEO_RESOLUTIONS,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

const SHAPES: Record<string, { width: number; height: number }> = {
  "16:9": { width: 22, height: 12 },
  "9:16": { width: 12, height: 20 },
  "1:1": { width: 16, height: 16 },
  "4:3": { width: 20, height: 15 },
};

interface GenerationSettingsProps {
  step: string;
  disabled: boolean;
  ratio: string;
  duration: number;
  resolution: string;
  generateAudio: boolean;
  onRatioChange: (value: string) => void;
  onDurationChange: (value: number) => void;
  onResolutionChange: (value: string) => void;
  onGenerateAudioChange: (value: boolean) => void;
}

export function GenerationSettings({
  step,
  disabled,
  ratio,
  duration,
  resolution,
  generateAudio,
  onRatioChange,
  onDurationChange,
  onResolutionChange,
  onGenerateAudioChange,
}: GenerationSettingsProps) {
  return (
    <section className="grid gap-4">
      <div className="flex items-center gap-2">
        <span className="grid size-6 place-items-center rounded-full bg-brand-video-soft text-[11px] font-semibold text-brand-video">
          {step}
        </span>
        <h2 className="font-heading text-sm font-semibold">生成设置</h2>
        <span className="text-xs text-muted-foreground">画幅、时长与画质</span>
      </div>

      <div className="grid gap-2">
        <Label>画面比例</Label>
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
          {VIDEO_RATIOS.map((option) => {
            const selected = ratio === option.value;
            const shape = SHAPES[option.value];
            return (
              <button
                key={option.value}
                type="button"
                disabled={disabled}
                aria-pressed={selected}
                onClick={() => onRatioChange(option.value)}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1.5 rounded-lg border bg-background text-[11px] transition-colors",
                  "hover:border-brand-video/40 hover:bg-brand-video-soft/50",
                  selected
                    ? "border-brand-video bg-brand-video-soft text-brand-video"
                    : "border-border text-muted-foreground",
                  disabled && "cursor-not-allowed opacity-60",
                )}
              >
                {shape ? (
                  <span
                    aria-hidden
                    className="block rounded-[2px] border border-current/70"
                    style={{ width: shape.width, height: shape.height }}
                  />
                ) : (
                  <span className="grid size-5 place-items-center rounded-[3px] border border-dashed border-current/70 text-[9px]">
                    AI
                  </span>
                )}
                <span className="font-medium">{option.label.split(" ")[0]}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          自适应会跟随参考素材比例；没有参考视频时按提示词推断。
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="video-duration">视频时长</Label>
          <Select
            value={String(duration)}
            onValueChange={(value) => onDurationChange(Number(value))}
            disabled={disabled}
          >
            <SelectTrigger id="video-duration" className="w-full bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VIDEO_DURATIONS.map((option) => (
                <SelectItem key={option.value} value={String(option.value)}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="video-resolution">画质</Label>
          <Select
            value={resolution}
            onValueChange={onResolutionChange}
            disabled={disabled}
          >
            <SelectTrigger id="video-resolution" className="w-full bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VIDEO_RESOLUTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                  <span className="text-xs text-muted-foreground">
                    {option.hint}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/30 px-3 py-2.5">
        <div className="grid gap-0.5">
          <Label htmlFor="video-audio" className="cursor-pointer">
            生成同步音频
          </Label>
          <p className="text-xs text-muted-foreground">
            根据画面与环境自动生成对白、音效或氛围声。
          </p>
        </div>
        <Switch
          id="video-audio"
          checked={generateAudio}
          onCheckedChange={onGenerateAudioChange}
          disabled={disabled}
        />
      </div>

      {resolution === "4k" ? (
        <Alert className="border-amber-300/70 bg-amber-50 text-amber-900">
          <Info className="size-4" />
          <AlertTitle className="text-xs font-semibold">4K 输出提示</AlertTitle>
          <AlertDescription className="text-xs text-amber-900/80">
            4K 需要账号已开通 4K 权限，费用高于其他画质；输出为 10bit HEVC
            编码，部分浏览器可能无法直接播放，可下载后使用支持 HEVC
            的播放器查看。
          </AlertDescription>
        </Alert>
      ) : null}
    </section>
  );
}
