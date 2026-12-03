import type { ComponentType } from "react";
import {
  AudioLines,
  Clapperboard,
  FileVideo,
  ImageIcon,
  Images,
  Type,
} from "lucide-react";

import {
  AUDIO_RATE,
  AUDIO_VOICES,
  AUDIO_VOLUME,
  DEFAULT_TTS_PROVIDER,
  DOUBAO3_VOICES,
  DOUBAO_VOICES,
  IMAGE_LIMITS,
  VIDEO_LIMITS,
} from "@/lib/constants";
import type {
  CanvasNodeData,
  NodeKind,
  NodeParamsMap,
  PortType,
  TtsParams,
} from "./types";

export interface PortDef {
  type: PortType;
  label: string;
  max: number;
}

export type Accent = "neutral" | "image" | "video" | "audio";

export interface NodeDef<K extends NodeKind = NodeKind> {
  kind: K;
  label: string;
  hint: string;
  icon: ComponentType<{ className?: string }>;
  accent: Accent;
  inputs: PortDef[];
  /** 会调用计费接口的节点需要运行确认。 */
  paid: boolean;
  width: number;
  defaultParams: () => NodeParamsMap[K];
}

export const PORT_LABELS: Record<PortType, string> = {
  text: "文本",
  image: "图片",
  video: "视频",
  audio: "音频",
};

/** 连线与端口颜色（CSS 变量），与工作台品牌色一致。 */
export const PORT_COLORS: Record<PortType, string> = {
  text: "var(--muted-foreground)",
  image: "var(--brand-image)",
  video: "var(--brand-video)",
  audio: "var(--brand-audio)",
};

export const TTS_VOICE_OPTIONS: Record<TtsParams["provider"], readonly { value: string; label: string }[]> = {
  qwen: AUDIO_VOICES,
  doubao: DOUBAO_VOICES,
  doubao3: DOUBAO3_VOICES,
};

export const NODE_DEFS: { [K in NodeKind]: NodeDef<K> } = {
  text: {
    kind: "text",
    label: "文本",
    hint: "提示词或旁白文案",
    icon: Type,
    accent: "neutral",
    inputs: [],
    paid: false,
    width: 280,
    defaultParams: () => ({ text: "" }),
  },
  imageInput: {
    kind: "imageInput",
    label: "图片素材",
    hint: "上传、链接或从作品中选择",
    icon: ImageIcon,
    accent: "image",
    inputs: [],
    paid: false,
    width: 260,
    defaultParams: () => ({}) as Record<string, never>,
  },
  mediaInput: {
    kind: "mediaInput",
    label: "音视频素材",
    hint: "参考视频或音频",
    icon: FileVideo,
    accent: "video",
    inputs: [],
    paid: false,
    width: 280,
    defaultParams: () => ({ mediaKind: "video" }),
  },
  seedream: {
    kind: "seedream",
    label: "图片生成",
    hint: "Seedream 文生图 / 图生图",
    icon: Images,
    accent: "image",
    inputs: [
      { type: "text", label: "提示词", max: 10 },
      { type: "image", label: "参考图", max: IMAGE_LIMITS.references },
    ],
    paid: true,
    width: 320,
    defaultParams: () => ({
      prompt: "",
      ratio: "1:1",
      resolution: "2K",
      outputFormat: "png",
      background: "auto",
      watermark: false,
    }),
  },
  seedance: {
    kind: "seedance",
    label: "视频生成",
    hint: "Seedance 文生 / 参考生视频",
    icon: Clapperboard,
    accent: "video",
    inputs: [
      { type: "text", label: "提示词", max: 10 },
      { type: "image", label: "参考图", max: VIDEO_LIMITS.images },
      { type: "video", label: "参考视频", max: VIDEO_LIMITS.videos },
      { type: "audio", label: "参考音频", max: VIDEO_LIMITS.audios },
    ],
    paid: true,
    width: 340,
    defaultParams: () => ({
      prompt: "",
      ratio: "16:9",
      duration: 5,
      resolution: "720p",
      generateAudio: true,
    }),
  },
  tts: {
    kind: "tts",
    label: "语音合成",
    hint: "文本转语音",
    icon: AudioLines,
    accent: "audio",
    inputs: [{ type: "text", label: "文本", max: 5 }],
    paid: true,
    width: 300,
    defaultParams: () => ({
      text: "",
      provider: DEFAULT_TTS_PROVIDER,
      voice: AUDIO_VOICES[0].value,
      rate: AUDIO_RATE.default,
      volume: AUDIO_VOLUME.default,
    }),
  },
};

export const NODE_ORDER: NodeKind[] = [
  "text",
  "imageInput",
  "mediaInput",
  "seedream",
  "seedance",
  "tts",
];

/** 节点的输出类型；文本节点输出文本，素材节点取决于素材类型。 */
export function outputType(kind: NodeKind, data: CanvasNodeData): PortType {
  switch (kind) {
    case "text":
      return "text";
    case "imageInput":
    case "seedream":
      return "image";
    case "mediaInput":
      return (data.params as { mediaKind?: "video" | "audio" }).mediaKind === "audio"
        ? "audio"
        : "video";
    case "seedance":
      return "video";
    case "tts":
      return "audio";
  }
}

export function inputDef(kind: NodeKind, port: string | null | undefined): PortDef | undefined {
  return NODE_DEFS[kind].inputs.find((item) => item.type === port);
}

export function createNodeData(kind: NodeKind): CanvasNodeData {
  return {
    params: NODE_DEFS[kind].defaultParams() as Record<string, unknown>,
    status: "idle",
    outputs: [],
    selectedOutput: 0,
  };
}
