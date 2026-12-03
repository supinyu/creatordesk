"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";

import { SettingsDialog } from "@/components/settings/settings-dialog";
import { apiRequest } from "@/lib/api-client";
import {
  DEFAULT_ASR_MODEL,
  DEFAULT_ASR_PROVIDER,
  DEFAULT_BASE_URL,
  DEFAULT_DOUBAO3_SPEAKER,
  DEFAULT_DOUBAO3_TTS_MODEL,
  DEFAULT_DOUBAO_SPEAKER,
  DEFAULT_DOUBAO_TTS_MODEL,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_IMAGE_MODEL_LABEL,
  DEFAULT_TOS_REGION,
  DEFAULT_TTS_MODEL,
  DEFAULT_TTS_PROVIDER,
  DEFAULT_TTS_VOICE,
  DEFAULT_VIDEO_MODEL,
  DEFAULT_VIDEO_MODEL_LABEL,
} from "@/lib/constants";
import {
  clearConfig as clearStoredConfig,
  clearTos as clearStoredTos,
  currentVideoStorageVersion,
  invalidateVideoStorage as bumpVideoStorage,
  loadConfig,
  loadStoredConfig,
  loadTos,
  migrateLegacyStorage,
  saveConfig as persistConfig,
  saveTos as persistTos,
} from "@/lib/storage";
import type {
  AsrProvider,
  ServerDefaults,
  StudioConfig,
  TosConfig,
  TtsProvider,
} from "@/lib/types";

export type StudioServiceStatus = "loading" | "online" | "offline";

export interface StudioConfigContextValue {
  /** 生效中的配置（已合并服务端默认值，serverKey 由服务端能力推导）。 */
  config: StudioConfig;
  serverDefaults: ServerDefaults;
  hasKey: boolean;
  hasTtsKey: boolean;
  hasAsrKey: boolean;
  /** 视频模型展示名（来自服务端配置，缺省用常量兜底）。 */
  videoModelLabel: string;
  /** 图片模型展示名（来自服务端配置，缺省用常量兜底）。 */
  imageModelLabel: string;
  status: StudioServiceStatus;
  mounted: boolean;
  settingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  saveConfig: (config: StudioConfig) => void;
  clearConfig: () => void;
  tos: TosConfig;
  saveTos: (tos: TosConfig) => void;
  /** 当前本地视频上传缓存版本，TOS 变更后自增。 */
  videoStorageVersion: number;
}

const DEFAULT_TOS: TosConfig = {
  bucket: "",
  region: DEFAULT_TOS_REGION,
  accessKey: "",
  secretKey: "",
};

const DEFAULT_CONFIG: StudioConfig = {
  key: undefined,
  model: DEFAULT_VIDEO_MODEL,
  imageModel: DEFAULT_IMAGE_MODEL,
  baseUrl: DEFAULT_BASE_URL,
  remember: false,
  serverKey: false,
};

const StudioConfigContext = createContext<StudioConfigContextValue | null>(null);

/** 读取用户实际写入过的配置，用于判断哪些字段需要被服务端默认值补齐。 */
function loadExplicitConfig(): Promise<StudioConfig | null> {
  return loadStoredConfig();
}

function applyServerDefaults(
  current: StudioConfig,
  explicit: StudioConfig | null,
  defaults: ServerDefaults,
): StudioConfig {
  const baseUrl =
    explicit?.baseUrl?.trim() || defaults.baseUrl?.trim() || DEFAULT_BASE_URL;
  const model =
    explicit?.model?.trim() || defaults.videoModel?.trim() || DEFAULT_VIDEO_MODEL;
  const imageModel =
    explicit?.imageModel?.trim() ||
    defaults.imageModel?.trim() ||
    DEFAULT_IMAGE_MODEL;
  const ttsModel =
    explicit?.ttsModel?.trim() || defaults.ttsModel?.trim() || DEFAULT_TTS_MODEL;
  const ttsVoice =
    explicit?.ttsVoice?.trim() || defaults.ttsVoice?.trim() || DEFAULT_TTS_VOICE;
  const ttsProvider: TtsProvider =
    explicit?.ttsProvider ?? defaults.ttsProvider ?? DEFAULT_TTS_PROVIDER;
  const doubaoModel =
    explicit?.doubaoModel?.trim() ||
    defaults.doubaoModel?.trim() ||
    DEFAULT_DOUBAO_TTS_MODEL;
  const doubaoSpeaker =
    explicit?.doubaoSpeaker?.trim() ||
    defaults.doubaoSpeaker?.trim() ||
    DEFAULT_DOUBAO_SPEAKER;
  const doubao3Model =
    explicit?.doubao3Model?.trim() ||
    defaults.doubao3Model?.trim() ||
    DEFAULT_DOUBAO3_TTS_MODEL;
  const doubao3Speaker =
    explicit?.doubao3Speaker?.trim() ||
    defaults.doubao3Speaker?.trim() ||
    DEFAULT_DOUBAO3_SPEAKER;
  const asrModel =
    explicit?.asrModel?.trim() || defaults.asrModel?.trim() || DEFAULT_ASR_MODEL;
  const asrProvider: AsrProvider =
    explicit?.asrProvider ?? defaults.asrProvider ?? DEFAULT_ASR_PROVIDER;
  return {
    ...current,
    baseUrl,
    model,
    imageModel,
    ttsModel,
    ttsVoice,
    ttsProvider,
    doubaoModel,
    doubaoSpeaker,
    // 3.0 的 Key 由用户在本地填写，这里只做保留，不覆盖。
    doubao3Key: current.doubao3Key,
    doubao3Model,
    doubao3Speaker,
    asrModel,
    asrProvider,
    serverKey: Boolean(defaults.hasKey),
  };
}

