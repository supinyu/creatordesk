import type { AsrProvider } from "@/lib/types";

export const DEFAULT_BASE_URL = "https://ark.cn-beijing.volces.com/api/v3";
export const DEFAULT_VIDEO_MODEL = "doubao-seedance-2-5-260628";
export const DEFAULT_IMAGE_MODEL = "doubao-seedream-5-5-261028";
export const DEFAULT_VIDEO_MODEL_LABEL = "Seedance 2.5";
export const DEFAULT_IMAGE_MODEL_LABEL = "Seedream 5.5";
export const DEFAULT_TTS_MODEL = "qwen-audio-3.1-tts-plus";
export const DEFAULT_TTS_VOICE = "longanhuan_v3.1";
export const DEFAULT_ASR_MODEL = "qwen-audio-3.1-asr-flash";
export const DEFAULT_TOS_REGION = "cn-beijing";

export const STORAGE_KEYS = {
  config: "seedance.studio.config",
  storage: "seedance.studio.storage",
  configRemember: "seedance.studio.remember",
  jobs: "seedance.studio.jobs",
  imageRecords: "seedance.studio.imageRecords",
  draft: "seedance.studio.draft",
  audioDraft: "seedance.studio.audioDraft",
  canvasIndex: "seedance.studio.canvasIndex",
  updatedAt: "seedance.studio.updatedAt",
} as const;

export const VIDEO_RATIOS = [
  { value: "16:9", label: "16:9 横屏", hint: "默认比例" },
  { value: "9:16", label: "9:16 竖屏", hint: "短视频" },
  { value: "1:1", label: "1:1 方形", hint: "社交图片" },
  { value: "4:3", label: "4:3 经典", hint: "传统画幅" },
  { value: "adaptive", label: "自适应", hint: "跟随参考素材" },
] as const;

export const VIDEO_DURATIONS = [
  { value: 5, label: "5 秒" },
  { value: 10, label: "10 秒" },
  { value: 15, label: "15 秒" },
  { value: 20, label: "20 秒" },
  { value: 30, label: "30 秒" },
  { value: -1, label: "智能" },
] as const;

export const VIDEO_RESOLUTIONS = [
  { value: "480p", label: "480p", hint: "草稿" },
  { value: "720p", label: "720p", hint: "推荐" },
  { value: "1080p", label: "1080p", hint: "高清" },
  { value: "4k", label: "4K", hint: "需权限" },
] as const;

export const IMAGE_RATIOS = [
  { value: "1:1", label: "1:1", hint: "方形" },
  { value: "16:9", label: "16:9", hint: "横屏" },
  { value: "9:16", label: "9:16", hint: "竖屏" },
  { value: "4:3", label: "4:3", hint: "横版" },
  { value: "3:4", label: "3:4", hint: "竖版" },
  { value: "3:2", label: "3:2", hint: "摄影" },
  { value: "2:3", label: "2:3", hint: "人像" },
  { value: "21:9", label: "21:9", hint: "宽银幕" },
] as const;

export const IMAGE_RESOLUTIONS = ["1K", "1.5K", "2K"] as const;
export type ImageResolution = (typeof IMAGE_RESOLUTIONS)[number];

export const IMAGE_SIZES: Record<
  ImageResolution,
  Record<string, [number, number]>
> = {
  "1K": {
    "1:1": [1024, 1024],
    "16:9": [1424, 800],
    "9:16": [800, 1424],
    "4:3": [1152, 864],
    "3:4": [864, 1152],
    "3:2": [1248, 832],
    "2:3": [832, 1248],
    "21:9": [1568, 672],
  },
  "1.5K": {
    "1:1": [1536, 1536],
    "16:9": [2048, 1152],
    "9:16": [1152, 2048],
    "4:3": [1792, 1344],
    "3:4": [1344, 1792],
    "3:2": [1872, 1248],
    "2:3": [1248, 1872],
    "21:9": [2352, 1008],
  },
  "2K": {
    "1:1": [2048, 2048],
    "16:9": [2816, 1584],
    "9:16": [1584, 2816],
    "4:3": [2368, 1776],
    "3:4": [1776, 2368],
    "3:2": [2496, 1664],
    "2:3": [1664, 2496],
    "21:9": [3136, 1344],
  },
};

