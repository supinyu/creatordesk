"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { apiRequest, errorMessage } from "@/lib/api-client";
import {
  ASR_PROVIDERS,
  AUDIO_VOICES,
  DEFAULT_ASR_MODEL,
  DEFAULT_ASR_PROVIDER,
  DEFAULT_BASE_URL,
  DEFAULT_DOUBAO3_SPEAKER,
  DEFAULT_DOUBAO3_TTS_MODEL,
  DEFAULT_DOUBAO_SPEAKER,
  DEFAULT_DOUBAO_TTS_MODEL,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_TOS_REGION,
  DEFAULT_TTS_MODEL,
  DEFAULT_TTS_PROVIDER,
  DEFAULT_TTS_VOICE,
  DEFAULT_VIDEO_MODEL,
  DOUBAO3_VOICES,
  DOUBAO_VOICES,
  TTS_PROVIDERS,
} from "@/lib/constants";
import type {
  AsrProvider,
  ServerDefaults,
  StudioConfig,
  TosConfig,
  TtsProvider,
} from "@/lib/types";
import { normalizeBaseUrl } from "@/lib/validate";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: StudioConfig;
  tos: TosConfig;
  hasKey: boolean;
  serverDefaults: ServerDefaults;
  onSave: (config: StudioConfig, tos: TosConfig) => void;
  onClear: () => void;
}

interface SettingsFormProps {
  config: StudioConfig;
  tos: TosConfig;
  hasKey: boolean;
  serverDefaults: ServerDefaults;
  onSave: (config: StudioConfig, tos: TosConfig) => void;
  onClear: () => void;
  onClose: () => void;
}

interface FormState {
  key: string;
  model: string;
  imageModel: string;
  baseUrl: string;
  remember: boolean;
  ttsProvider: TtsProvider;
  ttsKey: string;
  ttsModel: string;
  ttsVoice: string;
  doubaoKey: string;
  doubaoModel: string;
  doubaoSpeaker: string;
  doubao3Key: string;
  doubao3Model: string;
  doubao3Speaker: string;
  asrProvider: AsrProvider;
  asrKey: string;
  asrModel: string;
  bucket: string;
  region: string;
  accessKey: string;
  secretKey: string;
}

type FormErrors = Partial<
  Record<
    | "key"
    | "model"
    | "imageModel"
    | "baseUrl"
    | "tts"
    | "asr"
    | "tos"
    | "form",
    string
  >
>;

type CategoryId = "general" | "video" | "image" | "tts" | "asr" | "tos";

type CategoryStatus = "configured" | "server" | "empty";

interface CategoryMeta {
  id: CategoryId;
  label: string;
  hint: string;
}

const CATEGORIES: CategoryMeta[] = [
  { id: "general", label: "通用", hint: "API Key、记住 Key 与 API 地址" },
  { id: "video", label: "视频模型", hint: "视频生成模型" },
  { id: "image", label: "图像模型", hint: "图像生成模型" },
  { id: "tts", label: "语音合成", hint: "Qwen / 豆包 TTS 的 Key、模型与音色" },
  { id: "asr", label: "语音识别", hint: "Qwen ASR 语音转字幕" },
  { id: "tos", label: "TOS 存储", hint: "本地视频上传使用的对象存储" },
];

const CATEGORY_ERRORS: Record<CategoryId, Array<keyof FormErrors>> = {
  general: ["key", "baseUrl"],
  video: ["model"],
  image: ["imageModel"],
  tts: ["tts"],
  asr: ["asr"],
  tos: ["tos"],
};

const STATUS_DOT: Record<CategoryStatus, string> = {
  configured: "bg-emerald-500",
  server: "bg-amber-500",
  empty: "bg-muted-foreground/40",
};

const STATUS_LABEL: Record<CategoryStatus, string> = {
  configured: "已配置",
  server: "服务端默认",
  empty: "未配置",
};

const ERROR_FOR_FIELD: Partial<Record<keyof FormState, keyof FormErrors>> = {
  key: "key",
  model: "model",
  imageModel: "imageModel",
  baseUrl: "baseUrl",
  ttsProvider: "tts",
  ttsKey: "tts",
  ttsModel: "tts",
  ttsVoice: "tts",
  doubaoKey: "tts",
  doubaoModel: "tts",
  doubaoSpeaker: "tts",
  doubao3Key: "tts",
  doubao3Model: "tts",
  doubao3Speaker: "tts",
  asrProvider: "asr",
  asrKey: "asr",
  asrModel: "asr",
  bucket: "tos",
  region: "tos",
  accessKey: "tos",
  secretKey: "tos",
};

