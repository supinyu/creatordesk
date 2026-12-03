export type MediaType = "image" | "audio" | "video";

export type TtsProvider = "qwen" | "doubao" | "doubao3";

export type AsrProvider = "qwen" | "doubao";

export interface AsrSegment {
  index: number;
  startMs: number;
  endMs: number;
  text: string;
}

export interface AsrResult {
  provider: AsrProvider;
  model: string;
  text: string;
  segments: AsrSegment[];
  durationMs: number;
  srt: string;
  usage?: Record<string, unknown>;
}

export interface AsrConfig {
  provider: AsrProvider;
  providers: { id: AsrProvider; label: string; available: boolean }[];
  hasKey: boolean;
  model: string;
  models: { value: string; label: string }[];
  maxBytes: number;
  acceptedTypes: string[];
  timeout: number;
}

export type VideoStatus =
  | "submitting"
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "expired";

export interface Attachment {
  id: string;
  type: MediaType;
  name: string;
  mime: string;
  size: number;
  file?: File;
  url?: string;
  width?: number;
  height?: number;
  duration?: number;
  uploadedUrl?: string;
  uploadStatus?: "uploading" | "uploaded" | "error";
  uploadedAt?: number;
  expiresAt?: number;
  storageVersion?: number;
}

export interface StudioConfig {
  key?: string;
  model?: string;
  imageModel?: string;
  baseUrl?: string;
  remember?: boolean;
  serverKey?: boolean;
  ttsKey?: string;
  ttsModel?: string;
  ttsVoice?: string;
  ttsProvider?: TtsProvider;
  doubaoKey?: string;
  doubaoModel?: string;
  doubaoSpeaker?: string;
  doubao3Key?: string;
  doubao3Model?: string;
  doubao3Speaker?: string;
  asrProvider?: AsrProvider;
  asrKey?: string;
  asrModel?: string;
}

export interface TosConfig {
  bucket?: string;
  region?: string;
  accessKey?: string;
  secretKey?: string;
}

export interface ServerDefaults {
  hasKey?: boolean;
  baseUrl?: string;
  videoModel?: string;
  imageModel?: string;
  videoModelLabel?: string;
  imageModelLabel?: string;
  hasTtsKey?: boolean;
  ttsModel?: string;
  ttsVoice?: string;
  ttsProvider?: TtsProvider;
  hasDoubaoKey?: boolean;
  doubaoModel?: string;
  doubaoSpeaker?: string;
  hasDoubao3Key?: boolean;
  doubao3Model?: string;
  doubao3Speaker?: string;
  asrProvider?: AsrProvider;
  hasAsrKey?: boolean;
  asrModel?: string;
}

export interface VideoJob {
  id: string;
  type?: "video";
  prompt: string;
  created: number;
  status: VideoStatus;
  model: string;
  ratio: string;
  resolution: string;
  duration: number;
  generate_audio: boolean;
  url?: string;
  error?: string;
  /** 来源：画布生成的记录带 canvasId，作品页可回跳。 */
  source?: "canvas";
  canvasId?: string;
}

export interface ImageParams {
  ratio?: string;
  resolution?: string;
  size: string;
  output_format: string;
  background?: string;
  watermark?: boolean;
}

export interface ImageRecord {
  kind: "image";
  id: string;
  created: number;
  status: "succeeded";
  prompt: string;
  model: string;
  params: ImageParams;
  references?: Array<{ kind: string; name: string; url?: string }>;
  url: string;
  size?: string;
  output_format?: string;
  background?: string;
  source?: "canvas";
  canvasId?: string;
}

export interface AudioVoice {
  value: string;
  label: string;
}

export interface AudioConfig {
  provider: TtsProvider;
  providers: Array<{ id: TtsProvider; label: string }>;
  hasKey: boolean;
  model: string;
  voice: string;
  voices: AudioVoice[];
  textLimit: number;
  rate: { min: number; max: number; step: number; default: number };
  volume: { min: number; max: number; step: number; default: number };
  supportsTimeline?: boolean;
}

/** 字幕时间戳：一个字词及其在音频中的起止毫秒。 */
export interface SpeechWordTiming {
  text: string;
  startMs: number;
  endMs: number;
}

export interface SpeechRecord {
  id: string;
  text: string;
  voice: string;
  rate: number;
  volume: number;
  createdAt: number;
  url: string;
  bytes: number;
  provider?: TtsProvider;
  timeline?: SpeechWordTiming[];
}

export interface LayerBox {
  normalized?: number[];
  absolute?: number[];
}

export interface LayerTextStyle {
  foreground_color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  shadow?: boolean;
  translucent?: boolean;
  similar_font_family?: string;
}

export interface LayerTextRun {
  text?: string;
  style?: LayerTextStyle;
}

export interface LayerTextLine {
  text?: string;
  runs?: LayerTextRun[];
}

export interface LayerTextRecognition {
  text?: string;
  lines?: LayerTextLine[];
}

export interface LayerItem {
  id: string;
  isBase: boolean;
  z_index: number;
  name: string;
  description?: string;
  url: string;
  size?: string;
  bounding_box?: LayerBox;
  text_recognition?: LayerTextRecognition;
}

export interface LayersRecord {
  kind: "layers";
  id: string;
  created: number;
  status: "succeeded";
  prompt: string;
  model: string;
  params: {
    size: string;
    max_images: number;
    text_recognition: boolean;
  };
  source?: { name: string; url?: string };
  size?: string;
  items: LayerItem[];
}

export type LibraryRecord =
  | (VideoJob & { kind: "video" })
  | ImageRecord
  | LayersRecord;

export interface ImageGenerationParams {
  model: string;
  prompt: string;
  image?: string | string[];
  size: string;
  output_format: "png" | "jpeg";
  background: "auto" | "opaque" | "transparent";
  watermark: boolean;
  response_format: "url";
}

export interface ImageGenerationResult {
  data: Array<{
    url?: string;
    size?: string;
    output_format?: string;
    background?: string;
  }>;
}

export interface LayerGenerationResult {
  data?: Array<{
    url?: string;
    size?: string;
    name?: string;
    description?: string;
    z_index?: number;
    bounding_box?: LayerBox;
    text_recognition?: LayerTextRecognition;
  }>;
  layers?: LayerGenerationResult["data"];
}

export interface TaskResponse {
  id?: string;
  status?: VideoStatus;
  duration?: number;
  ratio?: string;
  resolution?: string;
  content?: { video_url?: string };
  error?: { message?: string; code?: string };
}