export const IMAGE_BACKGROUNDS = [
  { value: "auto", label: "自动", hint: "由模型判断" },
  { value: "opaque", label: "不透明", hint: "纯色背景" },
  { value: "transparent", label: "透明", hint: "仅 PNG" },
] as const;

export const LAYER_SIZE_OPTIONS = [
  { value: "auto", label: "自动", hint: "保持原图" },
  { value: "1K", label: "1K", hint: "约 1024" },
  { value: "1.5K", label: "1.5K", hint: "约 1536" },
  { value: "2K", label: "2K", hint: "约 2048" },
] as const;

export const IMAGE_ACCEPT =
  ".jpg,.jpeg,.png,.webp,.bmp,.tiff,.tif,.gif,.heic,.heif";
export const LAYER_ACCEPT = ".png,.jpg,.jpeg";
export const VIDEO_ACCEPT = ".png,.jpg,.jpeg,.webp,.gif,.bmp,.tiff,.tif,.mp3,.wav,.mp4,.mov";

export const VIDEO_LIMITS = {
  images: 30,
  audios: 10,
  videos: 10,
  imageBytes: 30 * 1024 * 1024,
  audioBytes: 15 * 1024 * 1024,
  videoBytes: 200 * 1024 * 1024,
  inlineBytes: 45 * 1024 * 1024,
  totalDuration: 30,
  minDuration: 2,
} as const;

export const IMAGE_LIMITS = {
  references: 10,
  maxBytes: 30 * 1024 * 1024,
  maxBodyBytes: 62 * 1024 * 1024,
  promptLength: 3000,
} as const;

export const LAYER_LIMITS = {
  minPixels: 262_144,
  maxPixels: 36_000_000,
  minRatio: 1 / 16,
  maxRatio: 16,
  maxImages: { min: 2, max: 100, default: 30 },
  promptLength: 3000,
} as const;

export const VIDEO_POLL_INTERVAL = 10_000;
export const VIDEO_POLL_MAX_MS = 30 * 60 * 1000;
export const TERMINAL_VIDEO_STATUSES = new Set([
  "succeeded",
  "failed",
  "cancelled",
  "expired",
]);

export const VIDEO_STATUS_LABELS: Record<string, string> = {
  submitting: "提交中",
  queued: "排队中",
  running: "生成中",
  succeeded: "已完成",
  failed: "生成失败",
  cancelled: "已取消",
  expired: "已过期",
};

export const IMAGE_EXAMPLE_PROMPTS = [
  "一张静物产品摄影：透明玻璃香水瓶置于湿润的石板上，晨光穿过瓶身形成柔和焦散，背景是雾灰色渐变，高级杂志质感",
  "极简品牌海报：米白色纸面中央是一枚金属质感几何标志，侧光投下长阴影，留白克制，瑞士平面设计风格",
  "中国风插画：雨后青绿山谷与薄雾，远处白墙黛瓦，前景一枝桃花，工笔与写意结合，淡彩纸本质感",
];

export const AUDIO_VOICES = [
  { value: "longanhuan_v3.1", label: "龙安欢 · 女声（默认）" },
  { value: "longxiaochun_v3.1", label: "龙小淳 · 女声" },
  { value: "longhua_v3.1", label: "龙华 · 男声" },
  { value: "longshu_v3.1", label: "龙书 · 男声" },
] as const;

export const TTS_PROVIDERS = [
  { value: "qwen", label: "Qwen TTS" },
  { value: "doubao", label: "豆包语音合成 2.0" },
  { value: "doubao3", label: "豆包语音合成 3.0" },
] as const;

export const DEFAULT_TTS_PROVIDER = "qwen";

export const ASR_PROVIDERS = [
  { value: "qwen", label: "Qwen ASR", available: true },
  { value: "doubao", label: "豆包语音识别", available: false },
] as const;

export const DEFAULT_ASR_PROVIDER: AsrProvider = "qwen";