function initialForm(config: StudioConfig, tos: TosConfig): FormState {
  return {
    key: config.key ?? "",
    model: config.model ?? DEFAULT_VIDEO_MODEL,
    imageModel: config.imageModel ?? DEFAULT_IMAGE_MODEL,
    baseUrl: config.baseUrl ?? DEFAULT_BASE_URL,
    remember: Boolean(config.remember),
    ttsProvider: config.ttsProvider ?? DEFAULT_TTS_PROVIDER,
    ttsKey: config.ttsKey ?? "",
    ttsModel: config.ttsModel ?? "",
    ttsVoice: config.ttsVoice ?? "",
    doubaoKey: config.doubaoKey ?? "",
    doubaoModel: config.doubaoModel ?? "",
    doubaoSpeaker: config.doubaoSpeaker ?? "",
    doubao3Key: config.doubao3Key ?? "",
    doubao3Model: config.doubao3Model ?? "",
    doubao3Speaker: config.doubao3Speaker ?? "",
    asrProvider: config.asrProvider ?? DEFAULT_ASR_PROVIDER,
    asrKey: config.asrKey ?? "",
    asrModel: config.asrModel ?? DEFAULT_ASR_MODEL,
    bucket: tos.bucket ?? "",
    region: tos.region ?? DEFAULT_TOS_REGION,
    accessKey: tos.accessKey ?? "",
    secretKey: tos.secretKey ?? "",
  };
}

function categoryStatus(
  category: CategoryId,
  form: FormState,
  hasKey: boolean,
  hasTtsKey: boolean,
  hasDoubaoKey: boolean,
  hasDoubao3Key: boolean,
  hasAsrKey: boolean,
): CategoryStatus {
  switch (category) {
    case "general":
      return form.key.trim() || hasKey ? "configured" : "empty";
    case "video":
      return form.model.trim() ? "configured" : "empty";
    case "image":
      return form.imageModel.trim() ? "configured" : "empty";
    case "tts":
      if (form.ttsProvider === "doubao") {
        if (form.doubaoKey.trim() || form.doubaoModel.trim()) return "configured";
        return hasDoubaoKey ? "server" : "empty";
      }
      if (form.ttsProvider === "doubao3") {
        if (form.doubao3Key.trim() || form.doubao3Model.trim()) return "configured";
        return hasDoubao3Key ? "server" : "empty";
      }
      if (form.ttsKey.trim() || form.ttsModel.trim()) return "configured";
      return hasTtsKey ? "server" : "empty";
    case "asr": {
      const modelReady = Boolean(form.asrModel.trim());
      if (form.asrKey.trim()) return modelReady ? "configured" : "empty";
      if (hasAsrKey) return modelReady ? "server" : "empty";
      return "empty";
    }
    case "tos":
      return form.bucket.trim() ? "configured" : "empty";
  }
}

function validateApiBase(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("请填写 API 地址，例如 https://ark.cn-beijing.volces.com/api/v3。");
  }
  const normalized = normalizeBaseUrl(trimmed);
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error("API 地址需为完整的 http(s) 地址。");
  }
  if (parsed.username || parsed.password) {
    throw new Error("API 地址不能包含账号或密码。");
  }
  if (parsed.search) {
    throw new Error("API 地址不能包含查询参数。");
  }
  if (parsed.hash) {
    throw new Error("API 地址不能包含锚点（#）。");
  }
  return normalized;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs text-destructive">
      {message}
    </p>
  );
}

