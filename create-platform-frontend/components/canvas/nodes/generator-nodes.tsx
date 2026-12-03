"use client";

import type { NodeProps } from "@xyflow/react";

import {
  AUDIO_RATE,
  AUDIO_TEXT_LIMIT,
  AUDIO_VOLUME,
  IMAGE_RATIOS,
  IMAGE_RESOLUTIONS,
  TTS_PROVIDERS,
  VIDEO_DURATIONS,
  VIDEO_RATIOS,
  VIDEO_RESOLUTIONS,
} from "@/lib/constants";
import { useCanvas } from "../canvas-context";
import { TTS_VOICE_OPTIONS } from "../registry";
import type { CanvasNode, SeedanceParams, SeedreamParams, TtsParams } from "../types";
import { Field, NodeCheckbox, NodeRange, NodeSelect, NodeTextarea } from "./fields";
import { NodeShell } from "./node-shell";
import { OutputPreview } from "./output-preview";

type Props = NodeProps<CanvasNode>;

const label = <V extends string | number>(items: readonly { value: V; label: string }[]) =>
  items.map((item) => ({ value: item.value, label: item.label }));

const FORMAT_OPTIONS = [
  { value: "png", label: "PNG" },
  { value: "jpeg", label: "JPEG" },
] as const;

const BACKGROUND_OPTIONS = [
  { value: "auto", label: "自动" },
  { value: "opaque", label: "不透明" },
  { value: "transparent", label: "透明（PNG）" },
] as const;

export function SeedreamNode({ id, type, data, selected }: Props) {
  const { updateParams } = useCanvas();
  const p = data.params as unknown as SeedreamParams;
  const busy = data.status === "running" || data.status === "queued";
  return (
    <NodeShell node={{ id, type, data, selected }} output="image">
      <NodeTextarea
        value={p.prompt ?? ""}
        rows={3}
        maxLength={3000}
        placeholder="补充提示词（会接在上游文本之后），可用「图片1」引用参考图"
        onChange={(prompt) => updateParams(id, { prompt })}
      />
      <div className="grid grid-cols-2 gap-2">
        <Field label="画幅">
          <NodeSelect value={p.ratio} options={label(IMAGE_RATIOS)} disabled={busy} onChange={(ratio) => updateParams(id, { ratio })} />
        </Field>
        <Field label="分辨率">
          <NodeSelect
            value={p.resolution}
            options={IMAGE_RESOLUTIONS.map((value) => ({ value, label: value }))}
            disabled={busy}
            onChange={(resolution) => updateParams(id, { resolution })}
          />
        </Field>
        <Field label="背景">
          <NodeSelect
            value={p.background}
            options={BACKGROUND_OPTIONS}
            disabled={busy}
            onChange={(background) =>
              updateParams(id, background === "transparent" ? { background, outputFormat: "png" } : { background })
            }
          />
        </Field>
        <Field label="格式">
          <NodeSelect
            value={p.outputFormat}
            options={FORMAT_OPTIONS}
            disabled={busy || p.background === "transparent"}
            onChange={(outputFormat) => updateParams(id, { outputFormat })}
          />
        </Field>
      </div>
      <NodeCheckbox checked={p.watermark} label="添加水印" disabled={busy} onChange={(watermark) => updateParams(id, { watermark })} />
      <OutputPreview nodeId={id} data={data} empty="运行后在这里显示图片" />
    </NodeShell>
  );
}

export function SeedanceNode({ id, type, data, selected }: Props) {
  const { updateParams } = useCanvas();
  const p = data.params as unknown as SeedanceParams;
  const busy = data.status === "running" || data.status === "queued";
  return (
    <NodeShell node={{ id, type, data, selected }} output="video">
      <NodeTextarea
        value={p.prompt ?? ""}
        rows={3}
        maxLength={3000}
        placeholder="补充提示词，可用「图片1」「视频1」引用参考素材"
        onChange={(prompt) => updateParams(id, { prompt })}
      />
      <div className="grid grid-cols-3 gap-2">
        <Field label="画幅">
          <NodeSelect value={p.ratio} options={label(VIDEO_RATIOS)} disabled={busy} onChange={(ratio) => updateParams(id, { ratio })} />
        </Field>
        <Field label="时长">
          <NodeSelect
            value={p.duration}
            options={label(VIDEO_DURATIONS)}
            disabled={busy}
            onChange={(duration) => updateParams(id, { duration })}
          />
        </Field>
        <Field label="画质">
          <NodeSelect
            value={p.resolution}
            options={label(VIDEO_RESOLUTIONS)}
            disabled={busy}
            onChange={(resolution) => updateParams(id, { resolution })}
          />
        </Field>
      </div>
      <NodeCheckbox
        checked={p.generateAudio}
        label="生成音频"
        disabled={busy}
        onChange={(generateAudio) => updateParams(id, { generateAudio })}
      />
      {p.resolution === "4k" ? (
        <p className="text-[0.68rem] text-brand-image">4K 需开通 Seedance Premium 权限，费用更高，并发为 1。</p>
      ) : null}
      <OutputPreview nodeId={id} data={data} empty="运行后在这里显示视频" />
    </NodeShell>
  );
}

export function TtsNode({ id, type, data, selected }: Props) {
  const { updateParams } = useCanvas();
  const p = data.params as unknown as TtsParams;
  const busy = data.status === "running" || data.status === "queued";
  const voices = TTS_VOICE_OPTIONS[p.provider] ?? TTS_VOICE_OPTIONS.qwen;
  return (
    <NodeShell node={{ id, type, data, selected }} output="audio">
      <NodeTextarea
        value={p.text ?? ""}
        rows={3}
        maxLength={AUDIO_TEXT_LIMIT}
        placeholder="要合成的文本（会接在上游文本之后）"
        onChange={(text) => updateParams(id, { text })}
      />
      <div className="grid grid-cols-2 gap-2">
        <Field label="服务商">
          <NodeSelect
            value={p.provider}
            options={label(TTS_PROVIDERS)}
            disabled={busy}
            onChange={(provider) =>
              updateParams(id, { provider, voice: TTS_VOICE_OPTIONS[provider][0].value })
            }
          />
        </Field>
        <Field label="音色">
          <NodeSelect
            value={voices.some((voice) => voice.value === p.voice) ? p.voice : voices[0].value}
            options={voices}
            disabled={busy}
            onChange={(voice) => updateParams(id, { voice })}
          />
        </Field>
      </div>
      <Field label="语速">
        <NodeRange
          value={p.rate}
          min={AUDIO_RATE.min}
          max={AUDIO_RATE.max}
          step={AUDIO_RATE.step}
          format={(value) => `${value.toFixed(1)}x`}
          onChange={(rate) => updateParams(id, { rate })}
        />
      </Field>
      <Field label="音量">
        <NodeRange
          value={p.volume}
          min={AUDIO_VOLUME.min}
          max={AUDIO_VOLUME.max}
          step={AUDIO_VOLUME.step}
          onChange={(volume) => updateParams(id, { volume })}
        />
      </Field>
      <OutputPreview nodeId={id} data={data} empty="运行后在这里试听" />
    </NodeShell>
  );
}