export const ASR_MAX_BYTES = 20 * 1024 * 1024;

export const ASR_ACCEPT =
  "audio/wav,audio/x-wav,audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/flac,audio/webm,video/mp4";

export const DEFAULT_DOUBAO_TTS_MODEL = "seed-tts-2.0-standard";
export const DEFAULT_DOUBAO_SPEAKER = "zh_female_vv_uranus_bigtts";

export const DOUBAO_VOICES = [
  { value: "zh_female_vv_uranus_bigtts", label: "Vivi 2.0 · 女声（默认）" },
  { value: "zh_female_xiaohe_uranus_bigtts", label: "小何 2.0 · 女声" },
  { value: "zh_female_tuanzi_uranus_bigtts", label: "团子 2.0 · 女声" },
  { value: "zh_male_yunzhou_uranus_bigtts", label: "云舟 2.0 · 男声" },
  { value: "zh_male_xiaotian_uranus_bigtts", label: "小天 2.0 · 男声" },
] as const;

export const DEFAULT_DOUBAO3_TTS_MODEL = "doubao-seed-tts-3.0";
export const DEFAULT_DOUBAO3_SPEAKER = "multi_female_tuanzi_v3_uranus_bigtts";

export const DOUBAO3_VOICES = [
  { value: "multi_female_tuanzi_v3_uranus_bigtts", label: "团子 3.0 · 女声（默认）" },
  { value: "multi_male_taocheng_v3_uranus_bigtts", label: "小天 3.0 · 男声" },
  { value: "multi_male_m191_v3_uranus_bigtts", label: "云舟 3.0 · 男声" },
  { value: "multi_female_zhixingnv_v3_uranus_bigtts", label: "知性女声 3.0" },
  { value: "multi_female_wenrouxiaoya_v3_uranus_bigtts", label: "温柔小雅 3.0" },
  { value: "multi_female_vv_xi_v3_uranus_bigtts", label: "Vivi 3.0 · 女声" },
  { value: "multi_female_xiaohe_taiwan_v3_uranus_bigtts", label: "小何 3.0 · 女声" },
  { value: "multi_male_qingcang_v3_uranus_bigtts", label: "擎苍 3.0 · 男声" },
] as const;

export const AUDIO_TEXT_LIMIT = 2000;

export const AUDIO_RATE = { min: 0.5, max: 2, step: 0.1, default: 1 } as const;

export const AUDIO_VOLUME = { min: 0, max: 100, step: 1, default: 50 } as const;

export const AUDIO_SAMPLE_TEXTS = [
  "大家好，欢迎来到本期内容。今天我们聊聊，怎样用更少的时间，做出更有质感的短视频。",
  "清晨的第一缕阳光落在窗台上，城市慢慢苏醒。愿你今天，也有从容出发的心情。",
  "这款新品采用轻量化设计，握在手里几乎没有负担，续航最长可达十二小时，陪你从早到晚。",
];

export const VIDEO_EXAMPLE_PROMPTS = [
  "电影感镜头：清晨薄雾中的湖畔木屋，镜头缓慢向前推进，水面泛起细小波纹，暖色晨光穿过树林，画面安静克制",
  "产品广告：黑色哑光耳机悬浮在深灰背景中缓慢旋转，边缘被一束冷白光勾勒，细微尘埃在空气中漂浮，质感高级",
  "人物特写：年轻人在雨夜街头等待，霓虹灯映在湿润的路面上，镜头轻微手持晃动，浅景深，胶片颗粒",
];

export const NAV_ITEMS = [
  { href: "/", label: "创作入口", description: "选择创作模式" },
  { href: "/video", label: "视频创作", description: "视频生成" },
  { href: "/image", label: "图片创作", description: "图片生成" },
  { href: "/audio", label: "语音合成", description: "语音合成" },
  {
    href: "/asr",
    label: "语音识别",
    description: "上传音频，生成带时间戳的 SRT 字幕",
  },
  { href: "/canvas", label: "创作画布", description: "节点工作流，串联多种生成能力" },
  { href: "/library", label: "我的作品", description: "历史记录" },
] as const;