function CategoryButton({
  meta,
  status,
  active,
  compact,
  onClick,
}: {
  meta: CategoryMeta;
  status: CategoryStatus;
  active: boolean;
  compact?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      title={STATUS_LABEL[status]}
      className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg text-left transition-colors ${
        compact ? "px-2.5 py-1.5 text-xs" : "w-full justify-between px-2.5 py-2 text-sm"
      } ${
        active
          ? "bg-muted font-medium text-foreground"
          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
      }`}
    >
      <span>{meta.label}</span>
      {compact ? (
        <span
          className={`size-1.5 shrink-0 rounded-full ${STATUS_DOT[status]}`}
          aria-hidden
        />
      ) : (
        <span className="shrink-0 text-[10px] font-normal text-muted-foreground">
          {STATUS_LABEL[status]}
        </span>
      )}
      <span className="sr-only">{STATUS_LABEL[status]}</span>
    </button>
  );
}

function SettingsForm({
  config,
  tos,
  hasKey,
  serverDefaults,
  onSave,
  onClear,
  onClose,
}: SettingsFormProps) {
  const [form, setForm] = useState<FormState>(() =>
    initialForm(config, tos),
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [activeCategory, setActiveCategory] = useState<CategoryId>("general");
  const [showKey, setShowKey] = useState(false);
  const [showTtsKey, setShowTtsKey] = useState(false);
  const [showAsrKey, setShowAsrKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const activeMeta = CATEGORIES.find((item) => item.id === activeCategory)!;
  const activeStatus = categoryStatus(
    activeCategory,
    form,
    hasKey,
    Boolean(serverDefaults.hasTtsKey),
    Boolean(serverDefaults.hasDoubaoKey),
    Boolean(serverDefaults.hasDoubao3Key),
    Boolean(serverDefaults.hasAsrKey),
  );
  const defaultTtsModel = serverDefaults.ttsModel || DEFAULT_TTS_MODEL;
  const defaultTtsVoice = serverDefaults.ttsVoice || DEFAULT_TTS_VOICE;
  const defaultDoubaoModel = serverDefaults.doubaoModel || DEFAULT_DOUBAO_TTS_MODEL;
  const defaultDoubaoSpeaker = serverDefaults.doubaoSpeaker || DEFAULT_DOUBAO_SPEAKER;
  const defaultDoubao3Model =
    serverDefaults.doubao3Model || DEFAULT_DOUBAO3_TTS_MODEL;
  const defaultDoubao3Speaker =
    serverDefaults.doubao3Speaker || DEFAULT_DOUBAO3_SPEAKER;
  const defaultAsrModel = serverDefaults.asrModel || DEFAULT_ASR_MODEL;

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    const errorKey = ERROR_FOR_FIELD[key];
    setErrors((prev) => {
      const next: FormErrors = { ...prev };
      if (errorKey) delete next[errorKey];
      delete next.form;
      return next;
    });
  }

  function buildTos(): TosConfig {
    return {
      bucket: form.bucket.trim(),
      region: form.region.trim() || DEFAULT_TOS_REGION,
      accessKey: form.accessKey.trim(),
      secretKey: form.secretKey.trim(),
    };
  }

  function validateTos(nextErrors: FormErrors) {
    const anyFilled = Boolean(
      form.bucket.trim() || form.accessKey.trim() || form.secretKey.trim(),
    );
    if (!anyFilled) return;
    if (!form.bucket.trim() || !form.accessKey.trim() || !form.secretKey.trim()) {
      nextErrors.tos = "Bucket、AccessKeyId 与 SecretAccessKey 需同时填写，或全部留空。";
    }
  }

  function validateTts(nextErrors: FormErrors) {
    if (form.ttsProvider === "doubao") {
      const key = form.doubaoKey.trim();
      const model = form.doubaoModel.trim();
      const speaker = form.doubaoSpeaker.trim();
      if (key.length > 200) {
        nextErrors.tts = "豆包语音合成 API Key 不能超过 200 个字符。";
      } else if (/[\r\n]/.test(key)) {
        nextErrors.tts = "豆包语音合成 API Key 不能包含换行。";
      } else if (model.length > 100 || /[\r\n]/.test(model)) {
        nextErrors.tts = "豆包语音合成模型名不能超过 100 个字符且不能包含换行。";
      } else if (speaker.length > 100 || /[\r\n]/.test(speaker)) {
        nextErrors.tts = "豆包默认音色不能超过 100 个字符且不能包含换行。";
      }
      return;
    }
    if (form.ttsProvider === "doubao3") {
      const key = form.doubao3Key.trim();
      if (key.length > 200) {
        nextErrors.tts = "豆包语音合成 3.0 API Key 不能超过 200 个字符。";
      } else if (/[\r\n]/.test(key)) {
        nextErrors.tts = "豆包语音合成 3.0 API Key 不能包含换行。";
      }
      return;
    }
    const ttsKey = form.ttsKey.trim();
    if (ttsKey.length > 200) {
      nextErrors.tts = "DashScope API Key 不能超过 200 个字符。";
    } else if (/[\r\n]/.test(ttsKey)) {
      nextErrors.tts = "DashScope API Key 不能包含换行。";
    }
  }

  function validateAsr(nextErrors: FormErrors) {
    const key = form.asrKey.trim();
    const model = form.asrModel.trim();
    if (key.length > 200) {
      nextErrors.asr = "Qwen ASR API Key 不能超过 200 个字符。";
    } else if (/[\r\n]/.test(key)) {
      nextErrors.asr = "Qwen ASR API Key 不能包含换行。";
    } else if (model && !/^[A-Za-z0-9_.-]{1,100}$/.test(model)) {
      nextErrors.asr =
        "ASR 模型名只能包含字母、数字、下划线、点和短横线，且不超过 100 个字符。";
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: FormErrors = {};
    let baseUrl = form.baseUrl;
    try {
      baseUrl = validateApiBase(form.baseUrl);
    } catch (error) {
      nextErrors.baseUrl = errorMessage(error);
    }
    if (!form.model.trim()) nextErrors.model = "请填写视频模型名称。";
    if (!form.imageModel.trim()) nextErrors.imageModel = "请填写图片模型名称。";
    validateTts(nextErrors);
    validateAsr(nextErrors);
    validateTos(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      const failed = CATEGORIES.filter((item) =>
        CATEGORY_ERRORS[item.id].some((field) => nextErrors[field]),
      );
      if (failed.length > 0 && !failed.some((item) => item.id === activeCategory)) {
        setActiveCategory(failed[0].id);
      }
      return;
    }

    const nextTos = buildTos();
    const tosChanged =
      nextTos.bucket !== (tos.bucket ?? "") ||
      nextTos.region !== (tos.region ?? "") ||
      nextTos.accessKey !== (tos.accessKey ?? "") ||
      nextTos.secretKey !== (tos.secretKey ?? "");

    onSave(
      {
        key: form.key.trim() || undefined,
        model: form.model.trim(),
        imageModel: form.imageModel.trim(),
        baseUrl,
        remember: form.remember,
        serverKey: config.serverKey,
        ttsKey: form.ttsKey.trim() || undefined,
        ttsModel: form.ttsModel.trim() || defaultTtsModel,
        ttsVoice: form.ttsVoice.trim() || defaultTtsVoice,
        ttsProvider: form.ttsProvider,
        doubaoKey: form.doubaoKey.trim() || undefined,
        doubaoModel: form.doubaoModel.trim() || defaultDoubaoModel,
        doubaoSpeaker: form.doubaoSpeaker.trim() || defaultDoubaoSpeaker,
        doubao3Key: form.doubao3Key.trim() || undefined,
        doubao3Model: form.doubao3Model.trim() || defaultDoubao3Model,
        doubao3Speaker: form.doubao3Speaker.trim() || defaultDoubao3Speaker,
        asrProvider: form.asrProvider,
        asrKey: form.asrKey.trim() || undefined,
        asrModel: form.asrModel.trim() || defaultAsrModel,
      },
      nextTos,
    );
    onClose();
    toast.success(
      tosChanged
        ? "配置已保存，已上传的本地视频链接需重新上传"
        : "配置已保存",
    );
  }

  async function handleTest() {
    let baseUrl: string;
    try {
      baseUrl = validateApiBase(form.baseUrl);
    } catch (error) {
      setErrors({ baseUrl: errorMessage(error) });
      setActiveCategory("general");
      return;
    }
    setTesting(true);
    setErrors({});
    try {
      await apiRequest<unknown>("connection", {
        config: { ...config, key: form.key.trim() || undefined, baseUrl },
        timeout: 20_000,
      });
      toast.success("API 连接成功（不代表模型已开通）");
    } catch (error) {
      const message = errorMessage(error);
      setErrors({ form: message });
      toast.error(message);
    } finally {
      setTesting(false);
    }
  }

  return (
    <>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
        {errors.form ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {errors.form}
          </p>
        ) : null}

        <div className="flex flex-col gap-4 sm:flex-row sm:gap-5">
          {/* 窄屏：顶部横向可滚动分类条 */}
          <div
            className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 sm:hidden"
            aria-label="配置分类"
          >
            {CATEGORIES.map((meta) => (
              <CategoryButton
                key={meta.id}
                meta={meta}
                compact
                active={meta.id === activeCategory}
                status={categoryStatus(
                  meta.id,
                  form,
                  hasKey,
                  Boolean(serverDefaults.hasTtsKey),
                  Boolean(serverDefaults.hasDoubaoKey),
                  Boolean(serverDefaults.hasDoubao3Key),
                  Boolean(serverDefaults.hasAsrKey),
                )}
                onClick={() => setActiveCategory(meta.id)}
              />
            ))}
          </div>

          {/* 桌面端：左侧分类导航 */}
          <nav
            aria-label="配置分类"
            className="hidden w-36 shrink-0 flex-col gap-1 sm:flex"
          >
            {CATEGORIES.map((meta) => (
              <CategoryButton
                key={meta.id}
                meta={meta}
                active={meta.id === activeCategory}
                status={categoryStatus(
                  meta.id,
                  form,
                  hasKey,
                  Boolean(serverDefaults.hasTtsKey),
                  Boolean(serverDefaults.hasDoubaoKey),
                  Boolean(serverDefaults.hasDoubao3Key),
                  Boolean(serverDefaults.hasAsrKey),
                )}
                onClick={() => setActiveCategory(meta.id)}
              />
            ))}
          </nav>

          <div className="min-w-0 flex-1">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div className="grid gap-0.5">
                <h3 className="text-sm font-medium">{activeMeta.label}</h3>
                <p className="text-xs text-muted-foreground">{activeMeta.hint}</p>
              </div>
              <Badge
                variant={activeStatus === "configured" ? "secondary" : "outline"}
              >
                {STATUS_LABEL[activeStatus]}
              </Badge>
            </div>

            {activeCategory === "general" ? (
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="studio-api-key">API Key</Label>
                  <div className="relative">
                    <Input
                      id="studio-api-key"
                      type={showKey ? "text" : "password"}
                      value={form.key}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="sk-..."
                      aria-invalid={Boolean(errors.key)}
                      aria-describedby={
                        errors.key ? "studio-api-key-error" : undefined
                      }
                      className="pr-9"
                      onChange={(event) => update("key", event.target.value)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="absolute top-1/2 right-1 -translate-y-1/2"
                      aria-label={showKey ? "隐藏 API Key" : "显示 API Key"}
                      onClick={() => setShowKey((prev) => !prev)}
                    >
                      {showKey ? <EyeOff /> : <Eye />}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {hasKey
                      ? "已检测到可用 Key（本地填写或服务端 .env）。留空则继续使用服务端默认 Key。"
                      : "留空时尝试使用服务端 .env 中的 ARK_API_KEY，未配置将无法生成。"}
                  </p>
                  <FieldError id="studio-api-key-error" message={errors.key} />
                </div>

                <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3 py-2">
                  <div className="grid gap-0.5">
                    <Label htmlFor="studio-remember" className="text-xs">
                      记住 API Key
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      开启后写入本机后端数据目录，关闭则仅当前会话内存有效。
                    </p>
                  </div>
                  <Switch
                    id="studio-remember"
                    checked={form.remember}
                    onCheckedChange={(checked) => update("remember", checked)}
                  />
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="studio-base-url">API 地址</Label>
                  <Input
                    id="studio-base-url"
                    value={form.baseUrl}
                    spellCheck={false}
                    placeholder={DEFAULT_BASE_URL}
                    aria-invalid={Boolean(errors.baseUrl)}
                    aria-describedby={
                      errors.baseUrl ? "studio-base-url-error" : undefined
                    }
                    onChange={(event) => update("baseUrl", event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    需为完整的 http/https 地址，并包含版本路径，例如 /api/v3；不能带账号密码、查询参数或锚点。
                  </p>
                  <FieldError id="studio-base-url-error" message={errors.baseUrl} />
                </div>
              </div>
            ) : null}

            {activeCategory === "video" ? (
              <div className="grid gap-2">
                <Label htmlFor="studio-video-model">视频模型</Label>
                <Input
                  id="studio-video-model"
                  value={form.model}
                  spellCheck={false}
                  placeholder={DEFAULT_VIDEO_MODEL}
                  aria-invalid={Boolean(errors.model)}
                  aria-describedby={
                    errors.model ? "studio-video-model-error" : undefined
                  }
                  onChange={(event) => update("model", event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  用于视频生成接口，例如 {DEFAULT_VIDEO_MODEL}。
                </p>
                <FieldError id="studio-video-model-error" message={errors.model} />
              </div>
            ) : null}

            {activeCategory === "image" ? (
              <div className="grid gap-2">
                <Label htmlFor="studio-image-model">图片模型</Label>
                <Input
                  id="studio-image-model"
                  value={form.imageModel}
                  spellCheck={false}
                  placeholder={DEFAULT_IMAGE_MODEL}
                  aria-invalid={Boolean(errors.imageModel)}
                  aria-describedby={
                    errors.imageModel ? "studio-image-model-error" : undefined
                  }
                  onChange={(event) => update("imageModel", event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  用于图片与图层生成接口，例如 {DEFAULT_IMAGE_MODEL}。
                </p>
                <FieldError
                  id="studio-image-model-error"
                  message={errors.imageModel}
                />
              </div>
            ) : null}

            {activeCategory === "tts" ? (
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="studio-tts-provider">服务商</Label>
                  <Select
                    value={form.ttsProvider}
                    onValueChange={(value) =>
                      update("ttsProvider", value as TtsProvider)
                    }
                  >
                    <SelectTrigger
                      id="studio-tts-provider"
                      className="w-full"
                      aria-label="选择语音合成服务商"
                    >
                      <SelectValue placeholder="选择服务商" />
                    </SelectTrigger>
                    <SelectContent>
                      {TTS_PROVIDERS.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    切换服务商不会清空另一组已填写的 Key 与参数。
                  </p>
                </div>

                {form.ttsProvider === "doubao" ? (
                  <>
                    <div className="grid gap-2">
                      <Label htmlFor="studio-doubao-key">豆包语音合成 API Key</Label>
                      <div className="relative">
                        <Input
                          id="studio-doubao-key"
                          type={showTtsKey ? "text" : "password"}
                          value={form.doubaoKey}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="填写火山引擎语音合成控制台的 API Key"
                          aria-invalid={Boolean(errors.tts)}
                          aria-describedby={
                            errors.tts ? "studio-tts-error" : undefined
                          }
                          className="pr-9"
                          onChange={(event) => update("doubaoKey", event.target.value)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="absolute top-1/2 right-1 -translate-y-1/2"
                          aria-label={
                            showTtsKey
                              ? "隐藏豆包语音合成 API Key"
                              : "显示豆包语音合成 API Key"
                          }
                          onClick={() => setShowTtsKey((prev) => !prev)}
                        >
                          {showTtsKey ? <EyeOff /> : <Eye />}
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        留空则使用服务端 .env 中的 DOUBAO_TTS_API_KEY。
                      </p>
                      {!form.doubaoKey.trim() && serverDefaults.hasDoubaoKey ? (
                        <p className="text-xs text-muted-foreground">
                          服务端已配置默认 Key。
                        </p>
                      ) : null}
                      <FieldError id="studio-tts-error" message={errors.tts} />
                    </div>

                    <div className="grid gap-2">
                      <Label htmlFor="studio-doubao-model">模型</Label>
                      <Input
                        id="studio-doubao-model"
                        value={form.doubaoModel}
                        spellCheck={false}
                        placeholder={defaultDoubaoModel}
                        aria-invalid={Boolean(errors.tts)}
                        onChange={(event) => update("doubaoModel", event.target.value)}
                      />
                      <p className="text-xs text-muted-foreground">
                        可选，留空则使用服务端默认模型（当前 {defaultDoubaoModel}）；仅复刻音色时需要填写。
                      </p>
                    </div>

                    <div className="grid gap-2">
                      <Label htmlFor="studio-doubao-speaker">默认音色</Label>
                      <Input
                        id="studio-doubao-speaker"
                        value={form.doubaoSpeaker}
                        list="studio-doubao-speaker-options"
                        spellCheck={false}
                        placeholder={defaultDoubaoSpeaker}
                        aria-invalid={Boolean(errors.tts)}
                        onChange={(event) =>
                          update("doubaoSpeaker", event.target.value)
                        }
                      />
                      <datalist id="studio-doubao-speaker-options">
                        {DOUBAO_VOICES.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </datalist>
                      <p className="text-xs text-muted-foreground">
                        可从预设中选择，也可直接填写自定义音色 ID；默认使用 {defaultDoubaoSpeaker}。
                      </p>
                    </div>
                  </>
                ) : form.ttsProvider === "doubao3" ? (
                  <>
                    <div className="grid gap-2">
                      <Label htmlFor="studio-doubao3-key">
                        豆包 3.0 API Key
                      </Label>
                      <div className="relative">
                        <Input
                          id="studio-doubao3-key"
                          type={showTtsKey ? "text" : "password"}
                          value={form.doubao3Key}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="填写火山引擎语音合成 3.0 控制台的 API Key"
                          aria-invalid={Boolean(errors.tts)}
                          aria-describedby={
                            errors.tts ? "studio-tts-error" : undefined
                          }
                          className="pr-9"
                          onChange={(event) =>
                            update("doubao3Key", event.target.value)
                          }
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="absolute top-1/2 right-1 -translate-y-1/2"
                          aria-label={
                            showTtsKey
                              ? "隐藏豆包 3.0 API Key"
                              : "显示豆包 3.0 API Key"
                          }
                          onClick={() => setShowTtsKey((prev) => !prev)}
                        >
                          {showTtsKey ? <EyeOff /> : <Eye />}
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        留空则使用服务端 .env 中的 DOUBAO_TTS3_API_KEY。
                      </p>
                      {!form.doubao3Key.trim() && serverDefaults.hasDoubao3Key ? (
                        <p className="text-xs text-muted-foreground">
                          服务端已配置默认 Key。
                        </p>
                      ) : null}
                      <FieldError id="studio-tts-error" message={errors.tts} />
                    </div>

                    <div className="grid gap-2">
                      <Label htmlFor="studio-doubao3-model">模型</Label>
                      <Input
                        id="studio-doubao3-model"
                        value={form.doubao3Model}
                        spellCheck={false}
                        placeholder={defaultDoubao3Model}
                        aria-invalid={Boolean(errors.tts)}
                        onChange={(event) =>
                          update("doubao3Model", event.target.value)
                        }
                      />
                      <p className="text-xs text-muted-foreground">
                        可选，留空则使用服务端默认模型（当前 {defaultDoubao3Model}）。
                      </p>
                    </div>

                    <div className="grid gap-2">
                      <Label htmlFor="studio-doubao3-speaker">默认音色</Label>
                      <Input
                        id="studio-doubao3-speaker"
                        value={form.doubao3Speaker}
                        list="studio-doubao3-speaker-options"
                        spellCheck={false}
                        placeholder={defaultDoubao3Speaker}
                        aria-invalid={Boolean(errors.tts)}
                        onChange={(event) =>
                          update("doubao3Speaker", event.target.value)
                        }
                      />
                      <datalist id="studio-doubao3-speaker-options">
                        {DOUBAO3_VOICES.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </datalist>
                      <p className="text-xs text-muted-foreground">
                        可从预设中选择，也可直接填写自定义音色 ID；默认使用 {defaultDoubao3Speaker}。
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="grid gap-2">
                      <Label htmlFor="studio-tts-key">DashScope API Key</Label>
                      <div className="relative">
                        <Input
                          id="studio-tts-key"
                          type={showTtsKey ? "text" : "password"}
                          value={form.ttsKey}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="sk-..."
                          aria-invalid={Boolean(errors.tts)}
                          aria-describedby={
                            errors.tts ? "studio-tts-error" : undefined
                          }
                          className="pr-9"
                          onChange={(event) => update("ttsKey", event.target.value)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="absolute top-1/2 right-1 -translate-y-1/2"
                          aria-label={
                            showTtsKey
                              ? "隐藏 DashScope API Key"
                              : "显示 DashScope API Key"
                          }
                          onClick={() => setShowTtsKey((prev) => !prev)}
                        >
                          {showTtsKey ? <EyeOff /> : <Eye />}
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        留空则使用服务端 .env 中的 DASHSCOPE_API_KEY。
                      </p>
                      {!form.ttsKey.trim() && serverDefaults.hasTtsKey ? (
                        <p className="text-xs text-muted-foreground">
                          服务端已配置默认 Key。
                        </p>
                      ) : null}
                      <FieldError id="studio-tts-error" message={errors.tts} />
                    </div>

                    <div className="grid gap-2">
                      <Label htmlFor="studio-tts-model">TTS 模型</Label>
                      <Input
                        id="studio-tts-model"
                        value={form.ttsModel}
                        spellCheck={false}
                        placeholder={defaultTtsModel}
                        aria-invalid={Boolean(errors.tts)}
                        onChange={(event) => update("ttsModel", event.target.value)}
                      />
                      <p className="text-xs text-muted-foreground">
                        留空则使用服务端默认模型（当前 {defaultTtsModel}）。
                      </p>
                    </div>

                    <div className="grid gap-2">
                      <Label htmlFor="studio-tts-voice">默认音色</Label>
                      <Input
                        id="studio-tts-voice"
                        value={form.ttsVoice}
                        list="studio-tts-voice-options"
                        spellCheck={false}
                        placeholder={defaultTtsVoice}
                        aria-invalid={Boolean(errors.tts)}
                        onChange={(event) => update("ttsVoice", event.target.value)}
                      />
                      <datalist id="studio-tts-voice-options">
                        {AUDIO_VOICES.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </datalist>
                      <p className="text-xs text-muted-foreground">
                        可从预设中选择，也可直接填写自定义音色 ID；默认使用 {defaultTtsVoice}。
                      </p>
                    </div>
                  </>
                )}
              </div>
            ) : null}

            {activeCategory === "asr" ? (
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="studio-asr-provider">服务商</Label>
                  <Select
                    value={form.asrProvider}
                    onValueChange={(value) =>
                      update("asrProvider", value as AsrProvider)
                    }
                  >
                    <SelectTrigger
                      id="studio-asr-provider"
                      className="w-full"
                      aria-label="选择语音识别服务商"
                    >
                      <SelectValue placeholder="选择服务商" />
                    </SelectTrigger>
                    <SelectContent>
                      {ASR_PROVIDERS.map((item) => (
                        <SelectItem
                          key={item.value}
                          value={item.value}
                          disabled={!item.available}
                        >
                          {item.available
                            ? item.label
                            : `${item.label}（即将支持）`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    语音识别用于把音频转成带时间戳的字幕。
                  </p>
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="studio-asr-key">Qwen API Key</Label>
                  <div className="relative">
                    <Input
                      id="studio-asr-key"
                      type={showAsrKey ? "text" : "password"}
                      value={form.asrKey}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="留空则使用后端 .env 中的 ASR_API_KEY / DASHSCOPE_API_KEY"
                      aria-invalid={Boolean(errors.asr)}
                      aria-describedby={
                        errors.asr ? "studio-asr-error" : undefined
                      }
                      className="pr-9"
                      onChange={(event) => update("asrKey", event.target.value)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="absolute top-1/2 right-1 -translate-y-1/2"
                      aria-label={
                        showAsrKey
                          ? "隐藏语音识别 API Key"
                          : "显示语音识别 API Key"
                      }
                      onClick={() => setShowAsrKey((prev) => !prev)}
                    >
                      {showAsrKey ? <EyeOff /> : <Eye />}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Key 保存在本机后端数据目录，不会上传到云端。
                  </p>
                  {!form.asrKey.trim() && serverDefaults.hasAsrKey ? (
                    <p className="text-xs text-muted-foreground">
                      服务端已配置语音识别 Key。
                    </p>
                  ) : null}
                  <FieldError id="studio-asr-error" message={errors.asr} />
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="studio-asr-model">ASR 模型</Label>
                  <Input
                    id="studio-asr-model"
                    value={form.asrModel}
                    spellCheck={false}
                    placeholder={defaultAsrModel}
                    aria-invalid={Boolean(errors.asr)}
                    aria-describedby={
                      errors.asr ? "studio-asr-error" : undefined
                    }
                    onChange={(event) => update("asrModel", event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    留空则使用默认模型，默认 {DEFAULT_ASR_MODEL}。
                  </p>
                  {serverDefaults.asrModel ? (
                    <p className="text-xs text-muted-foreground">
                      当前服务端默认模型：{serverDefaults.asrModel}。
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {activeCategory === "tos" ? (
              <div className="grid gap-4">
                <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                  {form.bucket.trim()
                    ? "本地视频会先上传到该 TOS 存储桶再提交生成。修改后，已上传的本地视频链接需重新上传。"
                    : "未配置时，超过内联上限的本地视频无法上传，只能使用公网链接素材。TOS 配置仅保存在当前会话。"}
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <Label htmlFor="studio-tos-bucket">Bucket</Label>
                    <Input
                      id="studio-tos-bucket"
                      value={form.bucket}
                      spellCheck={false}
                      autoComplete="off"
                      placeholder="my-bucket"
                      aria-invalid={Boolean(errors.tos)}
                      onChange={(event) => update("bucket", event.target.value)}
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="studio-tos-region">Region</Label>
                    <Input
                      id="studio-tos-region"
                      value={form.region}
                      spellCheck={false}
                      autoComplete="off"
                      placeholder={DEFAULT_TOS_REGION}
                      aria-invalid={Boolean(errors.tos)}
                      onChange={(event) => update("region", event.target.value)}
                    />
                  </div>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="studio-tos-access-key">AccessKeyId</Label>
                  <Input
                    id="studio-tos-access-key"
                    value={form.accessKey}
                    spellCheck={false}
                    autoComplete="off"
                    aria-invalid={Boolean(errors.tos)}
                    onChange={(event) => update("accessKey", event.target.value)}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="studio-tos-secret-key">SecretAccessKey</Label>
                  <Input
                    id="studio-tos-secret-key"
                    type="password"
                    value={form.secretKey}
                    autoComplete="off"
                    aria-invalid={Boolean(errors.tos)}
                    aria-describedby={errors.tos ? "studio-tos-error" : undefined}
                    onChange={(event) => update("secretKey", event.target.value)}
                  />
                  <FieldError id="studio-tos-error" message={errors.tos} />
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <Separator />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => setConfirmOpen(true)}
          >
            清除配置
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testing}
              onClick={handleTest}
            >
              {testing ? <Loader2 className="animate-spin" /> : null}
              测试连接
            </Button>
            <Button type="submit" size="sm">
              保存配置
            </Button>
          </div>
        </div>
      </form>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>清除本地配置？</DialogTitle>
            <DialogDescription>
              将清除 API Key、模型、API 地址、TTS / ASR 配置与 TOS 配置，并恢复服务端默认值。已上传的本地视频链接需重新上传。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                setConfirmOpen(false);
                onClear();
                onClose();
                toast.success("已清除配置，已恢复服务端默认值");
              }}
            >
              确认清除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function SettingsDialog({
  open,
  onOpenChange,
  config,
  tos,
  hasKey,
  serverDefaults,
  onSave,
  onClear,
}: SettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-muted-foreground" />
            API 配置
          </DialogTitle>
          <DialogDescription>
            按分类配置各能力的 Key 与参数。API Key 保存在本机后端数据目录，仅随请求转发给对应服务商。
          </DialogDescription>
        </DialogHeader>

        {/* DialogContent 关闭时会卸载，表单状态因此每次打开都会按最新配置重建。 */}
        <SettingsForm
          config={config}
          tos={tos}
          hasKey={hasKey}
          serverDefaults={serverDefaults}
          onSave={onSave}
          onClear={onClear}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