export function StudioConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<StudioConfig>(DEFAULT_CONFIG);
  const [serverDefaults, setServerDefaults] = useState<ServerDefaults>({});
  const [status, setStatus] = useState<StudioServiceStatus>("loading");
  const [tos, setTos] = useState<TosConfig>(DEFAULT_TOS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [videoStorageVersion, setVideoStorageVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      // 一次性把浏览器遗留数据迁移到本机后端；迁移失败静默，不阻塞渲染。
      await migrateLegacyStorage();

      const [loaded, storedTos, explicit] = await Promise.all([
        loadConfig(),
        loadTos(),
        loadExplicitConfig(),
      ]);
      if (cancelled) return;

      // 配置读取完成后才放开 mounted，避免下游用默认值渲染一屏。
      setConfig(loaded);
      setTos(storedTos);
      setVideoStorageVersion(currentVideoStorageVersion());
      setMounted(true);

      try {
        const defaults = await apiRequest<ServerDefaults>("config", {
          config: loaded,
          timeout: 8_000,
        });
        if (cancelled) return;
        const resolved = defaults ?? {};
        setServerDefaults(resolved);
        setStatus("online");
        setConfig((prev) => applyServerDefaults(prev, explicit, resolved));
      } catch {
        if (cancelled) return;
        setStatus("offline");
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, []);

  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  const saveConfig = useCallback(
    (next: StudioConfig) => {
      const merged: StudioConfig = {
        key: next.key?.trim() || undefined,
        model: next.model?.trim() || DEFAULT_VIDEO_MODEL,
        imageModel: next.imageModel?.trim() || DEFAULT_IMAGE_MODEL,
        baseUrl: next.baseUrl?.trim().replace(/\/+$/, "") || DEFAULT_BASE_URL,
        remember: Boolean(next.remember),
        serverKey: Boolean(next.serverKey),
        ttsKey: next.ttsKey?.trim() || undefined,
        ttsModel:
          next.ttsModel?.trim() ||
          serverDefaults.ttsModel?.trim() ||
          DEFAULT_TTS_MODEL,
        ttsVoice:
          next.ttsVoice?.trim() ||
          serverDefaults.ttsVoice?.trim() ||
          DEFAULT_TTS_VOICE,
        ttsProvider: next.ttsProvider ?? DEFAULT_TTS_PROVIDER,
        doubaoKey: next.doubaoKey?.trim() || undefined,
        doubaoModel:
          next.doubaoModel?.trim() ||
          serverDefaults.doubaoModel?.trim() ||
          DEFAULT_DOUBAO_TTS_MODEL,
        doubaoSpeaker:
          next.doubaoSpeaker?.trim() ||
          serverDefaults.doubaoSpeaker?.trim() ||
          DEFAULT_DOUBAO_SPEAKER,
        doubao3Key: next.doubao3Key?.trim() || undefined,
        doubao3Model:
          next.doubao3Model?.trim() ||
          serverDefaults.doubao3Model?.trim() ||
          DEFAULT_DOUBAO3_TTS_MODEL,
        doubao3Speaker:
          next.doubao3Speaker?.trim() ||
          serverDefaults.doubao3Speaker?.trim() ||
          DEFAULT_DOUBAO3_SPEAKER,
        asrKey: next.asrKey?.trim() || undefined,
        asrModel:
          next.asrModel?.trim() ||
          serverDefaults.asrModel?.trim() ||
          DEFAULT_ASR_MODEL,
        asrProvider: next.asrProvider ?? DEFAULT_ASR_PROVIDER,
      };
      // 落盘异步执行，界面状态先更新。
      void persistConfig(merged).catch(() => undefined);
      setConfig(merged);
    },
    [serverDefaults],
  );

  const saveTos = useCallback((next: TosConfig) => {
    void persistTos(next).catch(() => undefined);
    setTos(next);
    setVideoStorageVersion(bumpVideoStorage());
  }, []);

  const clearConfig = useCallback(() => {
    void clearStoredConfig().catch(() => undefined);
    void clearStoredTos().catch(() => undefined);
    setConfig({
      key: undefined,
      model: serverDefaults.videoModel || DEFAULT_VIDEO_MODEL,
      imageModel: serverDefaults.imageModel || DEFAULT_IMAGE_MODEL,
      baseUrl: serverDefaults.baseUrl || DEFAULT_BASE_URL,
      remember: false,
      serverKey: Boolean(serverDefaults.hasKey),
      ttsKey: undefined,
      ttsModel: serverDefaults.ttsModel || DEFAULT_TTS_MODEL,
      ttsVoice: serverDefaults.ttsVoice || DEFAULT_TTS_VOICE,
      ttsProvider: serverDefaults.ttsProvider ?? DEFAULT_TTS_PROVIDER,
      doubaoKey: undefined,
      doubaoModel: serverDefaults.doubaoModel || DEFAULT_DOUBAO_TTS_MODEL,
      doubaoSpeaker: serverDefaults.doubaoSpeaker || DEFAULT_DOUBAO_SPEAKER,
      doubao3Key: undefined,
      doubao3Model: serverDefaults.doubao3Model || DEFAULT_DOUBAO3_TTS_MODEL,
      doubao3Speaker: serverDefaults.doubao3Speaker || DEFAULT_DOUBAO3_SPEAKER,
      asrKey: undefined,
      asrModel: serverDefaults.asrModel || DEFAULT_ASR_MODEL,
      asrProvider: serverDefaults.asrProvider ?? DEFAULT_ASR_PROVIDER,
    });
    setTos(DEFAULT_TOS);
    setVideoStorageVersion(bumpVideoStorage());
  }, [serverDefaults]);

  const handleSave = useCallback(
    (nextConfig: StudioConfig, nextTos: TosConfig) => {
      saveConfig({ ...nextConfig, serverKey: Boolean(serverDefaults.hasKey) });
      saveTos(nextTos);
    },
    [saveConfig, saveTos, serverDefaults.hasKey],
  );

  const hasKey = Boolean(config.key) || Boolean(serverDefaults.hasKey);
  const activeTtsProvider = config.ttsProvider ?? DEFAULT_TTS_PROVIDER;
  const hasTtsKey =
    activeTtsProvider === "doubao3"
      ? Boolean(config.doubao3Key) || Boolean(serverDefaults.hasDoubao3Key)
      : activeTtsProvider === "doubao"
        ? Boolean(config.doubaoKey) || Boolean(serverDefaults.hasDoubaoKey)
        : Boolean(config.ttsKey) || Boolean(serverDefaults.hasTtsKey);
  const hasAsrKey =
    Boolean(config.asrKey?.trim()) || Boolean(serverDefaults.hasAsrKey);
  const videoModelLabel =
    serverDefaults.videoModelLabel?.trim() || DEFAULT_VIDEO_MODEL_LABEL;
  const imageModelLabel =
    serverDefaults.imageModelLabel?.trim() || DEFAULT_IMAGE_MODEL_LABEL;
  const effectiveConfig = useMemo<StudioConfig>(
    () => ({ ...config, serverKey: Boolean(serverDefaults.hasKey) }),
    [config, serverDefaults.hasKey],
  );

  const value = useMemo<StudioConfigContextValue>(
    () => ({
      config: effectiveConfig,
      serverDefaults,
      hasKey,
      hasTtsKey,
      hasAsrKey,
      videoModelLabel,
      imageModelLabel,
      status,
      mounted,
      settingsOpen,
      openSettings,
      closeSettings,
      saveConfig,
      clearConfig,
      tos,
      saveTos,
      videoStorageVersion,
    }),
    [
      effectiveConfig,
      serverDefaults,
      hasKey,
      hasTtsKey,
      hasAsrKey,
      videoModelLabel,
      imageModelLabel,
      status,
      mounted,
      settingsOpen,
      openSettings,
      closeSettings,
      saveConfig,
      clearConfig,
      tos,
      saveTos,
      videoStorageVersion,
    ],
  );

  return (
    <StudioConfigContext.Provider value={value}>
      {children}
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        config={effectiveConfig}
        tos={tos}
        hasKey={hasKey}
        serverDefaults={serverDefaults}
        onSave={handleSave}
        onClear={clearConfig}
      />
    </StudioConfigContext.Provider>
  );
}

export function useStudioConfig(): StudioConfigContextValue {
  const context = useContext(StudioConfigContext);
  if (!context) {
    throw new Error("useStudioConfig 必须在 StudioConfigProvider 内使用。");
  }
  return context;
}
